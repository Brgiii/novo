// Resource packs (.mcpack, .mcaddon, .zip or loose files): the characters (client entities
// with their geometry and texture) and, for the map, block textures.
import { unzip, isZip } from "./world.js";
import { decodeTga } from "./tga.js";

const dec = new TextDecoder();

// Bedrock JSON allows comments and trailing commas
export function parseJsonLoose(bytes) {
  let s = typeof bytes === "string" ? bytes : dec.decode(bytes);
  if (s.charCodeAt(0) === 0xfeff) s = s.slice(1);
  try {
    return JSON.parse(s);
  } catch {
    let out = "", i = 0, inStr = false;
    while (i < s.length) {
      const c = s[i];
      if (inStr) {
        out += c;
        if (c === "\\") { out += s[i + 1] ?? ""; i += 2; continue; }
        if (c === '"') inStr = false;
        i++;
        continue;
      }
      if (c === '"') { inStr = true; out += c; i++; continue; }
      if (c === "/" && s[i + 1] === "/") { while (i < s.length && s[i] !== "\n") i++; continue; }
      if (c === "/" && s[i + 1] === "*") { i += 2; while (i < s.length && !(s[i] === "*" && s[i + 1] === "/")) i++; i += 2; continue; }
      out += c;
      i++;
    }
    out = out.replace(/,\s*([}\]])/g, "$1");
    return JSON.parse(out);
  }
}

/**
 * Collect the files of everything dropped into one flat list of packs.
 * Returns [{ name, files: Map(relativePath -> bytes), type: "resources"|"data"|"unknown" }]
 */
export function readPacks(list) {
  const all = new Map();
  const add = (path, data) => {
    const lower = path.toLowerCase();
    if ((lower.endsWith(".mcpack") || lower.endsWith(".mcaddon") || lower.endsWith(".zip")) && isZip(data)) {
      for (const [p, d] of unzip(data)) add(path + "/" + p, d);
    } else all.set(path, data);
  };
  for (const f of list) {
    if (isZip(f.data)) for (const [p, d] of unzip(f.data)) add(f.name + "/" + p, d);
    else add(f.path ?? f.name, f.data);
  }
  // a pack is the folder that holds manifest.json; loose files without one make one pack
  const roots = [];
  for (const p of all.keys()) {
    const m = p.match(/^(.*?)manifest\.json$/i);
    if (m) roots.push(m[1]);
  }
  roots.sort((a, b) => b.length - a.length);
  const packs = roots.map((r) => ({ root: r, files: new Map(), name: r.replace(/\/$/, "").split("/").pop() || "pack", type: "unknown" }));
  const loose = { root: "", files: new Map(), name: "fajlovi", type: "unknown" };
  for (const [p, d] of all) {
    const pack = packs.find((k) => p.startsWith(k.root));
    if (pack) pack.files.set(p.slice(pack.root.length), d);
    else loose.files.set(p.split("/").slice(-3).join("/"), d);
  }
  for (const pk of packs) {
    try {
      const man = parseJsonLoose(pk.files.get("manifest.json"));
      pk.name = man?.header?.name || pk.name;
      const types = (man?.modules ?? []).map((m) => m.type);
      pk.type = types.includes("resources") ? "resources" : types.includes("data") || types.includes("script") ? "data" : "unknown";
    } catch { /* keep the folder name */ }
  }
  if (loose.files.size) packs.push(loose);
  return packs;
}

