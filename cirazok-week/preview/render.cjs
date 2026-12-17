// node preview/render.cjs <outdir> <spec.json>
// spec: { width, height, fps, seconds, cam:{pos,look,fov}, chars:[{key, anim, at, hat, offset}], sheet }
const fs = require("node:fs");
const path = require("node:path");
const { execFileSync } = require("node:child_process");
const { chromium } = require("playwright");

const [outdir, specFile] = process.argv.slice(2);
const spec = JSON.parse(fs.readFileSync(specFile, "utf8"));
const RP = path.join(__dirname, "../build/CirazokWeek_RP");
const anims = JSON.parse(fs.readFileSync(path.join(RP, "animations/cirazok.animation.json"), "utf8")).animations;

(async () => {
  fs.mkdirSync(outdir, { recursive: true });
  const browser = await chromium.launch({ args: ["--use-gl=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"] });
  const page = await browser.newPage();
  page.on("pageerror", (e) => console.error("pageerror", e.message));
  await page.setContent("<html><body style='margin:0'></body></html>");
  await page.addScriptTag({ path: path.join(__dirname, "dist/page.js") });
  const geoOf = (c) => {
    if (!c.geoFile) return JSON.parse(fs.readFileSync(path.join(RP, `models/entity/cirazok/${c.key}.geo.json`), "utf8"))["minecraft:geometry"][0];
    const all = JSON.parse(fs.readFileSync(c.geoFile, "utf8"))["minecraft:geometry"];
    return all.find((g) => g.description.identifier === c.geoId);
  };
  const chars = spec.chars.map((c) => ({
    ...c,
    geo: geoOf(c),
    texture: "data:image/png;base64," + fs.readFileSync(c.texFile ?? path.join(RP, `textures/entity/cirazok/${c.key}.png`)).toString("base64"),
    anim: c.animFile ? JSON.parse(fs.readFileSync(c.animFile, "utf8")).animations[c.anim] : anims[`animation.cirazok.${c.anim}`],
  }));
  await page.evaluate((s) => window.setup(s), { chars, width: spec.width, height: spec.height, cam: spec.cam, sky: spec.sky });
  const n = Math.round(spec.seconds * spec.fps);
  for (let i = 0; i < n; i++) {
    const url = await page.evaluate((t) => window.frame(t), i / spec.fps + (spec.start ?? 0));
    fs.writeFileSync(path.join(outdir, `f${String(i).padStart(4, "0")}.jpg`), Buffer.from(url.split(",")[1], "base64"));
  }
  await browser.close();
  if (spec.video) {
    execFileSync("ffmpeg", ["-y", "-loglevel", "error", "-framerate", String(spec.fps), "-i", path.join(outdir, "f%04d.jpg"),
      "-c:v", "libx264", "-pix_fmt", "yuv420p", "-crf", "20", spec.video]);
  }
  console.log("frames", n);
})();
