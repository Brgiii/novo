// The camera operator: decides what to show at every moment of the race (line-up, chase
// from above, from the side, from the water looking up, crash replays in slow motion,
// the finish and the winner), then turns that into a smooth camera path, one entry per
// video frame. Everything is computed up front, so the preview and the export match.
import { BLOCKED, FREE } from "./grid.js";
import { MODE, TPS, progressAt } from "./race.js";
import { makeRng } from "./rng.js";

const UP = [0, 1, 0];
const add = (a, b, k = 1) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const len = (a) => Math.hypot(a[0], a[1], a[2]);
const lerp3 = (a, b, k) => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];

// position of racer r at fractional tick t (no smoothing across teleports)
export function racerAt(race, r, t) {
  const tr = race.tracks[r];
  const T = race.ticks;
  const t0 = Math.max(0, Math.min(T - 1, Math.floor(t)));
  const t1 = Math.min(T - 1, t0 + 1);
  const k = Math.max(0, Math.min(1, t - t0));
  const a = [tr.pos[t0 * 4], tr.pos[t0 * 4 + 1], tr.pos[t0 * 4 + 2]];
  const b = [tr.pos[t1 * 4], tr.pos[t1 * 4 + 1], tr.pos[t1 * 4 + 2]];
  const jump = len(sub(b, a)) > 4.5 || tr.level[t0] !== tr.level[t1] || tr.mode[t1] !== tr.mode[t0] && (tr.mode[t1] === MODE.STAND && tr.mode[t0] === MODE.DEAD);
  const p = jump ? a : lerp3(a, b, k);
  let yaw0 = tr.pos[t0 * 4 + 3], yaw1 = tr.pos[t1 * 4 + 3];
  let dy = ((yaw1 - yaw0 + 540) % 360) - 180;
  return {
    x: p[0], y: p[1], z: p[2],
    yaw: jump ? yaw0 : yaw0 + dy * k,
    vy: b[1] - a[1],
    mode: tr.mode[t0],
    since: tr.since[t0] + k,
    level: tr.level[t0],
  };
}

function freeCell(grid, p) {
  return grid.get(Math.floor(p[0]), Math.floor(p[1]), Math.floor(p[2])) === FREE;
}

function sightClear(grid, a, b) {
  const d = sub(b, a);
  const n = Math.ceil(len(d) / 0.25);
  for (let i = 1; i < n; i++) {
    const p = add(a, d, i / n);
    if (grid.get(Math.floor(p[0]), Math.floor(p[1]), Math.floor(p[2])) === BLOCKED) return false;
  }
  return true;
}

// pull a camera spot towards the target until it is in open air with a clear view
function fixCam(grid, cam, target, minDist = 1.1) {
  if (freeCell(grid, cam) && sightClear(grid, cam, target)) return cam;
  const d = sub(cam, target);
  const L = len(d);
  for (let k = 0.9; k * L > minDist; k -= 0.1) {
    const c = add(target, d, k);
    if (freeCell(grid, c) && sightClear(grid, c, target)) return c;
  }
  // any open spot around the target with a clear view, closest to the wanted one
  let best = null;
  for (const r of [1.3, 2, 2.8]) {
    for (let a = 0; a < 8; a++) {
      for (const h of [0.4, 1.2, 2.2]) {
        const c = [target[0] + Math.cos((a * Math.PI) / 4) * r, target[1] + h, target[2] + Math.sin((a * Math.PI) / 4) * r];
        if (!freeCell(grid, c) || !sightClear(grid, c, target)) continue;
        const d = len(sub(c, cam));
        if (!best || d < best.d) best = { c, d };
      }
    }
  }
  if (best) return best.c;
  for (let h = 3; h >= 1; h -= 0.5) {
    const c = add(target, UP, h);
    if (freeCell(grid, c)) return c;
  }
  for (let h = 3.5; h <= 8; h += 0.5) {
    const c = add(target, UP, h);
    if (freeCell(grid, c)) return c;
  }
  return cam;
}

