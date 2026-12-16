// Blocks of a map in memory, whatever file they came from. Every block is a number into
// one shared palette of { name, states } entries; chunks are 16x16x16 sections.
import { readNbt, readAllNbt, readLevelDat } from "./nbt.js";
import { readLevelDb } from "./leveldb.js";
import { unzipSync } from "fflate";

export class VoxelWorld {
  constructor() {
    this.palette = [{ name: "minecraft:air", states: {} }];
    this.keyToId = new Map([["minecraft:air", 0]]);
    this.sections = new Map(); // skey(sx,sy,sz) -> Uint16Array(4096), index (y*16+z)*16+x
    this.water = new Map(); // same keys: Uint8Array(4096) waterlogged flags (layer 2)
    this.min = [Infinity, Infinity, Infinity];
    this.max = [-Infinity, -Infinity, -Infinity];
    this.blockEntities = [];
    this.spawn = null;
    this.name = "";
  }
  paletteId(name, states = {}) {
    if (!name.includes(":")) name = "minecraft:" + name;
    const key = stateKey(name, states);
    let id = this.keyToId.get(key);
    if (id === undefined) {
      id = this.palette.length;
      this.palette.push({ name, states });
      this.keyToId.set(key, id);
    }
    return id;
  }
  section(sx, sy, sz, create) {
    const k = skey(sx, sy, sz);
    let s = this.sections.get(k);
    if (!s && create) {
      s = new Uint16Array(4096);
      this.sections.set(k, s);
      this.grow(sx * 16, sy * 16, sz * 16);
      this.grow(sx * 16 + 15, sy * 16 + 15, sz * 16 + 15);
    }
    return s;
  }
  grow(x, y, z) {
    if (x < this.min[0]) this.min[0] = x;
    if (y < this.min[1]) this.min[1] = y;
    if (z < this.min[2]) this.min[2] = z;
    if (x > this.max[0]) this.max[0] = x;
    if (y > this.max[1]) this.max[1] = y;
    if (z > this.max[2]) this.max[2] = z;
  }
  get(x, y, z) {
    const k = skey(x >> 4, y >> 4, z >> 4);
    let s;
    if (k === this._lk) s = this._ls;
    else { s = this.sections.get(k); this._lk = k; this._ls = s; }
    return s ? s[(((y & 15) << 4) | (z & 15)) * 16 + (x & 15)] : 0;
  }
  set(x, y, z, id) {
    const s = this.section(x >> 4, y >> 4, z >> 4, true);
    s[(((y & 15) << 4) | (z & 15)) * 16 + (x & 15)] = id;
  }
  waterlogged(x, y, z) {
    if (!this.water.size) return false;
    const w = this.water.get(skey(x >> 4, y >> 4, z >> 4));
    return w ? w[(((y & 15) << 4) | (z & 15)) * 16 + (x & 15)] === 1 : false;
  }
  setWaterlogged(x, y, z) {
    const k = skey(x >> 4, y >> 4, z >> 4);
    let w = this.water.get(k);
    if (!w) { w = new Uint8Array(4096); this.water.set(k, w); }
    w[(((y & 15) << 4) | (z & 15)) * 16 + (x & 15)] = 1;
  }
  nameAt(x, y, z) {
    return this.palette[this.get(x, y, z)].name;
  }
}

const skey = (sx, sy, sz) => ((sx + 4096) * 8192 + (sy + 4096)) * 8192 + (sz + 4096);

function stateKey(name, states) {
  const keys = Object.keys(states);
  if (!keys.length) return name;
  keys.sort();
  return name + "[" + keys.map((k) => k + "=" + String(states[k])).join(",") + "]";
}

// --- Bedrock sub-chunks --------------------------------------------------------------