// find a texture by its path without extension (Bedrock writes "textures/entity/pig")
export function findTexture(files, path) {
  if (!path) return null;
  const clean = path.replace(/^\.?\//, "").replace(/\.(png|tga)$/i, "");
  for (const ext of [".png", ".tga", ".PNG", ".TGA"]) {
    const d = files.get(clean + ext);
    if (d) return { path: clean + ext, data: d };
  }
  // case-insensitive fallback
  const lower = clean.toLowerCase();
  for (const [p, d] of files) {
    const pl = p.toLowerCase();
    if (pl === lower + ".png" || pl === lower + ".tga") return { path: p, data: d };
  }
  return null;
}

// --- characters ---------------------------------------------------------------------------

/**
 * Every character a pack offers. Returns [{ id, name, geometry, texture, packName }] where
 * geometry is the parsed geometry object and texture { path, data }.
 */
export function listCharacters(packs) {
  const geos = new Map(); // identifier -> geometry
  const out = [];
  for (const pk of packs) {
    for (const [p, d] of pk.files) {
      if (!/\.json$/i.test(p) || /manifest\.json$|texts\//i.test(p)) continue;
      if (!/models|geo/i.test(p) && pk.type === "resources") continue;
      let j;
      try { j = parseJsonLoose(d); } catch { continue; }
      for (const g of geometriesIn(j)) if (!geos.has(g.id)) geos.set(g.id, g);
    }
  }
  for (const pk of packs) {
    for (const [p, d] of pk.files) {
      if (!/\.json$/i.test(p)) continue;
      if (!/(^|\/)(entity|attachables)\//i.test(p)) continue;
      let j;
      try { j = parseJsonLoose(d); } catch { continue; }
      const ce = j["minecraft:client_entity"] ?? j["minecraft:attachable"];
      const desc = ce?.description;
      if (!desc?.identifier) continue;
      const geoIds = Object.values(desc.geometry ?? {});
      const texPaths = Object.values(desc.textures ?? {});
      const geo = geoIds.map((g) => geos.get(g)).find(Boolean);
      if (!geo) continue;
      let tex = null;
      for (const tp of texPaths) {
        for (const k of packs) { tex = findTexture(k.files, tp); if (tex) break; }
        if (tex) break;
      }
      out.push({
        id: desc.identifier,
        name: prettyName(desc.identifier),
        kind: j["minecraft:attachable"] ? "attachable" : "entity",
        geometry: geo,
        texture: tex,
        packName: pk.name,
        scale: scaleFromScripts(desc.scripts),
      });
    }
  }
  // geometry + texture pairs without an entity file (a lone Blockbench export)
  if (!out.length) {
    const pngs = [];
    for (const pk of packs) for (const [p, d] of pk.files) if (/\.(png|tga)$/i.test(p)) pngs.push({ path: p, data: d });
    for (const g of geos.values()) {
      const stem = g.id.replace(/^geometry\./, "").toLowerCase();
      const tex = pngs.find((t) => t.path.toLowerCase().includes(stem)) ?? (pngs.length === 1 ? pngs[0] : null);
      out.push({ id: g.id, name: prettyName(g.id), kind: "model", geometry: g, texture: tex, packName: "model" });
    }
  }
  out.sort((a, b) => (a.kind === b.kind ? a.name.localeCompare(b.name) : a.kind === "entity" ? -1 : 1));
  return out;
}

function scaleFromScripts(scripts) {
  const s = scripts?.scale;
  const v = typeof s === "number" ? s : parseFloat(s);
  return Number.isFinite(v) && v > 0 ? v : 1;
}

function prettyName(id) {
  const n = id.replace(/^.*[:.]/, "").replace(/_/g, " ");
  return n.charAt(0).toUpperCase() + n.slice(1);
}

// geometry objects in a model file, either format
export function geometriesIn(j) {
  const out = [];
  if (Array.isArray(j?.["minecraft:geometry"])) {
    for (const g of j["minecraft:geometry"]) {
      const d = g.description ?? {};
      if (!d.identifier) continue;
      out.push({ id: d.identifier, tw: d.texture_width ?? 64, th: d.texture_height ?? 64, bones: g.bones ?? [] });
    }
  }
  if (j && typeof j === "object") {
    for (const [k, v] of Object.entries(j)) {
      if (!k.startsWith("geometry.") || typeof v !== "object") continue;
      const id = k.split(":")[0];
      out.push({ id, tw: v.texturewidth ?? v.texture_width ?? 64, th: v.textureheight ?? v.texture_height ?? 64, bones: v.bones ?? [] });
    }
  }
  return out;
}

// --- block textures from a resource pack ------------------------------------------------

/**
 * Block textures of a resource pack: blocks.json + textures/terrain_texture.json.
 * Returns { faceTexture(name, face) -> { path, data } | null } or null if the pack has none.
 */
export function blockTextures(packs) {
  let blocks = {}, terrain = {};
  const all = new Map();
  for (const pk of packs) {
    if (pk.type === "data") continue;
    for (const [p, d] of pk.files) if (!all.has(p)) all.set(p, d);
    try { if (pk.files.has("blocks.json")) blocks = { ...parseJsonLoose(pk.files.get("blocks.json")), ...blocks }; } catch { /* skip */ }
    try {
      const t = pk.files.get("textures/terrain_texture.json");
      if (t) terrain = { ...parseJsonLoose(t).texture_data, ...terrain };
    } catch { /* skip */ }
  }
  if (!Object.keys(terrain).length) return null;
  const cache = new Map();
  const resolve = (key, variant = 0) => {
    const e = terrain[key];
    if (!e) return null;
    let t = e.textures;
    if (Array.isArray(t)) t = t[Math.min(variant, t.length - 1)];
    if (t && typeof t === "object") t = t.path;
    if (typeof t !== "string") return null;
    return findTexture(all, t);
  };
  const faceKey = (entry, face) => {
    const t = entry?.textures;
    if (!t) return null;
    if (typeof t === "string") return t;
    if (face === "up") return t.up ?? t.top ?? t.side;
    if (face === "down") return t.down ?? t.bottom ?? t.side;
    return t[face] ?? t.side ?? t.north ?? t.up;
  };
  return {
    faceTexture(name, face) {
      const short = name.replace(/^minecraft:/, "");
      const k = short + "|" + face;
      if (cache.has(k)) return cache.get(k);
      let entry = blocks[short] ?? blocks[name];
      let tex = null;
      const key = faceKey(entry, face);
      if (key) tex = resolve(key);
      // newer blocks often have no blocks.json entry but a texture named like the block
      if (!tex) tex = resolve(short) ?? findTexture(all, "textures/blocks/" + short);
      cache.set(k, tex);
      return tex;
    },
  };
}

// --- images ----------------------------------------------------------------------------------

/** Decode PNG or TGA bytes into ImageData-like { width, height, data } (browser only for PNG). */
export async function decodeImage(tex) {
  if (!tex) return null;
  if (/\.tga$/i.test(tex.path)) return decodeTga(tex.data);
  const blob = new Blob([tex.data], { type: "image/png" });
  const bmp = await createImageBitmap(blob);
  const c = new OffscreenCanvas(bmp.width, bmp.height);
  const g = c.getContext("2d");
  g.drawImage(bmp, 0, 0);
  const img = g.getImageData(0, 0, bmp.width, bmp.height);
  bmp.close?.();
  return { width: img.width, height: img.height, data: img.data };
}
