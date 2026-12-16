// Turns planned runs into one race: every racer goes through the levels on their own
// clock (no turns), crashes, respawns and tries again, and the finishing order is the
// one the user picked. Output is a tick-by-tick track per racer plus a list of events.
import { planRun, planCrash } from "./planner.js";
import { BLOCKED, GOAL } from "./grid.js";
import { makeRng } from "./rng.js";
import { yawOf } from "./physics.js";

export const TPS = 20;
export const MODE = { STAND: 0, WALK: 1, AIR: 2, DEAD: 3, WATER: 4, DONE: 5 };

const INTRO = 70; // ticks of standing still before GO (countdown)
const DEAD = 26; // a crashed racer lies there this long, then respawns
const WATER = 14; // ticks in the water before being sent to the next level
const OUTRO = 70; // ticks after the last finisher

/**
 * Where up to n racers stand on the jump ledge: standable cells near the start, side by
 * side across the jump direction. Falls back to small offsets when the ledge is tiny.
 */
export function ledgeSlots(grid, start, yaw, n) {
  const fx = -Math.sin((yaw * Math.PI) / 180), fz = Math.cos((yaw * Math.PI) / 180);
  const sy = Math.floor(start.y + 1e-6);
  const cells = [];
  const sx = Math.floor(start.x), sz = Math.floor(start.z);
  const seen = new Set();
  const queue = [[sx, sz]];
  seen.add(sx + "," + sz);
  const stand = (x, z) => grid.fit(x, sy, z) && grid.get(x, sy - 1, z) === BLOCKED;
  while (queue.length && cells.length < 200) {
    const [x, z] = queue.shift();
    if (!stand(x, z)) continue;
    cells.push([x + 0.5, z + 0.5]);
    for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const k = x + dx + "," + (z + dz);
      if (Math.abs(x + dx - sx) > 6 || Math.abs(z + dz - sz) > 6 || seen.has(k)) continue;
      seen.add(k);
      queue.push([x + dx, z + dz]);
    }
  }
  const slots = [];
  const scored = cells.map(([x, z]) => {
    const ox = x - start.x, oz = z - start.z;
    const along = ox * fx + oz * fz, side = -ox * fz + oz * fx;
    return { x, z, s: Math.abs(along) * 2 + Math.abs(side) * 0.6 };
  }).sort((a, b) => a.s - b.s);
  for (const c of scored) {
    if (slots.length >= n) break;
    if (slots.every((p) => Math.hypot(p.x - c.x, p.z - c.z) >= 0.95)) slots.push({ x: c.x, y: start.y, z: c.z });
  }
  // the clicked spot itself goes first if it is free, so racer 1 starts where the user stood
  if (!slots.length) slots.push({ x: start.x, y: start.y, z: start.z });
  let k = 0;
  while (slots.length < n) {
    const a = (k++ * 2.4) % (Math.PI * 2);
    slots.push({ x: start.x + Math.cos(a) * 0.45, y: start.y, z: start.z + Math.sin(a) * 0.45 });
  }
  // left to right as seen from behind, so the line-up looks tidy
  return slots.sort((a, b) => (-(a.x - start.x) * fz + (a.z - start.z) * fx) - (-(b.x - start.x) * fz + (b.z - start.z) * fx));
}

/**
 * levels: [{ grid, cost, start, yaw, name }]
 * opts: {
 *   racers: 2..5,
 *   order: finishing order as racer indexes (first = winner); missing ones are random,
 *   drama: 0 calm, 1 normal, 2 a lot of crashes,
 *   photoFinish: winner beats second by a hair,
 *   fails: per racer total crash count or null for automatic,
 *   seed
 * }
 * progress(fraction, text) is called while planning. Writes out.race.
 */
