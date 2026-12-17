// node preview/build.cjs : bundles page.js (uses esbuild and three from ../dropper-studio)
const path = require("node:path");
const mods = path.join(__dirname, "../../dropper-studio/node_modules");
const { build } = require(path.join(mods, "esbuild"));
build({ entryPoints: [path.join(__dirname, "page.js")], bundle: true, format: "iife", outfile: path.join(__dirname, "dist/page.js"), nodePaths: [mods], logLevel: "warning" })
  .then(() => console.log("preview/dist/page.js"));
