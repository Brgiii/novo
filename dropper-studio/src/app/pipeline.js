// Glue between the map, the simulation and the camera: map levels become grids, grids
// become a race, the race becomes a camera path.
import { floodLevel } from "../core/scan.js";
import { buildField } from "../core/field.js";
import { planRace } from "../core/race.js";
import { direct } from "../core/director.js";
import { classifier, faceTowardsDrop } from "../import/detect.js";

// From a start the user typed, find the water a fall from there ends in: search the
// open space below, always opening the lowest spot first.
export function findEnd(world, start) {
  const classify = classifier(world);
  const sx = Math.floor(start.x), sy = Math.floor(start.y), sz = Math.floor(start.z);
  const heap = [];
  const keyOf = (n) => n[1] * 64 + Math.min(63, Math.abs(n[0] - sx) + Math.abs(n[2] - sz));
  const push = (n) => {
    heap.push(n);
    let i = heap.length - 1;
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (keyOf(heap[p]) <= keyOf(heap[i])) break;
      [heap[p], heap[i]] = [heap[i], heap[p]];
      i = p;
    }
  };
  const pop = () => {
    const top = heap[0], last = heap.pop();
    if (heap.length) {
      heap[0] = last;
      let i = 0;
      for (;;) {
        const l = i * 2 + 1, r = l + 1;
        let m = i;
        if (l < heap.length && keyOf(heap[l]) < keyOf(heap[m])) m = l;
        if (r < heap.length && keyOf(heap[r]) < keyOf(heap[m])) m = r;
        if (m === i) break;
        [heap[m], heap[i]] = [heap[i], heap[m]];
        i = m;
      }
    }
    return top;
  };
  const seen = new Set();
  push([sx, sy, sz]);
  let n = 0;
  while (heap.length && n < 200000) {
    const [x, y, z] = pop();
    const k = x + "," + y + "," + z;
    if (seen.has(k)) continue;
    seen.add(k);
    const c = classify(x, y, z);
    if (c === "solid" || c === "lava") continue;
    n++;
    if (c === "water" && classify(x, y + 1, z) !== "solid") return poolCenter(classify, x, y, z);
    if (Math.abs(x - sx) > 26 || Math.abs(z - sz) > 26 || y > sy + 3 || y < world.min[1] - 2) continue;
    push([x, y - 1, z]); push([x + 1, y, z]); push([x - 1, y, z]); push([x, y, z + 1]); push([x, y, z - 1]);
  }
  return null;
}

// the middle of the water surface around (x, y, z)
function poolCenter(classify, x, y, z) {
  const seen = new Set();
  const q = [[x, z]];
  const cells = [];
  while (q.length && cells.length < 900) {
    const [a, b] = q.pop();
    const k = a + "," + b;
    if (seen.has(k)) continue;
    seen.add(k);
    if (classify(a, y, b) !== "water" || classify(a, y + 1, b) === "solid") continue;
    cells.push([a, b]);
    q.push([a + 1, b], [a - 1, b], [a, b + 1], [a, b - 1]);
  }
  let cx = 0, cz = 0;
  for (const [a, b] of cells) { cx += a; cz += b; }
  cx /= cells.length; cz /= cells.length;
  let best = cells[0], bd = Infinity;
  for (const c of cells) { const d = (c[0] - cx) ** 2 + (c[1] - cz) ** 2; if (d < bd) { bd = d; best = c; } }
  return { x: best[0] + 0.5, y, z: best[1] + 0.5 };
}

// which way to face on the ledge: towards the nearby spot where the way down is shortest
function yawFromField(grid, cost, start) {
  const sx = Math.floor(start.x), sy = Math.floor(start.y + 1e-6), sz = Math.floor(start.z);
  let best = null;
  for (let dx = -4; dx <= 4; dx++)
    for (let dz = -4; dz <= 4; dz++) {
      if (!dx && !dz) continue;
      for (const y of [sy, sy - 1, sy - 2]) {
        if (!grid.inside(sx + dx, y, sz + dz)) continue;
        const c = cost[grid.index(sx + dx, y, sz + dz)];
        if (c >= 0x3fffffff) continue;
        const score = c + Math.hypot(dx, dz) * 4;
        if (!best || score < best.score) best = { dx, dz, score };
      }
    }
  return best ? (Math.atan2(-best.dx, best.dz) * 180) / Math.PI : null;
}

/**
 * defs: [{ start, end?, yaw? }] → levels ready for the planner:
 * [{ grid, cost, start, end, yaw, box }]. Generator; progress(f, text).
 */
export function* prepareLevels(world, defs, out, progress = () => {}) {
  const classify = classifier(world);
  const levels = [];
  for (let i = 0; i < defs.length; i++) {
    const d = defs[i];
    progress(i / defs.length, `Nivo ${i + 1}: čitam šaht`);
    const end = d.end ?? findEnd(world, d.start);
    if (!end) {
      out.error = `Nivo ${i + 1}: ispod starta nisam našao vodu.`;
      return;
    }
    const scan = {};
    yield* floodLevel(classify, d.start, end, { radius: 24 }, scan);
    if (!scan.goals) {
      out.error = `Nivo ${i + 1}: od starta se ne može doći do vode.`;
      return;
    }
    const f = {};
    yield* buildField(scan.grid, d.start.y, f);
    const yaw = d.yaw ?? yawFromField(scan.grid, f.cost, d.start) ?? faceTowardsDrop(classify, d.start, end);
    levels.push({ grid: scan.grid, cost: f.cost, start: d.start, end, endY: end.y, yaw, box: usedBox(scan.grid) });
  }
  out.levels = levels;
}

// the part of a level's grid the racers can reach, plus the walls around it
function usedBox(grid) {
  let x0 = Infinity, y0 = Infinity, z0 = Infinity, x1 = -Infinity, y1 = -Infinity, z1 = -Infinity;
  for (let i = 0; i < grid.cells.length; i++) {
    if (!grid.cells[i]) continue;
    const [x, y, z] = grid.coords(i);
    if (x < x0) x0 = x; if (y < y0) y0 = y; if (z < z0) z0 = z;
    if (x > x1) x1 = x; if (y > y1) y1 = y; if (z > z1) z1 = z;
  }
  return { x0: x0 - 3, y0: y0 - 2, z0: z0 - 3, x1: x1 + 3, y1: y1 + 4, z1: z1 + 3 };
}

export function* raceAndCamera(levels, opts, out, progress = () => {}) {
  const r = {};
  yield* planRace(levels, opts, r, progress);
  if (r.error) { out.error = r.error.message; return; }
  out.race = r.race;
  out.camera = direct(r.race, levels, { fps: opts.fps ?? 30, slowmo: opts.slowmo, seed: opts.seed });
}

// run a generator in slices so the page stays responsive
export function runSliced(gen, budgetMs = 24) {
  return new Promise((resolve, reject) => {
    const tick = () => {
      const t0 = performance.now();
      try {
        while (performance.now() - t0 < budgetMs) {
          const r = gen.next();
          if (r.done) { resolve(r.value); return; }
        }
      } catch (e) { reject(e); return; }
      setTimeout(tick, 0);
    };
    tick();
  });
}