// a racer standing on a ledge: over the shoulder into the drop, or from over the drop
// back at the face when there is a wall behind. Picked once per shot so it does not jump.
function ledgeCam(grid, p, shot, levelYaw) {
  const pos = [p.x, p.y + 0.9, p.z];
  const yawR = ((levelYaw ?? p.yaw) * Math.PI) / 180;
  const f = [-Math.sin(yawR), 0, Math.cos(yawR)];
  const side = [Math.cos(yawR), 0, Math.sin(yawR)];
  const cands = [
    [add(add(pos, f, -2.4), UP, 1.3), add(add(pos, f, 2.2), UP, -1.6)],
    [add(add(add(pos, f, 2.7), side, 0.6), UP, 0.7), add(pos, UP, -0.15)],
    [add(add(add(pos, f, 2.7), side, -0.6), UP, 0.7), add(pos, UP, -0.15)],
    [add(add(pos, side, 2.4), UP, 0.8), add(add(pos, f, 0.8), UP, -0.4)],
    [add(add(pos, side, -2.4), UP, 0.8), add(add(pos, f, 0.8), UP, -0.4)],
  ];
  const ok = (c) => freeCell(grid, c[0]) && sightClear(grid, c[0], pos) && sightClear(grid, c[0], add(pos, UP, 0.8));
  if (shot.pick == null || !ok(cands[shot.pick])) {
    shot.pick = cands.findIndex(ok);
    if (shot.pick < 0) shot.pick = 1;
  }
  const [cam, look] = cands[shot.pick];
  return { cam: fixCam(grid, cam, pos), look };
}

// free distance from p along horizontal direction d (stop at 8)
function freeRun(grid, p, d) {
  let s = 0;
  while (s < 8) {
    const q = add(p, d, s + 0.4);
    if (!freeCell(grid, q)) break;
    s += 0.4;
  }
  return s;
}

const DIR8 = Array.from({ length: 8 }, (_, k) => [Math.cos((k * Math.PI) / 4), 0, Math.sin((k * Math.PI) / 4)]);

// a racer floating in the water: from the side, a little above the surface
function floatCam(grid, p, shot) {
  const target = [p.x, p.y + 0.45, p.z];
  if (!shot.floatDir) shot.floatDir = sideDirs(grid, add(target, UP, 0.6), null)[0].d;
  const cam = fixCam(grid, add(add(target, shot.floatDir, 2.4), UP, 1.1), target);
  return { cam, look: target, follow: target };
}

function sideDirs(grid, p, prefer) {
  const all = DIR8.map((d) => {
    const f = freeRun(grid, p, d);
    return { d, f, score: Math.min(f, 4.5) + (prefer ? (d[0] * prefer[0] + d[2] * prefer[2]) * 0.6 : 0) };
  });
  return all.sort((a, b) => b.score - a.score);
}

function bestSideDir(grid, p, prefer) {
  return sideDirs(grid, p, prefer)[0];
}

/**
 * levels: [{ grid, start, end, yaw }], opts: { fps, slowmo, seed, focus: "leader" }
 * Returns { frames: [{ t, cam, look, fov, shot, focus, level }], duration }
 */
