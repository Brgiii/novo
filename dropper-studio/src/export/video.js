// MP4 export: every frame of the camera path is drawn at full size, encoded with the
// browser's own video encoder (H.264 where available) and packed into an MP4 with the
// sound effects. Frames are drawn one by one, so the video is perfectly smooth no matter
// how fast the computer is.
import { Muxer, ArrayBufferTarget } from "mp4-muxer";

const VIDEO_CODECS = [
  { mux: "avc", codecs: ["avc1.640034", "avc1.640033", "avc1.64002A", "avc1.640028", "avc1.4D4033", "avc1.42E033"] },
  { mux: "vp9", codecs: ["vp09.00.41.08", "vp09.00.40.08"] },
  { mux: "av1", codecs: ["av01.0.09M.08", "av01.0.08M.08"] },
];

export async function pickVideoCodec(width, height, fps) {
  if (typeof VideoEncoder === "undefined") return null;
  const bitrate = Math.round(width * height * fps * 0.18);
  for (const group of VIDEO_CODECS) {
    for (const codec of group.codecs) {
      const cfg = { codec, width, height, bitrate, framerate: fps, latencyMode: "quality" };
      if (group.mux === "avc") cfg.avc = { format: "avc" };
      try {
        const r = await VideoEncoder.isConfigSupported(cfg);
        if (r.supported) return { mux: group.mux, config: r.config ?? cfg };
      } catch { /* try the next */ }
    }
  }
  return null;
}

async function pickAudioCodec() {
  if (typeof AudioEncoder === "undefined") return null;
  for (const [mux, codec] of [["aac", "mp4a.40.2"], ["opus", "opus"]]) {
    const cfg = { codec, sampleRate: 48000, numberOfChannels: 2, bitrate: 160000 };
    try {
      const r = await AudioEncoder.isConfigSupported(cfg);
      if (r.supported) return { mux, config: cfg };
    } catch { /* next */ }
  }
  return null;
}

/**
 * drawFrame(i, ctx2d, w, h): draws frame i of the video onto the 2D canvas.
 * audio: AudioBuffer or null. Returns { blob, codec, audioCodec, audioSkipped }.
 */
export async function encodeVideo({ frames, width, height, fps, drawFrame, audio, onProgress = () => {}, signal }) {
  const v = await pickVideoCodec(width, height, fps);
  if (!v) throw new Error("Ovaj preglednik ne zna praviti video. Otvori program u Chromeu ili Edgeu (na računaru).");
  let a = audio ? await pickAudioCodec() : null;
  // CapCut and phones read AAC everywhere; Opus inside MP4 is not always welcome
  const audioSkipped = !!audio && (!a || a.mux !== "aac");
  if (audioSkipped) a = null;
  const target = new ArrayBufferTarget();
  const muxer = new Muxer({
    target,
    video: { codec: v.mux, width, height, frameRate: fps },
    audio: a ? { codec: a.mux, sampleRate: 48000, numberOfChannels: 2 } : undefined,
    fastStart: "in-memory",
    firstTimestampBehavior: "offset",
  });
  let failed = null;
  const enc = new VideoEncoder({
    output: (chunk, meta) => muxer.addVideoChunk(chunk, meta),
    error: (e) => { failed = e; },
  });
  enc.configure(v.config);
  const canvas = new OffscreenCanvas(width, height);
  const g = canvas.getContext("2d", { alpha: false });
  const n = frames;
  for (let i = 0; i < n; i++) {
    if (signal?.aborted) { enc.close(); throw new Error("Prekinuto."); }
    if (failed) throw failed;
    drawFrame(i, g, width, height);
    const frame = new VideoFrame(canvas, { timestamp: Math.round((i * 1e6) / fps), duration: Math.round(1e6 / fps) });
    enc.encode(frame, { keyFrame: i % (fps * 2) === 0 });
    frame.close();
    while (enc.encodeQueueSize > 6) await new Promise((r) => setTimeout(r, 1));
    if (i % 4 === 0) { onProgress(i / n, "video"); await new Promise((r) => setTimeout(r, 0)); }
  }
  await enc.flush();
  enc.close();
  if (a && audio) {
    onProgress(1, "zvuk");
    const aenc = new AudioEncoder({ output: (chunk, meta) => muxer.addAudioChunk(chunk, meta), error: (e) => { failed = e; } });
    aenc.configure(a.config);
    const total = Math.min(audio.length, Math.ceil((n / fps) * 48000));
    const block = 4800;
    const L = audio.getChannelData(0), R = audio.getChannelData(1);
    for (let p = 0; p < total; p += block) {
      const m = Math.min(block, total - p);
      const data = new Float32Array(m * 2);
      data.set(L.subarray(p, p + m), 0);
      data.set(R.subarray(p, p + m), m);
      const ad = new AudioData({ format: "f32-planar", sampleRate: 48000, numberOfFrames: m, numberOfChannels: 2, timestamp: Math.round((p / 48000) * 1e6), data });
      aenc.encode(ad);
      ad.close();
    }
    await aenc.flush();
    aenc.close();
  }
  if (failed) throw failed;
  muxer.finalize();
  return { blob: new Blob([target.buffer], { type: "video/mp4" }), codec: v.config.codec, audioCodec: a?.config.codec ?? null, audioSkipped };
}
