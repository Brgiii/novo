// Movement of a racer, tick by tick, with the same numbers vanilla Minecraft uses for
// players and mobs: gravity 0.08, air drag 0.98, air control 0.02 (0.026 sprinting),
// jump 0.42. Bodies are 0.6 wide and 1.8 tall, like a player, because dropper maps
// are built for that size.
import { BLOCKED, GOAL, HAZARD } from "./grid.js";

export const GRAVITY = 0.08;
export const DRAG_Y = 0.98;
export const AIR_FRICTION = 0.91;
export const GROUND_FRICTION = 0.546; // 0.6 slipperiness * 0.91
export const AIR_ACCEL = 0.02;
export const AIR_ACCEL_SPRINT = 0.026;
export const GROUND_ACCEL = 0.1;
export const GROUND_ACCEL_SPRINT = 0.13;
export const JUMP_VY = 0.42;
export const SPRINT_JUMP_BOOST = 0.2;
export const CRASH_VY = -0.6; // landing faster than this on a block is a failed jump
export const HALF_W = 0.3;
export const HEIGHT = 1.8;

const EPS = 1e-7;

// 8 directions plus "no key", as unit vectors on x/z
export const DIRS = [[0, 0]];
for (let k = 0; k < 8; k++) {
  const a = (k * Math.PI) / 4;
  DIRS.push([Math.round(Math.cos(a) * 1e6) / 1e6, Math.round(Math.sin(a) * 1e6) / 1e6]);
}

export function makeState(x, y, z) {
  return { x, y, z, vx: 0, vy: 0, vz: 0, onGround: true, fall: 0 };
}

export function cloneState(s) {
  return { x: s.x, y: s.y, z: s.z, vx: s.vx, vy: s.vy, vz: s.vz, onGround: s.onGround, fall: s.fall };
}

function solid(grid, x, y, z) {
  return grid.get(x, y, z) === BLOCKED;
}

// How far the box can move along one axis before touching a solid cell.
// axis: 0 = x, 1 = y, 2 = z. box: [x0, y0, z0, x1, y1, z1].
function sweep(grid, box, axis, d) {
  if (d === 0) return 0;
  const b = (axis + 1) % 3, c = (axis + 2) % 3;
  const b0 = Math.floor(box[b] + EPS), b1 = Math.ceil(box[b + 3] - EPS) - 1;
  const c0 = Math.floor(box[c] + EPS), c1 = Math.ceil(box[c + 3] - EPS) - 1;
  const at = (a, bb, cc) => {
    const p = [0, 0, 0];
    p[axis] = a; p[b] = bb; p[c] = cc;
    return solid(grid, p[0], p[1], p[2]);
  };
  const layerBlocked = (a) => {
    for (let i = b0; i <= b1; i++) for (let j = c0; j <= c1; j++) if (at(a, i, j)) return true;
    return false;
  };
  if (d > 0) {
    const a1 = box[axis + 3];
    const first = Math.ceil(a1 - EPS), last = Math.ceil(a1 + d - EPS) - 1;
    for (let k = first; k <= last; k++) if (layerBlocked(k)) return Math.max(0, k - a1 - EPS);
    return d;
  }
  const a0 = box[axis];
  const first = Math.floor(a0 - 1 + EPS), last = Math.floor(a0 + d + EPS);
  for (let k = first; k >= last; k--) if (layerBlocked(k)) return Math.min(0, k + 1 - a0 + EPS);
  return d;
}

function boxOf(s) {
  return [s.x - HALF_W, s.y, s.z - HALF_W, s.x + HALF_W, s.y + HEIGHT, s.z + HALF_W];
}

// What the body is touching after a move: "goal" (feet in the landing water),
// "hazard" (any lava) or null.
function touching(grid, s) {
  const x0 = Math.floor(s.x - HALF_W + EPS), x1 = Math.ceil(s.x + HALF_W - EPS) - 1;
  const z0 = Math.floor(s.z - HALF_W + EPS), z1 = Math.ceil(s.z + HALF_W - EPS) - 1;
  const y0 = Math.floor(s.y + EPS), y1 = Math.ceil(s.y + HEIGHT - EPS) - 1;
  let goal = false;
  for (let y = y0; y <= y1; y++)
    for (let x = x0; x <= x1; x++)
      for (let z = z0; z <= z1; z++) {
        const v = grid.get(x, y, z);
        if (v === HAZARD) return "hazard";
        if (v === GOAL && y === y0) goal = true;
      }
  return goal ? "goal" : null;
}

// One game tick. input = { dx, dz, sprint, jump }. Mutates s and returns an event:
// null, "goal", "hazard" or "crash" (hit a block from above too fast).
export function step(grid, s, input) {
  if (s.onGround && input.jump) {
    s.vy = JUMP_VY;
    if (input.sprint && (input.dx || input.dz)) {
      s.vx += input.dx * SPRINT_JUMP_BOOST;
      s.vz += input.dz * SPRINT_JUMP_BOOST;
    }
  }
  const accel = s.onGround
    ? (input.sprint ? GROUND_ACCEL_SPRINT : GROUND_ACCEL)
    : (input.sprint ? AIR_ACCEL_SPRINT : AIR_ACCEL);
  s.vx += input.dx * accel;
  s.vz += input.dz * accel;

  const vyBefore = s.vy;
  const box = boxOf(s);
  const dy = sweep(grid, box, 1, s.vy);
  s.y += dy; box[1] += dy; box[4] += dy;
  const hitY = dy !== s.vy;
  const dx = sweep(grid, box, 0, s.vx);
  s.x += dx; box[0] += dx; box[3] += dx;
  const dz = sweep(grid, box, 2, s.vz);
  s.z += dz;

  let event = null;
  if (hitY && vyBefore < 0) {
    s.onGround = true;
    if (vyBefore < CRASH_VY) event = "crash";
    s.vy = 0;
  } else {
    if (hitY) s.vy = 0;
    s.onGround = false;
  }
  if (dx !== s.vx) s.vx = 0;
  if (dz !== s.vz) s.vz = 0;
  if (!s.onGround && vyBefore < 0) s.fall += -dy;

  const t = touching(grid, s);
  if (t === "hazard") event = "hazard";
  else if (t === "goal") event = "goal"; // water saves you from any height, even one block deep

  s.vy = (s.vy - GRAVITY) * DRAG_Y;
  const f = s.onGround ? GROUND_FRICTION : AIR_FRICTION;
  s.vx *= f;
  s.vz *= f;
  return event;
}

// Minecraft yaw: 0 faces +z (south), 90 faces -x (west).
export function yawOf(vx, vz, fallback) {
  if (vx * vx + vz * vz < 1e-4) return fallback;
  return (Math.atan2(-vx, vz) * 180) / Math.PI;
}
