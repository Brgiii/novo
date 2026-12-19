// node milestone.cjs <outdir> [fps] -> 1920x1080 transparent PNG frames, green MP4, alpha MOV
const {chromium} = require("playwright");
const fs = require("fs"), path = require("path"), {execFileSync} = require("child_process");
(async () => {
  const out = path.resolve(process.argv[2] || "dist"), fps = +(process.argv[3] || 30), only = process.argv[4];
  const b = await chromium.launch(), p = await b.newPage({viewport: {width: 1920, height: 1080}});
  await p.goto("file://" + path.join(__dirname, "milestone.html"));
  const dur = await p.evaluate(() => window.ready);
  if (only) { // preview frames: node milestone.cjs dir 30 "0.5,2.6"
    for (const t of only.split(",")) { const u = await p.evaluate(t => { draw(+t); return document.getElementById("c").toDataURL(); }, t);
      fs.writeFileSync(path.join(out, `prev_${t}.png`), Buffer.from(u.split(",")[1], "base64")); }
    return b.close();
  }
  const dir = path.join(out, "frames_100k"); fs.rmSync(dir, {recursive: true, force: true}); fs.mkdirSync(dir, {recursive: true});
  const n = Math.round(dur * fps);
  for (let i = 0; i < n; i++) {
    const u = await p.evaluate(t => { draw(t); return document.getElementById("c").toDataURL("image/png"); }, i / fps);
    fs.writeFileSync(path.join(dir, `f${String(i).padStart(4, "0")}.png`), Buffer.from(u.split(",")[1], "base64"));
  }
  const src = ["-y", "-loglevel", "error", "-framerate", String(fps), "-i", path.join(dir, "f%04d.png")];
  execFileSync("ffmpeg", [...src, "-f", "lavfi", "-i", `color=c=0x00ff00:s=1920x1080:r=${fps}`, "-filter_complex", "[1][0]overlay=shortest=1,format=yuv420p",
    "-c:v", "libx264", "-crf", "16", "-preset", "medium", "-movflags", "+faststart", path.join(out, "100K_subscribe_1920x1080_greenscreen.mp4")]);
  execFileSync("ffmpeg", [...src, "-c:v", "prores_ks", "-profile:v", "4444", "-pix_fmt", "yuva444p10le", path.join(out, "100K_subscribe_1920x1080_alpha.mov")]);
  fs.rmSync(dir, {recursive: true, force: true});
  console.log("done", n, "frames"); await b.close();
})();