export function direct(race, levels, opts = {}) {
  const fps = opts.fps ?? 30;
  const rng = makeRng(opts.seed ?? 3);
  const N = race.racers;
  const meta = levels.map((L) => ({ start: L.start, endY: L.end.y }));
  const winner = race.finish[0];
  const lastFinish = race.finish[race.finish.length - 1].t;
  const endT = Math.min(race.ticks - 1, lastFinish + 45);

  // 1. who to follow over time (the leader, with some stickiness)
  const leaderAt = (t) => {
    let best = -1, bp = -1;
    for (let r = 0; r < N; r++) {
      if (race.tracks[r].mode[t] === MODE.DONE) continue;
      const p = progressAt(race, meta, r, t);
      if (p > bp) { bp = p; best = r; }
    }
    return best;
  };

  // 2. the shot list, in sim ticks
  const shots = [];
  const crashes = race.events.filter((e) => e.type === "crash" || e.type === "hazard");
  const push = (s) => {
    const last = shots[shots.length - 1];
    if (last && last.t1 > s.t0) last.t1 = s.t0;
    if (last && last.t1 <= last.t0) shots.pop();
    shots.push(s);
  };
  push({ type: "lineup", t0: 0, t1: race.intro + 6, level: 0 });
  let t = race.intro + 6;
  let focus = leaderAt(t);
  let challenger = -1, challengeSince = 0;
  let chaseKind = "top";
  let lastCut = t;
  let lastLevel = race.tracks[focus].level[t];
  let lastPos = racerAt(race, focus, t);
  push({ type: "arrive", t0: t, t1: Infinity, focus, level: lastLevel });
  const finishShotStart = winner.t - 9;
  let usedCrash = new Set();
  const crashSeen = new Map();
  for (; t < finishShotStart; t++) {
    const tr = race.tracks[focus];
    // a crash of someone near the front gets a slow-motion replay
    const c = crashes.find((e) => !usedCrash.has(e) && e.t - 8 <= t && e.t > t && e.t + 14 < finishShotStart && (e.racer === focus || rankAt(race, meta, e.racer, t) <= 2));
    if (c) {
      usedCrash.add(c);
      // the same crash spot again is filmed from another side
      const key = `${c.racer}:${c.level}:${Math.round(c.x)}:${Math.round(c.y)}:${Math.round(c.z)}`;
      const variant = crashSeen.get(key) ?? 0;
      crashSeen.set(key, variant + 1);
      push({ type: "crash", t0: c.t - 8, t1: c.t + 16, focus: c.racer, at: [c.x, c.y, c.z], level: c.level, slow: [c.t - 6, c.t + 7], variant });
      t = c.t + 16;
      focus = leaderAt(t);
      lastCut = t;
      lastLevel = race.tracks[focus].level[t];
      lastPos = racerAt(race, focus, t);
      chaseKind = chaseKind === "top" ? "side" : "top";
      push({ type: "chase", kind: chaseKind, t0: t, t1: Infinity, focus });
      continue;
    }
    // the last seconds belong to the winner
    if (focus !== winner.racer && t >= winner.t - 45 && t - lastCut > 8) {
      focus = winner.racer;
      lastCut = t;
      lastLevel = race.tracks[focus].level[t];
      lastPos = racerAt(race, focus, t);
      push({ type: "chase", kind: "top", t0: t, t1: Infinity, focus });
      continue;
    }
    const L = t >= winner.t - 45 ? winner.racer : race.leaderCache?.[t] ?? leaderAt(t);
    if (L !== focus && L >= 0) {
      if (challenger !== L) { challenger = L; challengeSince = t; }
      if (t - challengeSince > 24 && t - lastCut > 30) {
        focus = L;
        challenger = -1;
        lastCut = t;
        lastLevel = race.tracks[focus].level[t];
        lastPos = racerAt(race, focus, t);
        push({ type: "chase", kind: chaseKind, t0: t, t1: Infinity, focus });
        continue;
      }
    } else challenger = -1;
    const p = racerAt(race, focus, t);
    const lvl = tr.level[t];
    const teleported = lvl !== lastLevel || Math.hypot(p.x - lastPos.x, p.y - lastPos.y, p.z - lastPos.z) > 4.5;
    lastPos = p;
    if (teleported) {
      lastLevel = lvl;
      lastCut = t;
      push({ type: "arrive", t0: t, t1: Infinity, focus, level: lvl });
      continue;
    }
    const cur = shots[shots.length - 1];
    if (cur.type === "arrive" && p.mode === MODE.AIR && !nearLedge(levels[lvl], p)) {
      chaseKind = rng() < 0.6 ? "top" : "side";
      lastCut = t;
      push({ type: "chase", kind: chaseKind, t0: t, t1: Infinity, focus });
      continue;
    }
    // about to land in the water of a level: sometimes watch it from below
    if (cur.type === "chase" && p.mode === MODE.AIR && t - lastCut > 20) {
      const land = nextEvent(race, focus, t, "splash");
      if (land && land.t - t === 9 && rng() < 0.45) {
        lastCut = t;
        push({ type: "below", t0: t, t1: land.t + 8, focus, level: lvl });
        t = land.t + 7;
        continue;
      }
      if (t - lastCut > 75 && rng() < 0.04) {
        chaseKind = chaseKind === "top" ? "side" : "top";
        lastCut = t;
        push({ type: "chase", kind: chaseKind, t0: t, t1: Infinity, focus });
      }
    }
  }
  // the finish: from below, in slow motion, then the winner, then the others coming in
  const lastLevelIdx = levels.length - 1;
  push({ type: "below", t0: finishShotStart, t1: winner.t + 10, focus: winner.racer, level: lastLevelIdx, slow: [winner.t - 7, winner.t + 6], final: true });
  push({ type: "winner", t0: winner.t + 10, t1: winner.t + 52, focus: winner.racer, level: lastLevelIdx });
  let tt = winner.t + 52;
  for (const f of race.finish.slice(1)) {
    if (f.t + 10 <= tt) continue;
    const start = Math.max(tt, f.t - 10);
    if (start > tt + 4) push({ type: "chase", kind: "top", t0: tt, t1: start, focus: f.racer });
    push({ type: "below", t0: start, t1: f.t + 12, focus: f.racer, level: lastLevelIdx });
    tt = f.t + 12;
  }
  push({ type: "podium", t0: tt, t1: endT + 1, focus: winner.racer, level: lastLevelIdx });
  shots[shots.length - 1].t1 = endT + 1;

  // 3. slow motion: sim ticks per video frame
  const slowParts = [];
  if (opts.slowmo !== false) for (const s of shots) if (s.slow) slowParts.push(s.slow);
  const rate = (tick) => {
    let k = 1;
    for (const [a, b] of slowParts) {
      const ramp = 4;
      if (tick >= a - ramp && tick <= b + ramp) {
        const inside = Math.min(1, (tick - (a - ramp)) / ramp, ((b + ramp) - tick) / ramp);
        k = Math.min(k, 1 - 0.62 * Math.max(0, Math.min(1, inside)));
      }
    }
    return k;
  };
  const frames = [];
  let simT = 0;
  const base = TPS / fps;
  let si = 0;
  let camS = null, lookS = null, offS = null, lookOffS = null;
  while (simT <= endT) {
    while (si < shots.length - 1 && simT >= shots[si].t1) si++;
    const shot = shots[si];
    const want = shotCamera(race, levels, shot, simT);
    const cut = frames.length === 0 || frames[frames.length - 1].shotIndex !== si;
    if (cut || !camS) {
      camS = want.cam; lookS = want.look;
      offS = want.follow ? sub(want.cam, want.follow) : null;
      lookOffS = want.follow ? sub(want.look, want.follow) : null;
    } else {
      const dt = 1 / fps;
      const kPos = 1 - Math.exp(-dt * (want.stiff ?? 5));
      const kLook = 1 - Math.exp(-dt * (want.lookStiff ?? 9));
      if (want.follow) {
        // follow shots move with the racer at once; only the offset is smoothed
        // and the look point is kept relative to the racer, so they stay in the picture
        const off = sub(want.cam, want.follow);
        const loff = sub(want.look, want.follow);
        offS = offS ? lerp3(offS, off, kPos) : off;
        lookOffS = lookOffS ? lerp3(lookOffS, loff, kLook) : loff;
        camS = add(want.follow, offS);
        lookS = add(want.follow, lookOffS);
        const g = levels[shot.level ?? racerAt(race, shot.focus, simT).level]?.grid;
        if (g) camS = fixCam(g, camS, want.follow, 1.4);
      } else {
        camS = lerp3(camS, want.cam, kPos);
        lookS = lerp3(lookS, want.look, kLook);
      }
    }
    frames.push({ t: simT, cam: camS, look: lookS, fov: want.fov ?? 72, shot: shot.type, shotIndex: si, focus: shot.focus ?? -1 });
    simT += base * rate(simT);
  }
  return { frames, duration: frames.length / fps, shots };
}

