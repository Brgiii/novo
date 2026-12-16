// node build.mjs : bundles the program into one self-contained file, dist/index.html.
import { build } from "esbuild";
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";

const res = await build({
  entryPoints: ["src/ui/main.js"],
  bundle: true,
  format: "iife",
  minify: true,
  target: ["chrome110", "safari16", "firefox115"],
  write: false,
  legalComments: "eof",
});
const js = res.outputFiles[0].text.replace(/<\/script/gi, "<\\/script");
const css = readFileSync("src/ui/style.css", "utf8");
let html = readFileSync("src/ui/index.html", "utf8");
html = html.replace("<!--CSS-->", () => `<style>\n${css}</style>`);
html = html.replace("<!--APP-->", () => `<script>\n${js}</script>`);
mkdirSync("dist", { recursive: true });
writeFileSync("dist/index.html", html);
console.log(`dist/index.html ${(html.length / 1024).toFixed(0)} KiB`);
