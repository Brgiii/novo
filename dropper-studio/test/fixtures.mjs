// Builds map files the way the game writes them (sub-chunks, LevelDB, .mcworld zip,
// .mcstructure), from the synthetic test levels, so the importers can be tested here.
import { zipSync, deflateSync } from "fflate";
import { writeNbt, nbtByte, nbtInt } from "../src/import/nbt.js";
import { writeTable, writeLog } from "../src/import/leveldb.js";

const BLOCK = { solid: "minecraft:stone", water: "minecraft:water", lava: "minecraft:lava", air: "minecraft:air" };

// put synthetic levels into a block map: Map("x,y,z" -> block name), with a command block
// teleporting to each start
export function composeMap(levelList, spacing = 64) {
  const blocks = new Map();
  const expected = [];
  const tpCommands = [];
  levelList.forEach((L, i) => {
    const ox = i * spacing, oy = 40 + i * 10, oz = 0;
    const W = 20, H = Math.ceil(L.start.y) + 8;
    for (let x = -2; x < W + 2; x++)
      for (let z = -2; z < W + 2; z++)
        for (let y = 0; y < H; y++) {
          const c = L.classify(x, y, z);
          if (c !== "air") blocks.set(`${x + ox},${y + oy},${z + oz}`, BLOCK[c]);
        }
    const s = { x: L.start.x + ox, y: L.start.y + oy, z: L.start.z + oz };
    expected.push(s);
    tpCommands.push({ at: [ox - 5, oy, oz - 5], cmd: `tp @p ${s.x} ${s.y} ${s.z}` });
  });
  return { blocks, expected, tpCommands };
}

// --- .mcstructure ---------------------------------------------------------------------
export function toMcStructure(blocks, tpCommands = []) {
  let min = [1e9, 1e9, 1e9], max = [-1e9, -1e9, -1e9];
  for (const k of blocks.keys()) {
    const p = k.split(",").map(Number);
    for (let a = 0; a < 3; a++) { min[a] = Math.min(min[a], p[a]); max[a] = Math.max(max[a], p[a]); }
  }
  const size = [max[0] - min[0] + 1, max[1] - min[1] + 1, max[2] - min[2] + 1];
  const names = ["minecraft:air"];
  const idx = new Map([["minecraft:air", 0]]);
  const layer0 = new Int32Array(size[0] * size[1] * size[2]);
  let i = 0;
  for (let x = 0; x < size[0]; x++)
    for (let y = 0; y < size[1]; y++)
      for (let z = 0; z < size[2]; z++, i++) {
        const n = blocks.get(`${x + min[0]},${y + min[1]},${z + min[2]}`) ?? "minecraft:air";
        if (!idx.has(n)) { idx.set(n, names.length); names.push(n); }
        layer0[i] = idx.get(n);
      }
  const layer1 = new Int32Array(layer0.length).fill(-1);
  const posData = {};
  void tpCommands;
  const nbt = {
    format_version: nbtInt(1),
    size: [nbtInt(size[0]), nbtInt(size[1]), nbtInt(size[2])],
    structure: {
      block_indices: [Array.from(layer0, (v) => nbtInt(v)), Array.from(layer1, (v) => nbtInt(v))],
      entities: [],
      palette: { default: { block_palette: names.map((n) => ({ name: n, states: {}, version: nbtInt(17959425) })), block_position_data: posData } },
    },
    structure_world_origin: [nbtInt(min[0]), nbtInt(min[1]), nbtInt(min[2])],
  };
  return { bytes: writeNbt(nbt), origin: min };
}

// --- Bedrock world --------------------------------------------------------------------

