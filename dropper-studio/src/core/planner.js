// Finds how a racer gets through one level: it tries every key combination each tick
// (beam search) with the real physics, keeps the most promising few, and stops when one
// of them lands in the water. A crash plan starts from a good run and adds one mistake.
import { step, cloneState, makeState, DIRS, yawOf } from "./physics.js";
import { costAt } from "./field.js";
import { makeRng } from "./rng.js";
import { BLOCKED, GOAL, HAZARD } from "./grid.js";

const GROUND_INPUTS = [];
const AIR_INPUTS = [];
for (let d = 0; d < DIRS.length; d++) {
  const [dx, dz] = DIRS[d];
  AIR_INPUTS.push({ d, dx, dz, sprint: true, jump: false });
  GROUND_INPUTS.push({ d, dx, dz, sprint: true, jump: false });
  GROUND_INPUTS.push({ d, dx, dz, sprint: true, jump: true });
}

function blockedAround(grid, s) {
  const x = Math.floor(s.x), y = Math.floor(s.y), z = Math.floor(s.z);
  let n = 0;
  for (let dx = -1; dx <= 1; dx++)
    for (let dz = -1; dz <= 1; dz++) {
      if (!dx && !dz) continue;
      if (grid.get(x + dx, y, z + dz) === BLOCKED) n++;
      if (grid.get(x + dx, y - 1, z + dz) === BLOCKED) n++;
    }
  return n;
}

// Best cost the body can still reach in k ticks: it tries holding each direction (and
// braking against its drift), ignoring the fine details of collisions but stopping a
// projection as soon as it runs into a block, so floors are not "jumped through".
const PROJ = [...DIRS.map(([dx, dz]) => [dx, dz, false]), [0, 0, true]];
function lookahead(grid, cost, s, k) {
  let best = 1e4;
  for (const [dx, dz, brake] of PROJ) {
    let x = s.x, y = s.y, z = s.z, vx = s.vx, vy = s.vy, vz = s.vz;
    let ok = true;
    for (let i = 0; i < k && ok; i++) {
      if (brake) {
        const sp = Math.hypot(vx, vz);
        if (sp > 0.03) { vx -= (vx / sp) * 0.026; vz -= (vz / sp) * 0.026; }
      } else { vx += dx * 0.026; vz += dz * 0.026; }
      const n = Math.max(1, Math.ceil(Math.max(Math.abs(vx), Math.abs(vy), Math.abs(vz)) / 0.5));
      for (let j = 1; j <= n && ok; j++) {
        const px = x + (vx * j) / n, py = Math.floor(y + (vy * j) / n), pz = z + (vz * j) / n;
        for (let q = 0; q < 4; q++) {
          const c = grid.get(Math.floor(px + (q & 1 ? 0.29 : -0.29)), py, Math.floor(pz + (q & 2 ? 0.29 : -0.29)));
          if (c === BLOCKED || c === HAZARD) { ok = false; break; }
          if (c === GOAL) return 0;
        }
      }
      x += vx; y += vy; z += vz;
      vy = (vy - 0.08) * 0.98; vx *= 0.91; vz *= 0.91;
    }
    if (ok) best = Math.min(best, bodyCost(grid, cost, x, y, z));
  }
  return best;
}

// cost of the cells under the whole body (the worst one): a body hanging over the edge
// of a hole is not "in" the hole
function bodyCost(grid, cost, x, y, z) {
  let c = 0;
  for (let q = 0; q < 4; q++) c = Math.max(c, costAt(grid, cost, x + (q & 1 ? 0.29 : -0.29), y, z + (q & 2 ? 0.29 : -0.29)));
  return c;
}

function framesFrom(states, yaw0) {
  const out = [];
  let yaw = yaw0;
  for (const s of states) {
    yaw = yawOf(s.vx, s.vz, yaw);
    out.push({ x: s.x, y: s.y, z: s.z, yaw });
  }
  return out;
}

/**
 * level: { grid, cost, yaw }
 * start: feet position standing on the jump platform
 * opts: { seed, beam, maxTicks, others: [{ frames, offset }] }
 * out gets: states, frames, outcome ("goal" | "none")
 */
