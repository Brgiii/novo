// Flood fill of one level from the jump spot down to the landing water.
// classify(x, y, z) returns "air", "water", "lava" or "solid" for a block.
import { Grid, FREE, GOAL, HAZARD } from "./grid.js";

export function* floodLevel(classify, start, end, opts, out) {
  const R = opts.radius ?? 24;
  const goalBand = opts.goalBand ?? 2;
  const top = opts.top ?? 8; // room above the jump spot (the camera needs it too)
  const maxCells = opts.maxCells ?? 400000;
  const sx = Math.floor(start.x), sy = Math.floor(start.y), sz = Math.floor(start.z);
  const ex = Math.floor(end.x), ey = Math.floor(end.y), ez = Math.floor(end.z);
  const grid = new Grid(
    Math.min(sx, ex) - R, Math.min(sy, ey) - 2, Math.min(sz, ez) - R,
    Math.max(sx, ex) + R, Math.max(sy, ey) + top, Math.max(sz, ez) + R,
  );
  const n = grid.cells.length;
  const seen = new Uint8Array(n);
  const queue = new Int32Array(Math.min(n, maxCells + 64));
  let head = 0, tail = 0, filled = 0, goals = 0, truncated = false;
  const push = (x, y, z) => {
    if (!grid.inside(x, y, z)) return;
    const i = grid.index(x, y, z);
    if (seen[i]) return;
    seen[i] = 1;
    if (tail >= queue.length) { truncated = true; return; }
    queue[tail++] = i;
  };
  push(sx, sy, sz); push(sx, sy + 1, sz); push(ex, ey, ez); push(ex, ey + 1, ez);
  while (head < tail) {
    const i = queue[head++];
    const [x, y, z] = grid.coords(i);
    const c = classify(x, y, z);
    if (c === "solid") continue;
    if (c === "lava") { grid.cells[i] = HAZARD; continue; }
    if (c === "water" && y <= ey + goalBand) { grid.cells[i] = GOAL; goals++; }
    else grid.cells[i] = FREE;
    filled++;
    push(x + 1, y, z); push(x - 1, y, z);
    push(x, y + 1, z); push(x, y - 1, z);
    push(x, y, z + 1); push(x, y, z - 1);
    if ((filled & 2047) === 0) yield;
  }
  out.grid = grid;
  out.filled = filled;
  out.goals = goals;
  out.truncated = truncated;
}