function encodeStorage(ids, palette) {
  const n = palette.length;
  let bits = 0;
  if (n > 1) for (const b of [1, 2, 3, 4, 5, 6, 8, 16]) if (1 << b >= n) { bits = b; break; }
  const parts = [new Uint8Array([bits << 1])];
  if (bits > 0) {
    const per = Math.floor(32 / bits);
    const words = new Uint32Array(Math.ceil(4096 / per));
    for (let i = 0; i < 4096; i++) words[Math.floor(i / per)] |= ids[i] << ((i % per) * bits);
    parts.push(new Uint8Array(words.buffer));
    const cnt = new Uint8Array(4);
    new DataView(cnt.buffer).setInt32(0, n, true);
    parts.push(cnt);
  }
  for (const name of palette) parts.push(writeNbt({ name, states: {}, version: nbtInt(17959425) }));
  return concat(parts);
}

function concat(parts) {
  let n = 0;
  for (const p of parts) n += p.length;
  const out = new Uint8Array(n);
  let o = 0;
  for (const p of parts) { out.set(p, o); o += p.length; }
  return out;
}

function chunkKey(cx, cz, tag, sy) {
  const b = new Uint8Array(sy === undefined ? 9 : 10);
  const dv = new DataView(b.buffer);
  dv.setInt32(0, cx, true);
  dv.setInt32(4, cz, true);
  b[8] = tag;
  if (sy !== undefined) b[9] = sy & 255;
  return b;
}

export function toMcWorld(blocks, tpCommands = [], opts = {}) {
  const subs = new Map(); // "cx,sy,cz" -> Map(i -> name)
  for (const [k, name] of blocks) {
    const [x, y, z] = k.split(",").map(Number);
    const sk = `${x >> 4},${y >> 4},${z >> 4}`;
    if (!subs.has(sk)) subs.set(sk, new Map());
    subs.get(sk).set(((x & 15) << 8) | ((z & 15) << 4) | (y & 15), name);
  }
  const entries = [];
  for (const [sk, m] of subs) {
    const [cx, sy, cz] = sk.split(",").map(Number);
    const palette = ["minecraft:air"];
    const ids = new Uint16Array(4096);
    for (const [i, name] of m) {
      let id = palette.indexOf(name);
      if (id < 0) { id = palette.length; palette.push(name); }
      ids[i] = id;
    }
    const value = concat([new Uint8Array([9, 1, sy & 255]), encodeStorage(ids, palette)]);
    entries.push({ key: chunkKey(cx, cz, 0x2f, sy), value });
  }
  // command blocks as block entities, grouped per chunk
  const be = new Map();
  for (const t of tpCommands) {
    const [x, y, z] = t.at;
    const ck = `${x >> 4},${z >> 4}`;
    if (!be.has(ck)) be.set(ck, []);
    be.get(ck).push(writeNbt({ id: "CommandBlock", x: nbtInt(x), y: nbtInt(y), z: nbtInt(z), Command: t.cmd, auto: nbtByte(0) }));
  }
  for (const [ck, list] of be) {
    const [cx, cz] = ck.split(",").map(Number);
    entries.push({ key: chunkKey(cx, cz, 0x31), value: concat(list) });
  }
  // half the records in a table, the rest in the log (like a world that was just saved)
  const half = Math.floor(entries.length / 2);
  const table = writeTable(entries.slice(0, half), 5, (raw) => deflateSync(raw));
  const log = writeLog(entries.slice(half), 100);
  const levelDat = writeNbt({ LevelName: "Test dropper", SpawnX: nbtInt(0), SpawnY: nbtInt(100), SpawnZ: nbtInt(0) });
  const head = new Uint8Array(8);
  new DataView(head.buffer).setInt32(0, 10, true);
  new DataView(head.buffer).setInt32(4, levelDat.length, true);
  const files = {
    "level.dat": concat([head, levelDat]),
    "levelname.txt": new TextEncoder().encode("Test dropper"),
    "db/000005.ldb": table,
    "db/000006.log": log,
    "db/CURRENT": new TextEncoder().encode("MANIFEST-000004\n"),
  };
  if (opts.folder) {
    const nested = {};
    for (const [k, v] of Object.entries(files)) nested[opts.folder + "/" + k] = v;
    return zipSync(nested);
  }
  return zipSync(files);
}