export function* planAttempt(level, start, opts, out) {
  const { grid, cost } = level;
  const rng = makeRng(opts.seed ?? 1);
  const K = opts.beam ?? 90;
  const maxTicks = opts.maxTicks ?? 600;
  const others = opts.others ?? [];
  const s0 = makeState(start.x, start.y, start.z);
  let beam = [{ s: s0, parent: null, d: 0, jumped: false }];
  let done = null;

  for (let t = 1; t <= maxTicks && !done; t++) {
    const cand = [];
    const best = new Map();
    for (const node of beam) {
      const inputs = node.s.onGround ? GROUND_INPUTS : AIR_INPUTS;
      for (const inp of inputs) {
        const s = cloneState(node.s);
        const wasGround = s.onGround;
        const ev = step(grid, s, inp);
        if (ev === "crash" || ev === "hazard") continue;
        const jumped = node.jumped || (wasGround && inp.jump);
        const n = { s, parent: node, d: inp.d, jumped, score: 0 };
        if (ev === "goal") { done = n; break; }

        const here = bodyCost(grid, cost, s.x, s.y, s.z);
        const look = s.onGround ? here : lookahead(grid, cost, s, 8);
        let score = here + 0.8 * look;
        if (s.onGround) score += 1.5;
        if (!jumped && !s.onGround) score += 2; // walked off instead of jumping
        if (inp.d !== node.d) score += 0.35; // smooth steering, no twitching
        score += 0.2 * blockedAround(grid, s);
        for (const o of others) {
          const f = o.frames[t + o.offset];
          if (!f) continue;
          const dd = Math.hypot(f.x - s.x, (f.y - s.y) * 0.5, f.z - s.z);
          if (dd < 1.4) score += (1.4 - dd) * 6;
        }
        score += rng() * 0.25;
        n.score = score;

        // same quarter-block spot and similar speed = same node (keeps the beam varied
        // without losing the precise positions that tight holes need)
        const key =
          (grid.index(Math.floor(s.x), Math.floor(s.y + 1e-6), Math.floor(s.z)) * 16 +
            Math.floor((s.x % 1) * 4) * 4 + Math.floor((s.z % 1) * 4)) * 2000 +
          (Math.round(s.vx * 8) + 20) * 41 + (Math.round(s.vz * 8) + 20) + (s.onGround ? 0.5 : 0);
        const prev = best.get(key);
        if (prev === undefined || prev.score > score) best.set(key, n);
      }
      if (done) break;
    }
    if (done) break;
    for (const n of best.values()) cand.push(n);
    if (!cand.length) { out.diedAt = t; out.lastBeam = beam.slice(0, 5).map((n) => n.s); break; }
    cand.sort((a, b) => a.score - b.score);
    // keep a mix of speeds, so slow careful runs are not crowded out by fast ones
    const perBucket = new Map();
    const next = [];
    for (const n of cand) {
      const vb = (Math.round(n.s.vx * 6) + 20) * 41 + (Math.round(n.s.vz * 6) + 20);
      const c = perBucket.get(vb) ?? 0;
      if (c >= 4) continue;
      perBucket.set(vb, c + 1);
      next.push(n);
      if (next.length >= K) break;
    }
    beam = next;
    if ((t & 3) === 0) yield;
  }

  if (!done) {
    out.outcome = "none";
    out.states = [];
    out.frames = [];
    return;
  }
  const states = [];
  for (let n = done; n; n = n.parent) states.push(n.s);
  states.reverse();
  out.outcome = "goal";
  out.states = states;
  out.frames = framesFrom(states, level.yaw);
}

/**
 * From a successful run, find a believable mistake: at some point the racer steers the
 * wrong way, tries to fix it too late and lands on a block. Prefers near misses close to
 * the bottom. out gets states, frames, outcome ("crash" | "hazard") or outcome "none".
 */
export function* planCrash(level, success, opts, out) {
  const { grid } = level;
  const rng = makeRng(opts.seed ?? 7);
  const states = success.states;
  const N = states.length;
  let best = null;
  const holds = [3, 6, 10, 16];
  let work = 0;
  for (let T = Math.max(1, Math.floor(N * 0.3)); T < N - 3; T += 2) {
    for (let d = 1; d < DIRS.length; d++) {
      const [dx, dz] = DIRS[d];
      for (const hold of holds) {
        const s = cloneState(states[T]);
        const seq = [];
        let ev = null;
        for (let k = 0; k < 160; k++) {
          let inp;
          if (k < hold) inp = { dx, dz, sprint: true, jump: false };
          else if (k < hold + 5) inp = { dx: -dx, dz: -dz, sprint: true, jump: false };
          else inp = { dx: 0, dz: 0, sprint: false, jump: false };
          ev = step(grid, s, inp);
          seq.push(cloneState(s));
          if (ev) break;
        }
        if ((ev !== "crash" && ev !== "hazard") || seq.length < 5) continue;
        const last = seq[seq.length - 1];
        // how close the good run was at the same height: a near miss looks best
        let miss = 99;
        for (let j = T; j < N; j++) {
          if (Math.abs(states[j].y - last.y) < 2.5) {
            miss = Math.min(miss, Math.hypot(states[j].x - last.x, states[j].z - last.z));
          }
        }
        const score = Math.min(miss, 6) + (last.y - states[N - 1].y) * 0.04 - (T / N) * 1.5 + rng() * 0.3;
        if (!best || score < best.score) best = { score, T, seq, ev };
      }
    }
    if ((++work & 1) === 0) yield;
  }
  if (!best) {
    out.outcome = "none";
    out.states = [];
    out.frames = [];
    return;
  }
  const all = states.slice(0, best.T + 1).concat(best.seq);
  out.outcome = best.ev;
  out.states = all;
  out.frames = framesFrom(all, level.yaw);
}

/**
 * planAttempt with retries: a different random nudge per try (bigger beams do not help
 * as much as a different first guess). out as in planAttempt, plus out.tries.
 */
export function* planRun(level, start, opts, out) {
  const tries = opts.tries ?? 10;
  for (let k = 0; k < tries; k++) {
    const o = {};
    yield* planAttempt(level, start, { ...opts, seed: (opts.seed ?? 1) + k * 7919, maxTicks: opts.maxTicks ?? 500 }, o);
    if (o.outcome === "goal") {
      Object.assign(out, o, { tries: k + 1 });
      return;
    }
  }
  out.outcome = "none";
  out.states = [];
  out.frames = [];
  out.tries = tries;
}