export function* planRace(levels, opts, out, progress = () => {}) {
  const N = opts.racers;
  const rng = makeRng(opts.seed ?? 1);
  const seedBase = Math.floor(rng() * 1e6);
  const plans = []; // plans[l][r] = { success, crashes: [] , slot }
  const jobs = levels.length * N;
  let done = 0;
  for (let l = 0; l < levels.length; l++) {
    const L = levels[l];
    const level = { grid: L.grid, cost: L.cost, yaw: L.yaw };
    const slots = ledgeSlots(L.grid, L.start, L.yaw, N);
    plans.push([]);
    const others = [];
    for (let r = 0; r < N; r++) {
      progress(done / jobs, `Nivo ${l + 1}: lik ${r + 1} traži put`);
      const success = {};
      yield* planRun(level, slots[r], { seed: seedBase + l * 101 + r * 13, others: l === 0 ? others : [] }, success);
      if (success.outcome !== "goal") {
        // try once more without keeping distance from the others
        yield* planRun(level, slots[r], { seed: seedBase + l * 101 + r * 13 + 5, tries: 14 }, success);
      }
      if (success.outcome !== "goal") {
        out.error = { level: l, racer: r, message: `Nivo ${l + 1}: nisam našao put do vode od starta.` };
        return;
      }
      others.push({ frames: success.frames, offset: 0 });
      const crashes = [];
      for (let k = 0; k < 2; k++) {
        const c = {};
        yield* planCrash(level, success, { seed: seedBase + l * 31 + r * 7 + k * 1009 }, c);
        if (c.outcome === "crash" || c.outcome === "hazard") {
          if (!crashes.some((o) => o.states.length === c.states.length)) crashes.push(c);
        }
      }
      plans[l].push({ success, crashes, slot: slots[r] });
      done++;
    }
  }
  progress(1, "Slažem priču trke");
  const story = chooseStory(plans, opts, rng);
  out.race = buildTracks(levels, plans, story, N);
  out.race.story = story;
}

// --- the story: who crashes where, and how long everybody hesitates -------------------

function chooseStory(plans, opts, rng) {
  const N = opts.racers, Lc = plans.length;
  const order = completeOrder(opts.order ?? [], N, rng);
  const p = [0.1, 0.22, 0.38][opts.drama ?? 1];
  const wantFails = opts.fails ?? [];
  const lead = opts.photoFinish ? [2, 10] : [14, 70];
  const minGap = 6;
  const budget = 16 * Lc; // hesitation ticks we may add to a racer
  const dur = (l, r, f) => {
    const P = plans[l][r];
    let t = P.success.states.length;
    for (let k = 0; k < f; k++) t += P.crashes[k % P.crashes.length].states.length + DEAD + 10;
    return t;
  };
  let best = null;
  for (let iter = 0; iter < 5000; iter++) {
    const fails = [];
    for (let r = 0; r < N; r++) {
      const row = new Array(Lc).fill(0);
      const total = wantFails[r];
      if (total != null && total >= 0) {
        const can = [];
        for (let l = 0; l < Lc; l++) if (plans[l][r].crashes.length) can.push(l);
        for (let k = 0; k < total && can.length; k++) row[can[Math.floor(rng() * can.length)]]++;
      } else {
        for (let l = 0; l < Lc; l++) {
          if (!plans[l][r].crashes.length) continue;
          let f = 0;
          while (f < 3 && rng() < p) f++;
          row[l] = f;
        }
      }
      fails.push(row);
    }
    const react = [];
    const F = [];
    const split = [];
    for (let r = 0; r < N; r++) {
      react.push(1 + Math.floor(rng() * 6));
      let t = INTRO + react[r];
      const cum = [];
      for (let l = 0; l < Lc; l++) {
        t += dur(l, r, fails[r][l]);
        cum.push(t);
        if (l < Lc - 1) t += WATER + 8;
      }
      F.push(t);
      split.push(cum);
    }
    // push slower-wanted racers back with extra hesitation so the order comes out right
    const delay = new Array(N).fill(0);
    let ok = true;
    const Fx = F.slice();
    for (let i = 1; i < N && ok; i++) {
      const a = order[i - 1], b = order[i];
      const gap = i === 1 ? lead[0] : minGap;
      if (Fx[b] < Fx[a] + gap) {
        delay[b] = Fx[a] + gap - Fx[b];
        Fx[b] += delay[b];
      }
      if (delay[b] > budget) ok = false;
    }
    if (!ok) continue;
    const winLead = Fx[order[1]] - Fx[order[0]];
    if (winLead > lead[1]) continue;
    const totalFails = fails.flat().reduce((a, b) => a + b, 0);
    const target = [0.4, 1.0, 1.8][opts.drama ?? 1] * N * Math.min(Lc, 4) * 0.5;
    let score = delay.reduce((a, b) => a + b, 0) * 0.05 + Math.abs(totalFails - target) * 2;
    // a comeback is more fun: the winner is not leading at some point in the middle
    if ((opts.drama ?? 1) > 0 && Lc > 1) {
      let behind = false;
      for (let l = 0; l < Lc - 1; l++) if (split.some((c, r) => r !== order[0] && c[l] < split[order[0]][l])) behind = true;
      if (behind) score -= 4;
    }
    // the gap between the last finisher and the winner should not drag on
    const spread = Fx[order[N - 1]] - Fx[order[0]];
    if (spread > 20 * 12) score += (spread - 240) * 0.05;
    score += rng() * 0.5;
    if (!best || score < best.score) best = { score, fails, react, delay, order };
  }
  if (!best) {
    // no sampled story fits (very short levels): no crashes, delays only
    const fails = Array.from({ length: N }, () => new Array(Lc).fill(0));
    const react = Array.from({ length: N }, () => 2);
    const F = [];
    for (let r = 0; r < N; r++) {
      let t = INTRO + react[r];
      for (let l = 0; l < Lc; l++) t += dur(l, r, 0) + (l < Lc - 1 ? WATER + 8 : 0);
      F.push(t);
    }
    const delay = new Array(N).fill(0);
    for (let i = 1; i < N; i++) {
      const a = order[i - 1], b = order[i];
      const want = F[a] + delay[a] + (i === 1 ? lead[0] : minGap);
      if (F[b] + delay[b] < want) delay[b] = want - F[b];
    }
    best = { score: 0, fails, react, delay, order };
  }
  // spread each racer's extra hesitation over their level starts
  best.hes = best.delay.map((d) => {
    const row = new Array(Lc).fill(0);
    let left = d;
    for (let l = 0; l < Lc && left > 0; l++) {
      const take = l === Lc - 1 ? left : Math.min(left, Math.ceil(left / (Lc - l)) + Math.floor(rng() * 4));
      row[l] += take;
      left -= take;
    }
    return row;
  });
  return best;
}

