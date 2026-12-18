// node render.cjs <outdir> [fps] [clip...]  -> transparent PNG frames per clip, then green MP4 + alpha MOV
const {chromium} = require("playwright");
const fs = require("fs"), path = require("path"), {execFileSync} = require("child_process");
(async () => {
  const out = path.resolve(process.argv[2] || "out"), fps = +(process.argv[3] || 30), only = process.argv.slice(4);
  const b = await chromium.launch(), p = await b.newPage({viewport: {width: 1080, height: 1920}});
  await p.goto("file://" + path.join(__dirname, "overlay.html"));
  const clips = await p.evaluate(() => window.ready);
  for (const [name, dur] of Object.entries(clips)) {
    if (only.length && !only.includes(name)) continue;
    const dir = path.join(out, "frames_" + name); fs.rmSync(dir, {recursive: true, force: true}); fs.mkdirSync(dir, {recursive: true});
    const n = Math.round(dur * fps);
    for (let i = 0; i < n; i++) {
      const url = await p.evaluate(([c, t]) => { window.draw(c, t); return document.getElementById("c").toDataURL("image/png"); }, [name, i / fps]);
      fs.writeFileSync(path.join(dir, `f${String(i).padStart(4, "0")}.png`), Buffer.from(url.split(",")[1], "base64"));
    }
    const src = ["-y", "-loglevel", "error", "-framerate", String(fps), "-i", path.join(dir, "f%04d.png")];
    execFileSync("ffmpeg", [...src, "-f", "lavfi", "-i", `color=c=0x00ff00:s=1080x1920:r=${fps}`, "-filter_complex", "[1][0]overlay=shortest=1,format=yuv420p",
      "-c:v", "libx264", "-crf", "16", "-preset", "medium", "-movflags", "+faststart", path.join(out, `CTA_${name}_greenscreen.mp4`)]);
    execFileSync("ffmpeg", [...src, "-c:v", "prores_ks", "-profile:v", "4444", "-pix_fmt", "yuva444p10le", path.join(out, `CTA_${name}_alpha.mov`)]);
    console.log("done", name, n, "frames");
  }
  await b.close();
})();
