// Finding the dropper levels in a map without help: every level ends in water with a tall
// open shaft above it, and usually a command block teleports the player to its start.
// Each found level gets a start (where racers stand) and a yaw (which way they face).
import { physicsClass } from "./blocks.js";

// cache of physics classes per palette id
export function classifier(world) {
  const cache = new Map();
  const cls = (id, wl) => {
    const k = id * 2 + (wl ? 1 : 0);
    let c = cache.get(k);
    if (c === undefined) {
      const e = world.palette[id];
      c = physicsClass(e.name, e.states, wl);
      cache.set(k, c);
    }
    return c;
  };
  return (x, y, z) => {
    const id = world.get(x, y, z);
    return cls(id, id !== 0 && world.waterlogged(x, y, z));
  };
}

const passable = (c) => c === "air" || c === "water";

/**
 * Returns [{ start: {x,y,z}, yaw, end: {x,y,z}, height, source }] sorted top to bottom.
 * onProgress(fraction) is called now and then.
 */
export function* findLevels(world, out, onProgress = () => {}) {
  const classify = classifier(world);
  const y1 = world.max[1];
  // 1. water surfaces (water with air above), grouped into pools; lakes are skipped and
  // only pools with a tall open column above them stay
  const pools = [];
  const key = (x, y, z) => ((x + 1048576) * 2048 + (y + 1024)) * 2097152 + (z + 1048576);
  const isWaterId = world.palette.map((e) => physicsClass(e.name, e.states, false) === "water");
  const surf = new Set();
  const list = [];
  let sec = 0;
  const total = world.sections.size;
  for (const [k, data] of world.sections) {
    sec++;
    if ((sec & 63) === 0) { onProgress(0.5 * (sec / total)); yield; }
    const wl = world.water.get(k);
    const sz = (k % 8192) - 4096;
    const sy = (Math.floor(k / 8192) % 8192) - 4096;
    const sx = Math.floor(k / 8192 / 8192) - 4096;
    for (let i = 0; i < 4096; i++) {
      const id = data[i];
      if (!isWaterId[id] && !(wl && wl[i] && classify(sx * 16 + (i & 15), sy * 16 + (i >> 8), sz * 16 + ((i >> 4) & 15)) === "water")) continue;
      const x = sx * 16 + (i & 15), y = sy * 16 + (i >> 8), z = sz * 16 + ((i >> 4) & 15);
      if (classify(x, y + 1, z) !== "air") continue;
      surf.add(key(x, y, z));
      list.push([x, y, z]);
    }
  }
  const seen = new Set();
  for (const s0 of list) {
    const k0 = key(s0[0], s0[1], s0[2]);
    if (seen.has(k0)) continue;
    const members = [];
    const q = [s0];
    seen.add(k0);
    while (q.length) {
      const c = q.pop();
      if (members.length <= 900) members.push(c);
      for (let dx = -1; dx <= 1; dx++)
        for (let dz = -1; dz <= 1; dz++)
          for (let dy = -1; dy <= 1; dy++) {
            const k = key(c[0] + dx, c[1] + dy, c[2] + dz);
            if (!seen.has(k) && surf.has(k)) { seen.add(k); q.push([c[0] + dx, c[1] + dy, c[2] + dz]); }
          }
    }
    if (members.length > 900) continue; // a lake or the sea, not a landing pool
    let hmax = 0;
    const tall = [];
    for (const m of members) {
      let h = 0;
      while (h < 400 && m[1] + 1 + h <= y1 + 1 && classify(m[0], m[1] + 1 + h, m[2]) === "air") h++;
      if (h >= 12) tall.push(m);
      hmax = Math.max(hmax, h);
    }
    if (!tall.length) continue;
    let cx = 0, cz = 0;
    for (const m of tall) { cx += m[0]; cz += m[2]; }
    cx /= tall.length; cz /= tall.length;
    let best = tall[0], bd = 1e9;
    for (const m of tall) { const d = (m[0] - cx) ** 2 + (m[2] - cz) ** 2; if (d < bd) { bd = d; best = m; } }
    pools.push({ end: { x: best[0] + 0.5, y: best[1], z: best[2] + 0.5 }, size: members.length, height: hmax, members });
  }
  onProgress(0.7);
  yield;

  // 3. teleport targets from command blocks: the most reliable start positions
  const tps = [];
  for (const be of world.blockEntities) {
    const cmd = typeof be?.Command === "string" ? be.Command : "";
    const m = cmd.match(/(?:^|\s|\/)(?:tp|teleport)\s+\S+\s+(-?\d+(?:\.\d+)?)\s+(-?\d+(?:\.\d+)?)\s+(-?\d+(?:\.\d+)?)(?:\s+(-?\d+(?:\.\d+)?))?/i);
    if (m) tps.push({ x: +m[1], y: +m[2], z: +m[3], yaw: m[4] !== undefined ? +m[4] : null });
  }

  // 4. for each pool, the start: a teleport target above it, else the highest spot a
  // racer can stand on inside the shaft
  const levels = [];
  for (const pool of pools) {
    const e = pool.end;
    let start = null, yaw = null, source = "auto";
    const near = tps
      .filter((t) => t.y > e.y + 8 && Math.hypot(t.x - e.x, t.z - e.z) < 28)
      .sort((a, b) => Math.hypot(a.x - e.x, a.z - e.z) - Math.hypot(b.x - e.x, b.z - e.z));
    for (const t of near) {
      if (reachesDown(classify, t, e)) {
        const fx = Math.floor(t.x) === t.x ? t.x + 0.5 : t.x;
        const fz = Math.floor(t.z) === t.z ? t.z + 0.5 : t.z;
        start = { x: fx, y: standY(classify, fx, t.y, fz), z: fz };
        yaw = t.yaw;
        source = "teleport";
        break;
      }
    }
    if (!start) start = topOfShaft(classify, pool, y1);
    if (!start) continue;
    if (start.y - e.y < 10) continue;
    if (yaw === null) yaw = faceTowardsDrop(classify, start, e);
    levels.push({ start, yaw, end: { x: e.x, y: e.y, z: e.z }, height: Math.round(start.y - e.y), source, poolSize: pool.size });
  }
  // the same start found twice (two pools under one shaft): keep the bigger pool
  levels.sort((a, b) => b.poolSize - a.poolSize);
  const kept = [];
  for (const L of levels) if (!kept.some((k) => Math.hypot(k.start.x - L.start.x, k.start.y - L.start.y, k.start.z - L.start.z) < 3)) kept.push(L);
  kept.sort((a, b) => b.start.y - a.start.y || a.start.x - b.start.x);
  out.levels = kept;
  out.teleports = tps.length;
  onProgress(1);
}

