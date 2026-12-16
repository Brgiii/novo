// One big texture with every block face the map needs. Tiles come from the user's
// texture pack when there is one, otherwise they are painted here from a colour with a
// little pixel noise so blocks still read as Minecraft-like blocks.
import { decodeImage } from "../import/packs.js";

const PAD = 4;

function hash(a, b, c) {
  let h = (a * 374761393 + b * 668265263 + c * 2147483647) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

function parseColor(c) {
  const ctx = parseColor.ctx ??= new OffscreenCanvas(1, 1).getContext("2d");
  ctx.fillStyle = "#000";
  ctx.fillStyle = c;
  ctx.fillRect(0, 0, 1, 1);
  const d = ctx.getImageData(0, 0, 1, 1).data;
  return [d[0], d[1], d[2]];
}

// a 16x16 tile from a colour; pattern adds a hint of the block's texture
function paintTile(color, pattern, seed) {
  const [r, g, b] = parseColor(color);
  const data = new Uint8ClampedArray(16 * 16 * 4);
  for (let y = 0; y < 16; y++)
    for (let x = 0; x < 16; x++) {
      let f = 0.9 + hash(x, y, seed) * 0.2;
      let a = 255;
      if (pattern === "planks" && (y % 4 === 3)) f *= 0.78;
      if (pattern === "planks" && y % 4 !== 3 && (x + Math.floor(y / 4) * 5) % 16 === 0) f *= 0.82;
      if (pattern === "bricks" && (y % 4 === 3 || (x + (Math.floor(y / 4) % 2) * 4) % 8 === 0)) f *= 0.72;
      if (pattern === "log" && x % 5 === 0) f *= 0.8;
      if (pattern === "rings") { const d = Math.max(Math.abs(x - 7.5), Math.abs(y - 7.5)); if (Math.round(d) % 3 === 0) f *= 0.82; }
      if (pattern === "leaves" && hash(x, y, seed + 7) < 0.18) a = 0;
      if (pattern === "glass") { a = x === 0 || y === 0 || x === 15 || y === 15 ? 255 : 40; f = a === 255 ? 1.05 : 1.2; }
      if (pattern === "cross") {
        const stem = Math.abs(x - 7.5) < 1.2 && y > 4;
        const blob = Math.hypot(x - 7.5, y - 5) < 4.2;
        const blade = (x * 3 + y * 7) % 11 < 2 && y > 2;
        a = stem || blob || blade ? 255 : 0;
      }
      if (pattern === "torch") a = x >= 7 && x <= 8 && y >= 6 ? 255 : 0;
      if (pattern === "torch" && y >= 6 && y <= 7) { f = 1.4; }
      if (pattern === "water") f = 0.92 + 0.08 * Math.sin((x + y * 0.5) * 0.9);
      const o = (y * 16 + x) * 4;
      data[o] = Math.min(255, r * f); data[o + 1] = Math.min(255, g * f); data[o + 2] = Math.min(255, b * f); data[o + 3] = a;
    }
  return { width: 16, height: 16, data };
}

/**
 * tiles: Map(key -> { tex?: {path,data}, color, pattern, tint }) — tex wins, color is the
 * fallback. Returns { canvas, rect(key) -> [u0, v0, u1, v1] } with v up (three.js flipY).
 */
export async function buildAtlas(tiles, onProgress = () => {}) {
  const decoded = new Map();
  let size = 16;
  let i = 0;
  for (const [key, t] of tiles) {
    let img = null;
    if (t.tex) {
      try { img = await decodeImage(t.tex); } catch { img = null; }
    }
    if (img && img.height > img.width) {
      // animated strip: keep the first frame
      img = { width: img.width, height: img.width, data: img.data.subarray(0, img.width * img.width * 4) };
    }
    if (!img) img = paintTile(t.color ?? "#888", t.pattern, hashStr(key));
    if (t.tint) img = tintImage(img, t.tint);
    decoded.set(key, img);
    size = Math.max(size, Math.min(64, img.width));
    if ((++i & 31) === 0) onProgress(i / tiles.size);
  }
  const cell = size + PAD * 2;
  const per = Math.ceil(Math.sqrt(decoded.size || 1));
  let W = 64;
  while (W < per * cell) W *= 2;
  const cols = Math.floor(W / cell);
  const rows = Math.ceil((decoded.size || 1) / cols);
  let H = 64;
  while (H < rows * cell) H *= 2;
  const canvas = new OffscreenCanvas(W, H);
  const g = canvas.getContext("2d");
  const rects = new Map();
  let k = 0;
  for (const [key, img] of decoded) {
    const cx = (k % cols) * cell, cy = Math.floor(k / cols) * cell;
    k++;
    const scaled = scaleNearest(img, size);
    // tile plus copies of its edges in the padding, so mipmaps do not bleed
    const id = new ImageData(cell, cell);
    for (let y = 0; y < cell; y++)
      for (let x = 0; x < cell; x++) {
        const sx = Math.min(size - 1, Math.max(0, x - PAD)), sy = Math.min(size - 1, Math.max(0, y - PAD));
        const s = (sy * size + sx) * 4, d = (y * cell + x) * 4;
        id.data[d] = scaled[s]; id.data[d + 1] = scaled[s + 1]; id.data[d + 2] = scaled[s + 2]; id.data[d + 3] = scaled[s + 3];
      }
    g.putImageData(id, cx, cy);
    const x0 = cx + PAD, y0 = cy + PAD;
    rects.set(key, [x0 / W, 1 - (y0 + size) / H, (x0 + size) / W, 1 - y0 / H]);
  }
  return { canvas, rect: (key) => rects.get(key) ?? [0, 0, 1 / W, 1 / H], tileSize: size };
}

function scaleNearest(img, size) {
  if (img.width === size && img.height === size) return img.data;
  const out = new Uint8ClampedArray(size * size * 4);
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      const sx = Math.floor((x * img.width) / size), sy = Math.floor((y * img.height) / size);
      const s = (sy * img.width + sx) * 4, d = (y * size + x) * 4;
      out[d] = img.data[s]; out[d + 1] = img.data[s + 1]; out[d + 2] = img.data[s + 2]; out[d + 3] = img.data[s + 3];
    }
  return out;
}

// vanilla grass, leaves and water textures are gray: colour them like the game does
function tintImage(img, tint) {
  const [r, g, b] = parseColor(tint);
  const d = new Uint8ClampedArray(img.data);
  let gray = true;
  for (let i = 0; i < d.length && gray; i += 64) if (Math.abs(d[i] - d[i + 1]) > 12 || Math.abs(d[i + 1] - d[i + 2]) > 12) gray = false;
  if (!gray) return img;
  for (let i = 0; i < d.length; i += 4) {
    d[i] = (d[i] * r) / 255; d[i + 1] = (d[i + 1] * g) / 255; d[i + 2] = (d[i + 2] * b) / 255;
  }
  return { width: img.width, height: img.height, data: d };
}

function hashStr(s) {
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0;
  return h;
}
