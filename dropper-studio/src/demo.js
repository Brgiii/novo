// A small built-in dropper map (three levels) so the program opens with a race already
// running. Each level's obstacles are carved around a real simulated run, so it is
// always doable.
import { VoxelWorld } from "./import/world.js";
import { step, makeState, DIRS } from "./core/physics.js";
import { makeRng } from "./core/rng.js";

const W = 11;

function carvedRun(H, seed) {
  const r = makeRng(seed);
  const empty = { get: (x, y, z) => (x < 0 || x >= W || z < 0 || z >= W || y <= 0 ? 0 : y === H - 1 && z <= 1 ? 0 : 1) };
  const s = makeState(W / 2 + 0.5, H, 0.6);
  const touched = new Map();
  const mark = (ax, bx, ay, by, az, bz) => {
    for (let ly = Math.floor(ay + 1e-6); ly <= Math.floor(by - 1e-6); ly++) {
      if (!touched.has(ly)) touched.set(ly, new Set());
      for (let cx = Math.floor(ax + 1e-6); cx <= Math.floor(bx - 1e-6); cx++)
        for (let cz = Math.floor(az + 1e-6); cz <= Math.floor(bz - 1e-6); cz++) touched.get(ly).add(cx + "," + cz);
    }
  };
  let d = 0;
  for (let t = 0; t < 400 && s.y > 3; t++) {
    if (t % 7 === 0) d = 1 + Math.floor(r() * 8);
    const [dx, dz] = DIRS[d];
    const x0 = s.x, y0 = s.y, z0 = s.z;
    step(empty, s, { dx, dz, sprint: true, jump: t === 0 });
    // a little wider than the body, so the holes are fair
    mark(x0 - 0.55, x0 + 0.55, Math.min(y0, s.y), Math.max(y0, s.y) + 1.8, z0 - 0.55, z0 + 0.55);
    mark(Math.min(x0, s.x) - 0.55, Math.max(x0, s.x) + 0.55, s.y, s.y + 1.8, z0 - 0.55, z0 + 0.55);
    mark(s.x - 0.55, s.x + 0.55, s.y, s.y + 1.8, Math.min(z0, s.z) - 0.55, Math.max(z0, s.z) + 0.55);
  }
  return (y) => touched.get(y) ?? new Set();
}

const THEMES = [
  { wall: ["light_blue_concrete", "white_concrete", "cyan_concrete"], floor: "yellow_concrete", accent: "orange_concrete", glass: "light_blue_stained_glass" },
  { wall: ["lime_concrete", "white_concrete", "green_concrete"], floor: "pink_concrete", accent: "magenta_concrete", glass: "lime_stained_glass" },
  { wall: ["orange_concrete", "white_concrete", "red_concrete"], floor: "light_blue_concrete", accent: "blue_concrete", glass: "orange_stained_glass" },
];

export function demoWorld() {
  const world = new VoxelWorld();
  world.name = "Demo dropper";
  const levels = [];
  const set = (x, y, z, name) => world.set(x, y, z, world.paletteId("minecraft:" + name));
  for (let i = 0; i < 3; i++) {
    const th = THEMES[i];
    const H = 64 + i * 6;
    const ox = i * 40, oy = 60, oz = 0;
    const run = carvedRun(H, 11 + i * 17);
    // floors with holes every 12 blocks, alternating with glass rings
    const floors = new Map();
    for (let y = H - 13, k = 0; y > 8; y -= 12, k++) floors.set(y, { cells: run(y), kind: k % 3 });
    for (let y = 0; y <= H + 4; y++) {
      for (let x = -1; x <= W; x++) {
        for (let z = -1; z <= W; z++) {
          const wall = x < 0 || x >= W || z < 0 || z >= W;
          let b = null;
          if (wall) b = y <= H + 3 ? th.wall[Math.floor(y / 4) % th.wall.length] : null;
          else if (y === 0) b = "stone";
          else if (y <= 2) b = "water";
          else if (y === H - 1 && z <= 1) b = th.floor;
          else if (y === H + 4) b = "glowstone";
          else if (floors.has(y)) {
            const f = floors.get(y);
            if (!f.cells.has(x + "," + z)) b = f.kind === 1 ? th.glass : f.kind === 2 ? th.accent : th.floor;
          }
          if (b) set(ox + x, oy + y, oz + z, b);
        }
      }
    }
    // a couple of torches and lanterns on the walls for looks (they do not block)
    for (let y = 8; y < H; y += 10) set(ox + 0, oy + y, oz + W - 1, "torch");
    levels.push({ start: { x: ox + W / 2 + 0.5, y: oy + H, z: oz + 0.6 }, end: { x: ox + W / 2 + 0.5, y: oy + 2, z: oz + W / 2 + 0.5 }, yaw: 0, height: H - 2, source: "demo" });
  }
  return { world, levels };
}