function completeOrder(given, N, rng) {
  const order = [];
  for (const r of given) if (r >= 0 && r < N && !order.includes(r)) order.push(r);
  const rest = [];
  for (let r = 0; r < N; r++) if (!order.includes(r)) rest.push(r);
  for (let i = rest.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [rest[i], rest[j]] = [rest[j], rest[i]];
  }
  return order.concat(rest);
}

// --- tick-by-tick tracks --------------------------------------------------------------

function buildTracks(levels, plans, story, N) {
  const segs = []; // per racer: list of [kind, data]
  let T = 0;
  const finish = [];
  const events = [{ t: INTRO, type: "go" }];
  for (let r = 0; r < N; r++) {
    const list = [];
    let t = 0;
    const push = (seg) => { seg.t0 = t; list.push(seg); t += seg.len; };
    push({ kind: "stand", level: 0, pos: plans[0][r].slot, yaw: levels[0].yaw, len: INTRO + story.react[r] + story.hes[r][0] });
    for (let l = 0; l < levels.length; l++) {
      const P = plans[l][r];
      if (l > 0) push({ kind: "stand", level: l, pos: P.slot, yaw: levels[l].yaw, len: 8 + story.hes[r][l], arrive: true });
      for (let k = 0; k < story.fails[r][l]; k++) {
        const c = P.crashes[k % P.crashes.length];
        push({ kind: "run", level: l, states: c.states, outcome: c.outcome, len: c.states.length });
        push({ kind: "dead", level: l, pos: c.states[c.states.length - 1], len: DEAD, outcome: c.outcome });
        push({ kind: "stand", level: l, pos: P.slot, yaw: levels[l].yaw, len: 10, respawn: true });
      }
      push({ kind: "run", level: l, states: P.success.states, outcome: "goal", len: P.success.states.length });
      const last = l === levels.length - 1;
      const fin = P.success.states[P.success.states.length - 1];
      const wpos = { x: fin.x, y: surfaceAt(levels[l].grid, fin), z: fin.z };
      if (!last) push({ kind: "water", level: l, pos: wpos, len: WATER });
      else {
        finish.push({ racer: r, t });
        push({ kind: "done", level: l, pos: wpos, len: 0 });
      }
    }
    segs.push(list);
    T = Math.max(T, t);
  }
  finish.sort((a, b) => a.t - b.t);
  finish.forEach((f, i) => { f.place = i + 1; });
  T += OUTRO;

  const tracks = [];
  for (let r = 0; r < N; r++) {
    const pos = new Float32Array(T * 4); // x y z yaw
    const level = new Uint8Array(T);
    const mode = new Uint8Array(T);
    const since = new Uint16Array(T);
    const list = segs[r];
    let yaw = levels[0].yaw;
    for (let si = 0; si < list.length; si++) {
      const seg = list[si];
      const end = si === list.length - 1 ? T : seg.t0 + seg.len;
      for (let t = seg.t0; t < end; t++) {
        const k = t - seg.t0;
        let x, y, z, m;
        if (seg.kind === "run") {
          const s = seg.states[Math.min(k, seg.states.length - 1)];
          x = s.x; y = s.y; z = s.z;
          yaw = yawOf(s.vx, s.vz, yaw);
          m = s.onGround ? (Math.hypot(s.vx, s.vz) > 0.02 ? MODE.WALK : MODE.STAND) : MODE.AIR;
        } else if (seg.kind === "stand") {
          ({ x, y, z } = seg.pos); yaw = seg.yaw; m = MODE.STAND;
        } else if (seg.kind === "dead") {
          ({ x, y, z } = seg.pos); m = MODE.DEAD;
        } else {
          // floating: y is the water surface (the character model sinks itself into it);
          // just after the splash it is a little deeper and comes back up
          const p = seg.pos;
          x = p.x; z = p.z;
          y = p.y - 0.45 * Math.exp(-k / 4) + 0.05 * Math.sin(k * 0.25);
          m = seg.kind === "done" ? MODE.DONE : MODE.WATER;
        }
        pos[t * 4] = x; pos[t * 4 + 1] = y; pos[t * 4 + 2] = z; pos[t * 4 + 3] = yaw;
        level[t] = seg.level;
        mode[t] = m;
        since[t] = Math.min(65535, k);
      }
      if (seg.kind === "run") {
        const jt = seg.t0 + firstAir(seg.states);
        events.push({ t: jt, type: "jump", racer: r, level: seg.level });
        const endT = seg.t0 + seg.len - 1;
        const s = seg.states[seg.states.length - 1];
        const ey = seg.outcome === "goal" ? surfaceAt(levels[seg.level].grid, s) : s.y;
        events.push({ t: endT, type: seg.outcome === "goal" ? "splash" : seg.outcome, racer: r, level: seg.level, x: s.x, y: ey, z: s.z });
      }
      if (seg.kind === "stand" && seg.respawn) events.push({ t: seg.t0, type: "respawn", racer: r, level: seg.level });
      if (seg.kind === "stand" && seg.arrive) events.push({ t: seg.t0, type: "arrive", racer: r, level: seg.level });
    }
    tracks.push({ pos, level, mode, since });
  }
  for (const f of finish) events.push({ t: f.t, type: "finish", racer: f.racer, place: f.place, level: levels.length - 1 });
  events.sort((a, b) => a.t - b.t);
  return { ticks: T, intro: INTRO, tracks, events, finish, levels: levels.length, racers: N };
}

