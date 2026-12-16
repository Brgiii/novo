// node test/plan.test.mjs : scan, plan and crash-plan every synthetic level.
import { floodLevel } from "../src/core/scan.js";
import { buildField, runToEnd } from "../src/core/field.js";
import { planAttempt, planCrash } from "../src/core/planner.js";
import { step, makeState } from "../src/core/physics.js";
import { ALL } from "./levels.mjs";

let failures = 0;
const check = (ok, msg) => { if (!ok) { failures++; console.log("  FAIL", msg); } };

// physics sanity: free fall reaches about -3.92 blocks/tick
{
  const fake = { get: () => 1 };
  const s = makeState(0, 1000, 0);
  s.onGround = false;
  for (let i = 0; i < 600; i++) step(fake, s, { dx: 0, dz: 0, sprint: false, jump: false });
  check(Math.abs(s.vy + 3.92) < 0.01, `terminal velocity ${s.vy}`);
}

for (const make of ALL) {
  const L = make();
  const t0 = Date.now();
  const scan = {};
  runToEnd(floodLevel(L.classify, L.start, L.end, { radius: 20 }, scan));
  const f = {};
  runToEnd(buildField(scan.grid, L.start.y, f));
  const level = { grid: scan.grid, cost: f.cost, yaw: L.yaw };
  if (L.proof) {
    // the carved level must be doable: replay the run it was carved around
    const s = makeState(L.start.x, L.start.y, L.start.z);
    let ev = null;
    for (const inp of L.proof) { ev = step(scan.grid, s, inp); if (ev) break; }
    for (let k = 0; k < 40 && !ev; k++) ev = step(scan.grid, s, { dx: 0, dz: 0, sprint: false, jump: false });
    check(ev === "goal", `${L.name}: carved run does not pass its own level (${ev} at ${s.x.toFixed(1)},${s.y.toFixed(1)},${s.z.toFixed(1)})`);
  }
  const t1 = Date.now();
  const plan = {};
  runToEnd(planAttempt(level, L.start, { seed: 11 }, plan));
  const t2 = Date.now();
  check(plan.outcome === "goal", `${L.name}: no path`);
  const crash = {};
  if (plan.outcome === "goal") runToEnd(planCrash(level, plan, { seed: 5 }, crash));
  const t3 = Date.now();
  check(L.name === "open" || plan.outcome !== "goal" || crash.outcome === "crash" || crash.outcome === "hazard", `${L.name}: no crash found`);
  const last = plan.frames[plan.frames.length - 1];
  console.log(
    `${L.name.padEnd(12)} cells ${String(scan.filled).padStart(6)} goals ${String(scan.goals).padStart(4)} ` +
    `| scan+field ${t1 - t0}ms plan ${t2 - t1}ms (${plan.frames.length} ticks) crash ${t3 - t2}ms (${crash.outcome}, ${crash.frames?.length} ticks)` +
    (last ? ` end ${last.x.toFixed(1)},${last.y.toFixed(1)},${last.z.toFixed(1)}` : ""),
  );
}
console.log(failures ? `${failures} failure(s)` : "all ok");
process.exit(failures ? 1 : 0);
