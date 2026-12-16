// Made-up dropper levels for testing without the game. Each returns
// { classify, start, end, name }. The shaft interior is x 0..W-1, z 0..W-1,
// the racers stand on a ledge at the top (z = 0..1) and look south (+z).
import { makeRng } from "../src/core/rng.js";
import { step, makeState, DIRS } from "../src/core/physics.js";

// Fly a random but smooth run through an empty shaft and remember every cell the body
// touched on each layer, so floors can be carved around it: the level is then
// guaranteed to be doable (the test replays this exact run to prove it).
function carvedRun(W, H, seed) {
  const r = makeRng(seed);
  const empty = { get: (x, y, z) => (x < 0 || x >= W || z < 0 || z >= W || y <= 0 ? 0 : (y === H - 1 && z <= 1 ? 0 : 1)) };
  const s = makeState(W / 2 + 0.5, H, 0.6);
  const at = new Map();
  const touched = new Map();
  const inputs = [];
  let d = 0;
  for (let t = 0; t < 400 && s.y > 3; t++) {
    if (t % 6 === 0) d = Math.floor(r() * DIRS.length);
    const [dx, dz] = DIRS[d];
    const inp = { dx, dz, sprint: true, jump: t === 0 };
    inputs.push(inp);
    const x0 = s.x, y0 = s.y, z0 = s.z;
    step(empty, s, inp);
    at.set(Math.floor(s.y), { x: s.x, z: s.z });
    // the physics moves Y first, then X, then Z: mark the three swept boxes
    mark(x0 - 0.3, x0 + 0.3, Math.min(y0, s.y), Math.max(y0, s.y) + 1.8, z0 - 0.3, z0 + 0.3);
    mark(Math.min(x0, s.x) - 0.3, Math.max(x0, s.x) + 0.3, s.y, s.y + 1.8, z0 - 0.3, z0 + 0.3);
    mark(s.x - 0.3, s.x + 0.3, s.y, s.y + 1.8, Math.min(z0, s.z) - 0.3, Math.max(z0, s.z) + 0.3);
  }
  function mark(ax, bx, ay, by, az, bz) {
    const E = 1e-6;
    for (let ly = Math.floor(ay + E); ly <= Math.floor(by - E); ly++) {
      if (!touched.has(ly)) touched.set(ly, new Set());
      for (let cx = Math.floor(ax + E); cx <= Math.floor(bx - E); cx++)
        for (let cz = Math.floor(az + E); cz <= Math.floor(bz - E); cz++) touched.get(ly).add(cx + "," + cz);
    }
  }
  const pos = (y) => {
    for (let k = 0; k < 6; k++) { const p = at.get(y + k) ?? at.get(y - k); if (p) return p; }
    return null;
  };
  return { pos, touched: (y) => touched.get(y) ?? new Set(), inputs };
}

function shaft(W, H, inside, opts = {}) {
  const pool = opts.pool; // [x0, z0, x1, z1] or undefined for a full water floor
  const classify = (x, y, z) => {
    if (y < 0 || y > H + 6) return "solid";
    if (x < 0 || x >= W || z < 0 || z >= W) return y > H + 1 ? "air" : "solid";
    if (y === 0) return "solid";
    if (y <= 2) {
      if (!pool) return "water";
      return x >= pool[0] && x <= pool[2] && z >= pool[1] && z <= pool[3] ? "water" : "solid";
    }
    if (y === H - 1 && z <= 1) return "solid"; // jump ledge
    return inside(x, y, z) ? "solid" : "air";
  };
  const end = pool ? { x: (pool[0] + pool[2]) / 2 + 0.5, y: 2, z: (pool[1] + pool[3]) / 2 + 0.5 } : { x: W / 2, y: 2, z: W / 2 };
  return { classify, start: { x: W / 2 + 0.5, y: H, z: 0.6 }, end, yaw: 0 };
}

export function openShaft() {
  return { name: "open", ...shaft(9, 60, () => false) };
}

export function holes(seed = 3) {
  const W = 13, H = 90;
  const run = carvedRun(W, H, seed);
  const floors = new Map();
  for (let y = H - 14; y > 8; y -= 16) floors.set(y, run.touched(y));
  const inside = (x, y, z) => (floors.has(y) ? !floors.get(y).has(x + "," + z) : false);
  return { name: "holes", ...shaft(W, H, inside), proof: run.inputs };
}

export function pillars(seed = 5) {
  const r = makeRng(seed);
  const W = 15, H = 80;
  const cols = [];
  for (let i = 0; i < 18; i++) cols.push({ x: Math.floor(r() * W), z: 2 + Math.floor(r() * (W - 2)), y0: 6 + Math.floor(r() * 50), len: 6 + Math.floor(r() * 18) });
  const inside = (x, y, z) => cols.some((c) => c.x === x && c.z === z && y >= c.y0 && y < c.y0 + c.len);
  return { name: "pillars", ...shaft(W, H, inside, { pool: [5, 5, 9, 9] }) };
}

export function zigzag() {
  const W = 11, H = 100;
  const inside = (x, y, z) => {
    for (let k = 0, y0 = H - 16; y0 > 10; y0 -= 16, k++) {
      if (y === y0) return k % 2 === 0 ? x < 5 : x > 6;
    }
    return false;
  };
  return { name: "zigzag", ...shaft(W, H, inside) };
}

export function rings(seed = 9) {
  const W = 17, H = 110;
  const run = carvedRun(W, H, seed);
  const rs = [];
  for (let y0 = H - 18; y0 > 10; y0 -= 18) { const p = run.pos(y0); if (p) rs.push({ y: y0, cx: p.x, cz: p.z, keep: run.touched(y0) }); }
  const inside = (x, y, z) => {
    for (const q of rs) if (y === q.y) return !q.keep.has(x + "," + z) && Math.hypot(x + 0.5 - q.cx, z + 0.5 - q.cz) > 1.7;
    return false;
  };
  return { name: "rings", ...shaft(W, H, inside), proof: run.inputs };
}

export function lavaFunnel() {
  const W = 15, H = 70;
  const classifyBase = shaft(W, H, (x, y, z) => {
    if (y > 10 && y < H - 3) {
      const m = Math.min(3, Math.floor((H - y) / 20)); // walls step inwards a little
      return x < m || x >= W - m || z < Math.max(2, m) || z >= W - m;
    }
    return false;
  });
  const classify = (x, y, z) => {
    const c = classifyBase.classify(x, y, z);
    if (c === "air" && y === 30 && x >= 5 && x <= 9 && z >= 3 && z <= 7) return "lava";
    return c;
  };
  return { name: "lava-funnel", ...classifyBase, classify };
}

export const ALL = [openShaft, holes, pillars, zigzag, rings, lavaFunnel,
  () => ({ ...holes(21), name: "holes-b" }), () => ({ ...holes(42), name: "holes-c" }), () => ({ ...rings(77), name: "rings-b" })];