// height of the water surface where a racer landed (the top water block, drawn 14/16 high)
export function surfaceAt(grid, p) {
  const tries = [[0, 0], [0.3, 0.3], [-0.3, 0.3], [0.3, -0.3], [-0.3, -0.3]];
  for (const [dx, dz] of tries) {
    const ix = Math.floor(p.x + dx), iz = Math.floor(p.z + dz);
    let iy = Math.floor(p.y);
    let k = 0;
    while (k < 8 && grid.get(ix, iy, iz) !== GOAL) { iy++; k++; }
    if (grid.get(ix, iy, iz) !== GOAL) continue;
    while (grid.get(ix, iy + 1, iz) === GOAL) iy++;
    return iy + 14 / 16;
  }
  return p.y;
}

function firstAir(states) {
  for (let i = 0; i < states.length; i++) if (!states[i].onGround) return i;
  return 0;
}

// progress through the whole race (levels done + how far down the current one), for
// "who is leading right now"
export function progressAt(race, levelsMeta, r, t) {
  const tr = race.tracks[r];
  t = Math.max(0, Math.min(race.ticks - 1, t));
  const l = tr.level[t];
  const m = tr.mode[t];
  if (m === MODE.DONE) return race.levels * 1000 + 1000 - race.finish.findIndex((f) => f.racer === r);
  const L = levelsMeta[l];
  const y = tr.pos[t * 4 + 1];
  const depth = Math.max(0, Math.min(1, (L.start.y - y) / Math.max(1, L.start.y - L.endY)));
  return l * 1000 + (m === MODE.DEAD ? 0 : depth * 999) + (m === MODE.WATER ? 999 : 0);
}
