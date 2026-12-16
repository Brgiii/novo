// Cost-to-go map for one level: for every cell, roughly how hard it is to still reach
// the landing water from there. It knows that a falling body gets faster the deeper it
// is, so the deeper it is the more blocks of fall one block of sideways drift takes.
// The planner follows this map downhill, and the physics decides what really works.
import { GOAL, BLOCKED, HAZARD } from "./grid.js";

const INF = 0x3fffffff;
export const COST_INF = INF;
const VLAT = 0.3; // sideways blocks per tick a racer can reach while falling (sprinting)
const SIDE = 30; // walking one block on a ledge

// falling speed (blocks per tick) after dropping h blocks from a standing jump
const SPEED = (() => {
  const t = [];
  let vy = 0.42, y = 0, h = 0;
  for (let i = 0; i < 2000 && h < 400; i++) {
    y += vy;
    vy = (vy - 0.08) * 0.98;
    while (-y >= h && h < 400) { t[h] = Math.max(0.15, -vy); h++; }
  }
  return t;
})();

export function fallSpeed(h) {
  if (h <= 0) return 0.15;
  return SPEED[Math.min(Math.floor(h), SPEED.length - 1)];
}

function walkable(grid, x, y, z) {
  return grid.fit(x, y, z) && grid.get(x, y - 1, z) === BLOCKED;
}

/**
 * grid: level grid, startY: height of the jump spot. Writes out.cost (Int32Array,
 * tenths of a block, COST_INF where the water cannot be reached).
 */
export function* buildField(grid, startY, out) {
  const n = grid.cells.length;
  const cost = new Int32Array(n).fill(INF);
  const layer = grid.sx * grid.sz;
  let work = 0;
  for (let y = grid.minY; y <= grid.maxY; y++) {
    const m = Math.max(1, Math.ceil(fallSpeed(startY - y) / VLAT));
    const half = Math.floor(m / 2);
    for (let z = grid.minZ; z <= grid.maxZ; z++) {
      for (let x = grid.minX; x <= grid.maxX; x++) {
        const i = grid.index(x, y, z);
        const v = grid.cells[i];
        if (v === GOAL) { cost[i] = 0; continue; }
        if (!grid.fit(x, y, z)) continue;
        let best = INF;
        if (y - 1 >= grid.minY) {
          const c = cost[i - layer];
          if (c < INF) best = c + 10;
        }
        // drift one block sideways while falling m blocks: first half straight down
        // in this column, second half in the neighbour column
        if (y - m >= grid.minY) {
          let clearHere = true;
          for (let j = 1; j <= half && clearHere; j++) if (!grid.fit(x, y - j, z) && grid.get(x, y - j, z) !== GOAL) clearHere = false;
          if (clearHere) {
            for (let dx = -1; dx <= 1; dx++) {
              for (let dz = -1; dz <= 1; dz++) {
                if (!dx && !dz) continue;
                const tx = x + dx, tz = z + dz;
                const t = cost[grid.index(tx, y - m, tz)] ?? INF;
                if (!grid.inside(tx, y - m, tz) || t >= INF) continue;
                let ok = true;
                for (let j = half; j < m && ok; j++) {
                  const yy = y - j;
                  if (!grid.fit(tx, yy, tz) && grid.get(tx, yy, tz) !== GOAL) ok = false;
                  if (dx && dz && !(grid.fit(x + dx, yy, z) && grid.fit(x, yy, z + dz))) ok = false;
                }
                if (ok) best = Math.min(best, t + 10 * m + 4);
              }
            }
          }
        }
        cost[i] = best;
      }
    }
    // walking along the jump ledge (cheap Bellman-Ford sweeps). Only there: landing on
    // any floor further down is a crash, so the map must not plan "land, then walk".
    const ledge = Math.abs(y - Math.floor(startY)) <= 1;
    for (let pass = 0; ledge && pass < 16; pass++) {
      let changed = false;
      for (let z = grid.minZ; z <= grid.maxZ; z++) {
        for (let x = grid.minX; x <= grid.maxX; x++) {
          if (!walkable(grid, x, y, z)) continue;
          const i = grid.index(x, y, z);
          for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
            if (!grid.fit(x + dx, y, z + dz)) continue;
            const j = grid.index(x + dx, y, z + dz);
            if (cost[j] < INF && cost[j] + SIDE < cost[i]) { cost[i] = cost[j] + SIDE; changed = true; }
          }
        }
      }
      if (!changed) break;
    }
    if ((++work & 3) === 0) yield;
  }
  out.cost = cost;
}

// cost in "blocks" at a world position (feet), or a large number if hopeless
export function costAt(grid, cost, x, y, z) {
  const fx = Math.floor(x), fy = Math.floor(y + 1e-6), fz = Math.floor(z);
  if (!grid.inside(fx, fy, fz)) return 1e4;
  const c = cost[grid.index(fx, fy, fz)];
  return c >= INF ? 1e4 : c / 10;
}

// run a generator to the end (for tests and small jobs)
export function runToEnd(gen) {
  let r = gen.next();
  while (!r.done) r = gen.next();
  return r.value;
}

void HAZARD;
