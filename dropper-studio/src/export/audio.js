// Sound effects for the race, synthesized (no samples): countdown beeps, a whoosh on each
// jump, splashes, crash thuds and a short fanfare for the winner. Times follow the camera
// path, so slow motion is respected.

// video time (s) of a sim tick
function timeOf(frames, fps, tick) {
  let lo = 0, hi = frames.length - 1;
  while (lo < hi) {
    const m = (lo + hi) >> 1;
    if (frames[m].t < tick) lo = m + 1;
    else hi = m;
  }
  return lo / fps;
}

function noiseBuffer(ctx, seconds) {
  const b = ctx.createBuffer(1, Math.ceil(ctx.sampleRate * seconds), ctx.sampleRate);
  const d = b.getChannelData(0);
  let s = 12345;
  for (let i = 0; i < d.length; i++) { s = (s * 1103515245 + 12345) >>> 0; d[i] = (s / 4294967296) * 2 - 1; }
  return b;
}

/** returns an AudioBuffer (stereo, 48 kHz) as long as the video */
export async function renderSfx(race, camera, fps, opts = {}) {
  const duration = camera.frames.length / fps + 0.5;
  const sr = 48000;
  const ctx = new OfflineAudioContext(2, Math.ceil(sr * duration), sr);
  const master = ctx.createDynamicsCompressor();
  master.threshold.value = -14;
  master.ratio.value = 4;
  const vol = ctx.createGain();
  vol.gain.value = opts.volume ?? 0.8;
  master.connect(vol).connect(ctx.destination);
  const noise = noiseBuffer(ctx, 1.5);

  const beep = (at, freq, len, gain = 0.35, type = "square") => {
    const o = ctx.createOscillator();
    o.type = type;
    o.frequency.value = freq;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, at);
    g.gain.linearRampToValueAtTime(gain, at + 0.01);
    g.gain.exponentialRampToValueAtTime(0.001, at + len);
    o.connect(g).connect(master);
    o.start(at);
    o.stop(at + len + 0.05);
  };
  const burst = (at, len, f0, f1, gain, q = 0.8, type = "bandpass") => {
    const src = ctx.createBufferSource();
    src.buffer = noise;
    const f = ctx.createBiquadFilter();
    f.type = type;
    f.Q.value = q;
    f.frequency.setValueAtTime(f0, at);
    f.frequency.exponentialRampToValueAtTime(f1, at + len);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, at);
    g.gain.linearRampToValueAtTime(gain, at + 0.015);
    g.gain.exponentialRampToValueAtTime(0.001, at + len);
    src.connect(f).connect(g).connect(master);
    src.start(at, Math.random() * 0.3);
    src.stop(at + len + 0.05);
  };
  const thud = (at) => {
    const o = ctx.createOscillator();
    o.type = "sine";
    o.frequency.setValueAtTime(140, at);
    o.frequency.exponentialRampToValueAtTime(45, at + 0.22);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.9, at);
    g.gain.exponentialRampToValueAtTime(0.001, at + 0.3);
    o.connect(g).connect(master);
    o.start(at);
    o.stop(at + 0.35);
    burst(at, 0.12, 2500, 600, 0.5, 0.6);
  };

  const T = (tick) => timeOf(camera.frames, fps, tick);
  if (opts.countdown !== false) {
    for (let k = 3; k >= 1; k--) beep(T(race.intro - k * 20), 660, 0.16, 0.25);
    beep(T(race.intro), 990, 0.45, 0.3);
  }
  for (const e of race.events) {
    const at = T(e.t);
    if (at > duration - 0.2) continue;
    if (e.type === "jump") burst(at, 0.35, 400, 1600, 0.12, 1.2);
    else if (e.type === "splash") { burst(at, 0.55, 1800, 300, 0.5, 0.5, "lowpass"); beep(at + 0.02, 220, 0.12, 0.08, "sine"); }
    else if (e.type === "crash") thud(at);
    else if (e.type === "hazard") { burst(at, 0.6, 900, 200, 0.6, 0.4, "lowpass"); thud(at); }
    else if (e.type === "finish" && e.place === 1) {
      [523, 659, 784, 1047].forEach((f, i) => beep(at + 0.3 + i * 0.12, f, i === 3 ? 0.5 : 0.14, 0.22, "square"));
    }
  }
  return ctx.startRendering();
}

// 16-bit WAV, for when the browser cannot put the sound into the MP4 itself
export function wavFromBuffer(buf) {
  const ch = buf.numberOfChannels, n = buf.length, sr = buf.sampleRate;
  const out = new DataView(new ArrayBuffer(44 + n * ch * 2));
  const str = (o, s) => { for (let i = 0; i < s.length; i++) out.setUint8(o + i, s.charCodeAt(i)); };
  str(0, "RIFF"); out.setUint32(4, 36 + n * ch * 2, true); str(8, "WAVE"); str(12, "fmt ");
  out.setUint32(16, 16, true); out.setUint16(20, 1, true); out.setUint16(22, ch, true);
  out.setUint32(24, sr, true); out.setUint32(28, sr * ch * 2, true); out.setUint16(32, ch * 2, true); out.setUint16(34, 16, true);
  str(36, "data"); out.setUint32(40, n * ch * 2, true);
  const chans = Array.from({ length: ch }, (_, c) => buf.getChannelData(c));
  let o = 44;
  for (let i = 0; i < n; i++) for (let c = 0; c < ch; c++) { const v = Math.max(-1, Math.min(1, chans[c][i])); out.setInt16(o, v * 32767, true); o += 2; }
  return new Blob([out.buffer], { type: "audio/wav" });
}