// One paletted storage: returns { indices: Uint16Array(4096) in XZY order, palette, end }
function readStorage(b, p) {
  const header = b[p++];
  const bits = header >> 1;
  if (bits === 0x7f) return { indices: null, palette: [], end: p };
  let indices = new Uint16Array(4096);
  if (bits > 0) {
    const perWord = Math.floor(32 / bits);
    const words = Math.ceil(4096 / perWord);
    const mask = (1 << bits) - 1;
    const dv = new DataView(b.buffer, b.byteOffset + p, words * 4);
    let i = 0;
    for (let w = 0; w < words && i < 4096; w++) {
      const word = dv.getUint32(w * 4, true);
      for (let k = 0; k < perWord && i < 4096; k++) indices[i++] = (word >>> (k * bits)) & mask;
    }
    p += words * 4;
  }
  let count = 1;
  if (bits > 0) {
    count = new DataView(b.buffer, b.byteOffset + p, 4).getInt32(0, true);
    p += 4;
  }
  const palette = [];
  for (let k = 0; k < count; k++) {
    const r = readNbt(b, p);
    palette.push(r.value);
    p = r.end;
  }
  if (bits === 0) indices = null; // every block is palette[0]
  return { indices, palette, end: p };
}

export function decodeSubChunk(world, cx, cz, yIndex, b) {
  const version = b[0];
  let p = 1;
  let storages = 1;
  if (version === 8 || version === 9) {
    storages = b[p++];
    if (version === 9) yIndex = (b[p++] << 24) >> 24;
  } else if (version !== 1) {
    return false; // pre-1.2 formats are not supported
  }
  for (let s = 0; s < storages && s < 2; s++) {
    const st = readStorage(b, p);
    p = st.end;
    const ids = st.palette.map((e) => world.paletteId(e?.name ?? "minecraft:air", e?.states ?? {}));
    if (s === 0) {
      if (!st.indices && ids[0] === 0) continue;
      const sec = world.section(cx, yIndex, cz, true);
      for (let i = 0; i < 4096; i++) {
        const id = st.indices ? ids[st.indices[i]] ?? 0 : ids[0];
        if (!id) continue;
        const x = i >> 8, z = (i >> 4) & 15, y = i & 15;
        sec[((y << 4) | z) * 16 + x] = id;
      }
    } else {
      // second layer: water inside stairs, fences, kelp...
      const isWater = ids.map((id) => /water$/.test(world.palette[id].name));
      if (!isWater.some(Boolean)) continue;
      for (let i = 0; i < 4096; i++) {
        if (!isWater[st.indices ? st.indices[i] : 0]) continue;
        const x = i >> 8, z = (i >> 4) & 15, y = i & 15;
        world.setWaterlogged(cx * 16 + x, yIndex * 16 + y, cz * 16 + z);
      }
    }
  }
  return true;
}

/**
 * Load a .mcworld (zip) or the files of a world folder.
 * files: Map(path -> Uint8Array). Returns a VoxelWorld (overworld only).
 */
export function loadBedrockWorld(files, log = () => {}) {
  let prefix = null;
  for (const path of files.keys()) {
    const m = path.match(/^(.*?)db\/[^/]+$/i);
    if (m && (prefix === null || m[1].length < prefix.length)) prefix = m[1];
  }
  if (prefix === null) throw new Error("U fajlu nema 'db' foldera: ovo nije Bedrock svijet.");
  const db = [];
  for (const [path, data] of files) {
    if (path.toLowerCase().startsWith((prefix + "db/").toLowerCase()) && !path.endsWith("/")) db.push({ name: path.slice(prefix.length + 3), data });
  }
  const world = new VoxelWorld();
  const lvl = files.get(prefix + "level.dat");
  if (lvl) {
    try {
      const d = readLevelDat(lvl);
      world.name = d.LevelName ?? "";
      if (d.SpawnX !== undefined) world.spawn = { x: d.SpawnX, y: d.SpawnY, z: d.SpawnZ };
    } catch (e) { log("level.dat: " + e.message); }
  }
  const nameFile = files.get(prefix + "levelname.txt");
  if (nameFile && !world.name) world.name = new TextDecoder().decode(nameFile).trim();
  // overworld keys: x(4) z(4) tag(1) [y(1)]; we want sub-chunks (0x2f) and block entities (0x31)
  const recs = readLevelDb(db, (k) => (k.length === 10 && k[8] === 0x2f) || (k.length === 9 && k[8] === 0x31), (name, e) => log(`${name}: ${e.message}`));
  let n = 0;
  for (const { key, value } of recs.values()) {
    const dv = new DataView(key.buffer, key.byteOffset, key.length);
    const cx = dv.getInt32(0, true), cz = dv.getInt32(4, true);
    if (key[8] === 0x2f) {
      try {
        if (decodeSubChunk(world, cx, cz, (key[9] << 24) >> 24, value)) n++;
      } catch (e) { log(`chunk ${cx},${cz}: ${e.message}`); }
    } else {
      try {
        for (const be of readAllNbt(value)) world.blockEntities.push(be);
      } catch (e) { log(`block entity ${cx},${cz}: ${e.message}`); }
    }
  }
  if (!n) throw new Error("U svijetu nisam našao nijedan blok (možda je prestar format).");
  return world;
}