// just jumped: still close below (or above) the jump spot
function nearLedge(L, p) {
  return p.mode === MODE.AIR && p.y > L.start.y - 2.5;
}

function rankAt(race, meta, r, t) {
  const p = progressAt(race, meta, r, t);
  let rank = 1;
  for (let o = 0; o < race.racers; o++) if (o !== r && progressAt(race, meta, o, t) > p) rank++;
  return rank;
}

function nextEvent(race, r, t, type) {
  return race.events.find((e) => e.racer === r && e.type === type && e.t >= t);
}

// where the camera wants to be for a shot at sim time t
function shotCamera(race, levels, shot, t) {
  if (shot.type === "lineup") {
    const L = levels[0];
    let c = [0, 0, 0];
    let minX = Infinity, maxX = -Infinity;
    const yawR = (L.yaw * Math.PI) / 180;
    const f = [-Math.sin(yawR), 0, Math.cos(yawR)];
    const side = [Math.cos(yawR), 0, Math.sin(yawR)];
    for (let r = 0; r < race.racers; r++) {
      const p = racerAt(race, r, t);
      c = add(c, [p.x, p.y, p.z], 1 / race.racers);
      const s = p.x * side[0] + p.z * side[2];
      minX = Math.min(minX, s); maxX = Math.max(maxX, s);
    }
    const spread = maxX - minX + 1.2;
    const dist = Math.max(3.4, spread / 2 / 0.4 + 0.8);
    const k = Math.min(1, t / (race.intro + 6));
    const ang = (-0.42 + 0.84 * k);
    const dir = [f[0] * Math.cos(ang) - f[2] * Math.sin(ang), 0, f[0] * Math.sin(ang) + f[2] * Math.cos(ang)];
    const target = add(c, UP, 1.0);
    const cam = fixCam(L.grid, add(add(target, dir, dist), UP, 0.5 - 0.3 * k), target);
    return { cam, look: add(target, UP, -0.15), fov: 70, stiff: 3 };
  }
  const p = racerAt(race, shot.focus, t);
  const L = levels[p.level];
  const pos = [p.x, p.y + 0.9, p.z];
  if (shot.type === "chase") {
    // others falling close by are kept in the picture
    let lowest = pos[1];
    for (let r = 0; r < race.racers; r++) {
      if (r === shot.focus) continue;
      const q = racerAt(race, r, t);
      if (q.level === p.level && q.mode === MODE.AIR && Math.abs(q.y - p.y) < 6 && Math.hypot(q.x - p.x, q.z - p.z) < 6) lowest = Math.min(lowest, q.y);
    }
    if (p.mode === MODE.WATER || p.mode === MODE.DONE) return { ...floatCam(L.grid, p, shot), stiff: 3, lookStiff: 8, fov: 72 };
    if (p.mode === MODE.STAND || p.mode === MODE.WALK || nearLedge(L, p)) {
      const lc = ledgeCam(L.grid, p, shot, L.yaw);
      return { cam: lc.cam, look: lc.look, follow: pos, stiff: 4, lookStiff: 10, fov: 74 };
    }
    if (shot.kind === "top" || p.mode !== MODE.AIR) {
      const yawR = (p.yaw * Math.PI) / 180;
      const back = [Math.sin(yawR) * 0.7, 0, -Math.cos(yawR) * 0.7];
      const h = 4.2 + (pos[1] - lowest) * 0.6;
      const cam = fixCam(L.grid, add(add(pos, UP, h), back), pos, 2.4);
      return { cam, look: add(pos, UP, -3.5 - (pos[1] - lowest) * 0.5), follow: pos, stiff: 4, lookStiff: 12, fov: 76 };
    }
    const side = bestSideDir(L.grid, pos, null);
    const dist = Math.min(3.6, Math.max(1.4, side.f - 0.5));
    const cam = fixCam(L.grid, add(add(pos, side.d, dist), UP, 1.4), pos);
    return { cam, look: add(pos, UP, -1.4), follow: pos, stiff: 3, lookStiff: 12, fov: 74 };
  }
  if (shot.type === "arrive") {
    if (p.mode === MODE.WATER || p.mode === MODE.DONE) return { ...floatCam(L.grid, p, shot), stiff: 3, fov: 72 };
    if (p.mode === MODE.AIR && !nearLedge(L, p)) return shotCamera(race, levels, { ...shot, type: "chase", kind: "top" }, t);
    const lc = ledgeCam(L.grid, p, shot, L.yaw);
    return { cam: lc.cam, look: lc.look, follow: pos, stiff: 4, fov: 74 };
  }
  if (shot.type === "crash") {
    const at = [shot.at[0], shot.at[1] + 0.6, shot.at[2]];
    const dirs = sideDirs(L.grid, at, null);
    const s = dirs[(shot.variant ?? 0) % Math.min(3, dirs.length)];
    const cam = fixCam(L.grid, add(add(at, s.d, Math.min(3.2, Math.max(1.5, s.f - 0.5))), UP, 2.4), at);
    const look = p.mode === MODE.DEAD ? at : lerp3(pos, at, 0.3);
    return { cam, look, stiff: 2, lookStiff: 10, fov: 72 };
  }
  if (shot.type === "below") {
    const Lv = levels[shot.level];
    const e = [Lv.end.x, Lv.end.y + 1.4, Lv.end.z];
    const s = bestSideDir(Lv.grid, e, null);
    const cam = fixCam(Lv.grid, add(e, s.d, Math.min(2.2, Math.max(0.8, s.f - 0.6))), add(e, UP, 6));
    const q = racerAt(race, shot.focus, t);
    const target = q.level === shot.level ? [q.x, q.y + 0.9, q.z] : add(e, UP, 10);
    return { cam, look: target, stiff: 2, lookStiff: 7, fov: 80 };
  }
  // winner: close to the winner floating in the water (y is the water surface);
  // podium: everyone who has finished
  const Lv = levels[shot.level ?? p.level];
  const k = t * 0.012;
  const dir = [Math.cos(k), 0, Math.sin(k)];
  if (shot.type === "podium") {
    const pts = [];
    for (let r = 0; r < race.racers; r++) {
      const q = racerAt(race, r, t);
      if (q.mode === MODE.DONE) pts.push([q.x, q.y, q.z]);
    }
    if (!pts.length) pts.push([p.x, p.y, p.z]);
    let c = [0, 0, 0];
    for (const q of pts) c = add(c, q, 1 / pts.length);
    let spread = 0;
    for (const q of pts) spread = Math.max(spread, Math.hypot(q[0] - c[0], q[2] - c[2]));
    const target = add(c, UP, 0.45);
    const cam = fixCam(Lv.grid, add(add(target, dir, Math.max(2.8, spread * 1.6 + 1.6)), UP, 1.3 + spread * 0.3), target);
    return { cam, look: target, stiff: 2.5, fov: 70 };
  }
  const target = [p.x, p.y + 0.45, p.z];
  const cam = fixCam(Lv.grid, add(add(target, dir, 2.5), UP, 0.75), target);
  return { cam, look: target, stiff: 2.5, fov: 70 };
}
