// node test/import.test.mjs : .mcworld and .mcstructure files built like the game does
// must load, and the dropper levels in them must be found.
import { loadMapFiles } from "../src/import/world.js";
import { findLevels } from "../src/import/detect.js";
import { runToEnd } from "../src/core/field.js";
import { readNbt, writeNbt, nbtInt } from "../src/import/nbt.js";
import { readLevelDb, writeLog, writeTable } from "../src/import/leveldb.js";
import { holes, zigzag, lavaFunnel } from "./levels.mjs";
import { composeMap, toMcWorld, toMcStructure } from "./fixtures.mjs";
import { deflateSync } from "fflate";

let failures = 0;
const check = (ok, msg) => { if (!ok) { failures++; console.log("  FAIL", msg); } };

// NBT round trip
{
  const v = { a: nbtInt(5), s: "zdravo", l: [nbtInt(1), nbtInt(2)], c: { d: 1.5 } };
  const r = readNbt(writeNbt(v, "root"));
  check(r.name === "root" && r.value.a === 5 && r.value.s === "zdravo" && r.value.l[1] === 2 && r.value.c.d === 1.5, "nbt round trip");
}
// LevelDB: newer log record wins over the table, deletions remove
{
  const k = (s) => new TextEncoder().encode(s);
  const table = writeTable([{ key: k("a"), value: k("old") }, { key: k("b"), value: k("keep") }, { key: k("c"), value: k("gone") }], 1, (r) => deflateSync(r));
  const log = writeLog([{ key: k("a"), value: k("new") }, { key: k("c"), value: null }], 10);
  const m = readLevelDb([{ name: "1.ldb", data: table }, { name: "2.log", data: log }]);
  const get = (s) => { for (const r of m.values()) if (new TextDecoder().decode(r.key) === s) return new TextDecoder().decode(r.value); };
  check(get("a") === "new" && get("b") === "keep" && get("c") === undefined, `leveldb merge: a=${get("a")} b=${get("b")} c=${get("c")}`);
}

const levelList = [holes(7), zigzag(), lavaFunnel()];
const { blocks, expected, tpCommands } = composeMap(levelList);

for (const kind of ["mcworld", "mcworld-folder", "mcstructure"]) {
  const t0 = Date.now();
  let file;
  if (kind === "mcstructure") file = { name: "dropper.mcstructure", data: toMcStructure(blocks).bytes };
  else file = { name: "dropper.mcworld", data: toMcWorld(blocks, tpCommands, kind === "mcworld-folder" ? { folder: "Moj svijet" } : {}) };
  const logs = [];
  const world = loadMapFiles([file], (m) => logs.push(m));
  const t1 = Date.now();
  check(!logs.length, kind + " load warnings: " + logs.join("; "));
  const out = {};
  runToEnd(findLevels(world, out));
  const t2 = Date.now();
  const found = out.levels;
  console.log(`${kind.padEnd(15)} ${(file.data.length / 1024).toFixed(0)} KiB, ${world.sections.size} sections, load ${t1 - t0} ms, detect ${t2 - t1} ms, ${found.length} levels, ${out.teleports} teleports`);
  for (const L of found) console.log(`   start ${L.start.x},${L.start.y},${L.start.z} yaw ${L.yaw.toFixed(0)} end ${L.end.x},${L.end.y},${L.end.z} h ${L.height} (${L.source})`);
  check(found.length === 3, `${kind}: 3 levels found, got ${found.length}`);
  if (kind.startsWith("mcworld")) {
    for (const e of expected) {
      const m = found.find((L) => Math.hypot(L.start.x - e.x, L.start.y - e.y, L.start.z - e.z) < 1.01);
      check(!!m, `${kind}: level start ${e.x},${e.y},${e.z} found`);
      if (m) check(m.source === "teleport", "teleport source");
    }
  } else {
    // no teleports in a structure: the start is somewhere at the top of each shaft
    const origin = toMcStructure(blocks).origin;
    for (const e of expected) {
      const m = found.find((L) => Math.abs(L.end.x - (e.x - origin[0])) < 12 && L.start.y >= e.y - origin[1] - 1);
      check(!!m, `${kind}: shaft under ${e.x},${e.y},${e.z} found with a high start`);
    }
  }
}
console.log(failures ? `${failures} failure(s)` : "all ok");
process.exit(failures ? 1 : 0);
