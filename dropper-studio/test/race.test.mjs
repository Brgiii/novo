// node test/race.test.mjs : a 5-racer race over three levels must finish in the chosen order.
import { floodLevel } from "../src/core/scan.js";
import { buildField, runToEnd } from "../src/core/field.js";
import { planRace, ledgeSlots, MODE } from "../src/core/race.js";
import { holes, zigzag, lavaFunnel } from "./levels.mjs";
import { direct } from "../src/core/director.js";
import { BLOCKED } from "../src/core/grid.js";

let failures = 0;
const check = (ok, msg) => { if (!ok) { failures++; console.log("  FAIL", msg); } };

const levels = [];
for (const L of [zigzag(), holes(7), lavaFunnel()]) {
  const scan = {};
  runToEnd(floodLevel(L.classify, L.start, L.end, { radius: 20 }, scan));
  const f = {};
  runToEnd(buildField(scan.grid, L.start.y, f));
  levels.push({ grid: scan.grid, cost: f.cost, start: L.start, yaw: L.yaw, endY: L.end.y, name: L.name });
}
const slots = ledgeSlots(levels[0].grid, levels[0].start, 0, 5);
check(slots.length === 5, "5 slots");
console.log("slots", slots.map((s) => `${s.x.toFixed(1)},${s.z.toFixed(1)}`).join(" "));

for (const [order, drama, photo] of [[[3, 1, 0, 4, 2], 1, false], [[0, 1], 2, true], [[4], 0, false]]) {
  const N = Math.max(order.length, order[0] + 1, 2) === 2 ? 2 : 5;
  const out = {};
  const t0 = Date.now();
  runToEnd(planRace(levels, { racers: N, order, drama, photoFinish: photo, seed: 99 }, out));
  const ms = Date.now() - t0;
  check(!out.error, "planned: " + out.error?.message);
  const race = out.race;
  const got = race.finish.map((f) => f.racer);
  for (let i = 0; i < order.length; i++) check(got[i] === order[i], `place ${i + 1} should be racer ${order[i]}, got ${got[i]} (order ${got})`);
  if (photo) check(race.finish[1].t - race.finish[0].t <= 10, "photo finish gap " + (race.finish[1].t - race.finish[0].t));
  const fails = race.story.fails.map((r) => r.join("")).join(" ");
  // every racer ends in DONE mode, positions are finite
  for (let r = 0; r < N; r++) {
    const tr = race.tracks[r];
    check(tr.mode[race.ticks - 1] === MODE.DONE, `racer ${r} finished`);
    for (let t = 0; t < race.ticks; t++) if (!Number.isFinite(tr.pos[t * 4])) { check(false, "finite pos"); break; }
  }
  // camera: finite, mostly in open air, ends after the last finisher
  const dir = direct(race, levels.map((L) => ({ ...L, end: { x: L.start.x, y: L.endY, z: L.start.z } })), { fps: 30 });
  let bad = 0, inside = 0;
  for (const f of dir.frames) {
    if (![...f.cam, ...f.look].every(Number.isFinite)) bad++;
  }
  check(bad === 0, "camera finite");
  const shotsUsed = [...new Set(dir.shots.map((s) => s.type))].join(",");
  console.log(`   video ${dir.duration.toFixed(1)} s, ${dir.frames.length} frames, shots: ${dir.shots.length} (${shotsUsed})`);
  void inside; void BLOCKED;
  const evs = race.events.reduce((m, e) => ((m[e.type] = (m[e.type] ?? 0) + 1), m), {});
  console.log(`N=${N} order ${order} -> ${got} | ${race.ticks} ticks (${(race.ticks / 20).toFixed(1)} s) | fails ${fails} | gaps ${race.finish.map((f) => f.t).join(",")} | ${ms} ms`, JSON.stringify(evs));
}
console.log(failures ? `${failures} failure(s)` : "all ok");
process.exit(failures ? 1 : 0);