// --- .mcstructure ----------------------------------------------------------------------

export function loadMcStructure(bytes, world = new VoxelWorld(), at = [0, 0, 0]) {
  const root = readNbt(bytes).value;
  const [sx, sy, sz] = root.size;
  const st = root.structure;
  const pal = st.palette?.default?.block_palette ?? [];
  const ids = pal.map((e) => world.paletteId(e.name, e.states ?? {}));
  const voidId = -1;
  const layer0 = st.block_indices[0];
  const layer1 = st.block_indices[1] ?? [];
  const isWater = pal.map((e) => /water$/.test(e.name));
  let i = 0;
  for (let x = 0; x < sx; x++)
    for (let y = 0; y < sy; y++)
      for (let z = 0; z < sz; z++, i++) {
        const v = layer0[i];
        if (v !== voidId && v !== undefined) {
          const id = ids[v] ?? 0;
          if (id) world.set(at[0] + x, at[1] + y, at[2] + z, id);
        }
        const w = layer1[i];
        if (w !== undefined && w >= 0 && isWater[w]) world.setWaterlogged(at[0] + x, at[1] + y, at[2] + z);
      }
  for (const e of Object.values(st.palette?.default?.block_position_data ?? {})) {
    if (e?.block_entity_data) world.blockEntities.push(e.block_entity_data);
  }
  if (!world.name) world.name = "Struktura";
  return world;
}

// --- any file the user drops ---------------------------------------------------------------

export function unzip(bytes) {
  const out = unzipSync(bytes);
  return new Map(Object.entries(out));
}

export function isZip(bytes) {
  return bytes[0] === 0x50 && bytes[1] === 0x4b;
}

/**
 * Turn whatever was dropped into a VoxelWorld: .mcworld, a zip with a world inside, a
 * .mcstructure, or several .mcstructure files (placed side by side, far apart).
 */
export function loadMapFiles(list, log = () => {}) {
  const structures = [];
  const worldFiles = new Map();
  const addZip = (bytes, base = "") => {
    for (const [path, data] of unzip(bytes)) {
      const lower = path.toLowerCase();
      if (lower.endsWith(".mcworld") || (lower.endsWith(".zip") && isZip(data))) addZip(data, base + path + "/");
      else if (lower.endsWith(".mcstructure")) structures.push({ name: path, data });
      else worldFiles.set(base + path, data);
    }
  };
  for (const f of list) {
    const lower = f.name.toLowerCase();
    if (lower.endsWith(".mcstructure")) structures.push(f);
    else if (isZip(f.data)) addZip(f.data, "");
    else worldFiles.set(f.path ?? f.name, f.data);
  }
  let world;
  if ([...worldFiles.keys()].some((p) => /(^|\/)db\/[^/]+$/i.test(p))) world = loadBedrockWorld(worldFiles, log);
  if (structures.length) {
    world = world ?? new VoxelWorld();
    let x = 0;
    for (const s of structures) {
      loadMcStructure(s.data, world, [x, 0, 0]);
      const size = readNbt(s.data).value.size;
      x += size[0] + 64;
    }
    if (structures.length === 1) world.name = structures[0].name.replace(/\.mcstructure$/i, "");
  }
  if (!world) throw new Error("Ne prepoznajem ovaj fajl. Ubaci .mcworld, .mcstructure ili .zip sa svijetom.");
  return world;
}