// feet height for standing at (x, y, z): drop to the first block below (within 3)
function standY(classify, x, y, z) {
  const bx = Math.floor(x), bz = Math.floor(z);
  let fy = Math.floor(y);
  for (let k = 0; k < 4; k++) {
    if (passable(classify(bx, fy, bz)) && classify(bx, fy - 1, bz) === "solid") return fy;
    fy--;
  }
  return Math.floor(y);
}

// Is there an open path from p down to the pool? Best-first search towards the pool,
// so big empty areas around the map do not use up the budget.
function reachesDown(classify, p, e) {
  const ex = Math.floor(e.x), ey = Math.floor(e.y), ez = Math.floor(e.z);
  const px = Math.floor(p.x), py = Math.floor(p.y), pz = Math.floor(p.z);
  const buckets = [];
  const push = (x, y, z) => {
    const h = Math.abs(x - ex) + Math.abs(y - ey) * 0.5 + Math.abs(z - ez);
    const b = Math.floor(h);
    (buckets[b] ??= []).push(x, y, z);
  };
  const seen = new Set();
  push(px, py, pz);
  let n = 0, lo = 0;
  while (n < 80000) {
    while (lo < buckets.length && !(buckets[lo]?.length)) lo++;
    if (lo >= buckets.length) return false;
    const bk = buckets[lo];
    const z = bk.pop(), y = bk.pop(), x = bk.pop();
    const k = x + "," + y + "," + z;
    if (seen.has(k)) continue;
    seen.add(k);
    const c = classify(x, y, z);
    if (!passable(c)) continue;
    n++;
    if (y <= ey + 1 && Math.abs(x - ex) <= 3 && Math.abs(z - ez) <= 3 && c === "water") return true;
    if (Math.abs(x - ex) > 30 || Math.abs(z - ez) > 30 || y < ey - 1 || y > py + 3) continue;
    for (const [dx, dy, dz] of [[0, -1, 0], [1, 0, 0], [-1, 0, 0], [0, 0, 1], [0, 0, -1], [0, 1, 0]]) {
      const nx = x + dx, ny = y + dy, nz = z + dz;
      const h = Math.floor(Math.abs(nx - ex) + Math.abs(ny - ey) * 0.5 + Math.abs(nz - ez));
      if (h < lo) lo = h;
      push(nx, ny, nz);
    }
  }
  return false;
}

// The shaft above a pool: flood upwards, but only inside the columns of the shaft's
// bottom (plus a 2-block margin), and take the highest place a racer can stand there.
// This keeps roofs and the outside of the shaft walls out.
function topOfShaft(classify, pool, yMax) {
  const e = pool.end;
  const ex = Math.floor(e.x), ez = Math.floor(e.z);
  // footprint: air just above the pool, connected sideways (at most 14 blocks out)
  const foot = new Set();
  const fy = Math.floor(e.y) + 1;
  const fq = pool.members.map((m) => [m[0], m[2]]);
  while (fq.length && foot.size < 4000) {
    const [x, z] = fq.pop();
    const k = x + "," + z;
    if (foot.has(k) || Math.abs(x - ex) > 14 || Math.abs(z - ez) > 14) continue;
    if (classify(x, fy, z) !== "air") continue;
    foot.add(k);
    fq.push([x + 1, z], [x - 1, z], [x, z + 1], [x, z - 1]);
  }
  const cols = new Set(foot);
  for (const k of foot) {
    const [x, z] = k.split(",").map(Number);
    for (let dx = -2; dx <= 2; dx++) for (let dz = -2; dz <= 2; dz++) cols.add(x + dx + "," + (z + dz));
  }
  const seen = new Set();
  const q = pool.members.map((m) => [m[0], m[1] + 1, m[2]]);
  let best = null;
  let n = 0;
  while (q.length && n < 300000) {
    const [x, y, z] = q.pop();
    const k = x + "," + y + "," + z;
    if (seen.has(k)) continue;
    seen.add(k);
    if (!cols.has(x + "," + z) || y > yMax + 2) continue;
    if (classify(x, y, z) !== "air") continue;
    n++;
    if (classify(x, y + 1, z) === "air" && classify(x, y - 1, z) === "solid" && y > e.y + 8) {
      const d = Math.hypot(x - ex, z - ez);
      // inside the shaft's own columns beats the margin (tops of the walls)
      const score = y - d * 0.15 - (foot.has(x + "," + z) ? 0 : 4);
      if (!best || score > best.score) best = { x: x + 0.5, y, z: z + 0.5, score };
    }
    q.push([x + 1, y, z], [x - 1, y, z], [x, y, z + 1], [x, y, z - 1], [x, y - 1, z], [x, y + 1, z]);
  }
  if (!best) return null;
  return { x: best.x, y: best.y, z: best.z };
}

// face the nearest edge of the ledge (where the floor under you ends)
export function faceTowardsDrop(classify, start, end) {
  const sx = Math.floor(start.x), sy = Math.floor(start.y), sz = Math.floor(start.z);
  let best = null;
  for (let r = 1; r <= 8 && !best; r++) {
    for (let dx = -r; dx <= r; dx++)
      for (let dz = -r; dz <= r; dz++) {
        if (Math.max(Math.abs(dx), Math.abs(dz)) !== r) continue;
        const x = sx + dx, z = sz + dz;
        if (classify(x, sy, z) === "air" && classify(x, sy + 1, z) === "air" && classify(x, sy - 1, z) !== "solid") {
          const d = Math.hypot(dx, dz);
          if (!best || d < best.d) best = { dx, dz, d };
        }
      }
  }
  const dx = best ? best.dx : end.x - start.x;
  const dz = best ? best.dz : end.z - start.z;
  return (Math.atan2(-dx, dz) * 180) / Math.PI;
}
