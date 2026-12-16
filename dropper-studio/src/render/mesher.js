// Turns the blocks around one level into three.js geometry: full blocks with hidden faces
// removed and soft corner shading (like Minecraft's smooth lighting), plus simple shapes
// for slabs, stairs, plants, torches, panes, fences and water.
import * as THREE from "three";
import { renderShape, blockColor, tintFor, shortName } from "../import/blocks.js";

const FACES = ["up", "down", "north", "south", "west", "east"];
const NORMAL = { up: [0, 1, 0], down: [0, -1, 0], north: [0, 0, -1], south: [0, 0, 1], west: [-1, 0, 0], east: [1, 0, 0] };
const SHADE = { up: 1, down: 0.5, north: 0.8, south: 0.8, west: 0.62, east: 0.62 };
// corners of a unit face, counter-clockwise seen from outside
const CORNERS = {
  up: [[0, 1, 0], [0, 1, 1], [1, 1, 1], [1, 1, 0]],
  down: [[0, 0, 0], [1, 0, 0], [1, 0, 1], [0, 0, 1]],
  north: [[1, 0, 0], [0, 0, 0], [0, 1, 0], [1, 1, 0]],
  south: [[0, 0, 1], [1, 0, 1], [1, 1, 1], [0, 1, 1]],
  west: [[0, 0, 0], [0, 0, 1], [0, 1, 1], [0, 1, 0]],
  east: [[1, 0, 1], [1, 0, 0], [1, 1, 0], [1, 1, 1]],
};
// texture coordinates (0..1, v up) for a point inside the block, per face
const UVF = {
  up: (x, y, z) => [x, 1 - z], down: (x, y, z) => [x, z],
  north: (x, y) => [1 - x, y], south: (x, y) => [x, y],
  west: (x, y, z) => [z, y], east: (x, y, z) => [1 - z, y],
};

function pattern(name, shape) {
  const n = shortName(name);
  if (shape === "cross") return "cross";
  if (shape === "torch") return "torch";
  if (/planks|_door|trapdoor|bookshelf|crafting/.test(n)) return "planks";
  if (/brick/.test(n)) return "bricks";
  if (/(_log|_wood|_stem|^log2?$)/.test(n)) return "log";
  if (/leaves/.test(n)) return "leaves";
  if (/glass/.test(n)) return "glass";
  if (/water/.test(n)) return "water";
  return null;
}

/**
 * How each palette entry looks. textures: result of blockTextures() or null.
 * Returns { looks: [{shape, opaque, faces: {face: tileKey}}], tiles: Map(tileKey -> tile spec) }
 */
export function blockLooks(world, textures) {
  const tiles = new Map();
  const looks = world.palette.map((e) => {
    const shape = renderShape(e.name, e.states);
    if (shape === "none") return { shape, opaque: false, faces: {} };
    const faces = {};
    for (const f of FACES) {
      const tex = textures ? textures.faceTexture(e.name, f) : null;
      const tint = tintFor(e.name, tex?.path ?? "");
      const color = blockColor(e.name, e.states, f === "up" ? "up" : f === "down" ? "down" : "side");
      const pat = pattern(e.name, shape);
      const key = tex ? `t:${tex.path}|${tint ?? ""}` : `c:${color}|${pat ?? ""}|${shape === "cross" ? shortName(e.name) : ""}`;
      if (!tiles.has(key)) tiles.set(key, { tex, color, pattern: pat, tint: tex ? tint : null });
      faces[f] = key;
    }
    return { shape, opaque: shape === "cube", faces, name: e.name, states: e.states };
  });
  return { looks, tiles };
}

class Buf {
  constructor() { this.pos = []; this.uv = []; this.col = []; this.idx = []; }
  quad(p, uv, c, flip) {
    const b = this.pos.length / 3;
    for (let i = 0; i < 4; i++) { this.pos.push(...p[i]); this.uv.push(...uv[i]); this.col.push(c[i], c[i], c[i]); }
    if (flip) this.idx.push(b + 1, b + 2, b + 3, b + 1, b + 3, b);
    else this.idx.push(b, b + 1, b + 2, b, b + 2, b + 3);
  }
  geometry() {
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute("uv", new THREE.Float32BufferAttribute(this.uv, 2));
    g.setAttribute("color", new THREE.Float32BufferAttribute(this.col, 3));
    g.setIndex(this.idx);
    g.computeBoundingSphere();
    return g;
  }
  get empty() { return this.idx.length === 0; }
}

/**
 * box: { x0, y0, z0, x1, y1, z1 } (inclusive) of world blocks to draw.
 * Returns { solid, cutout, translucent, water } BufferGeometries (some may be null).
 */
export function* meshRegion(world, box, looks, atlas, out) {
  const solid = new Buf(), cutout = new Buf(), translucent = new Buf(), water = new Buf();
  const L = looks;
  const idAt = (x, y, z) => world.get(x, y, z);
  const opaqueAt = (x, y, z) => L[idAt(x, y, z)]?.opaque === true;
  const wl = (x, y, z) => world.waterlogged(x, y, z);
  const isWater = (x, y, z) => { const lk = L[idAt(x, y, z)]; return (lk?.shape === "liquid" && /water|bubble/.test(lk.name)) || wl(x, y, z); };
  const uvOf = (key, s, t) => {
    const r = atlas.rect(key);
    return [r[0] + (r[2] - r[0]) * s, r[1] + (r[3] - r[1]) * t];
  };
  // a box inside block (bx,by,bz), from (ax,ay,az) to (cx,cy,cz) in block units
  const emitBox = (buf, bx, by, bz, a, c, look, skip = {}, shadeMul = 1) => {
    for (const f of FACES) {
      if (skip[f]) continue;
      const key = look.faces[f];
      const pts = [], uvs = [], cols = [];
      for (const k of CORNERS[f]) {
        const lx = k[0] ? c[0] : a[0], ly = k[1] ? c[1] : a[1], lz = k[2] ? c[2] : a[2];
        pts.push([bx + lx, by + ly, bz + lz]);
        const [s, t] = UVF[f](lx, ly, lz);
        uvs.push(uvOf(key, s, t));
        cols.push(SHADE[f] * shadeMul);
      }
      buf.quad(pts, uvs, cols, false);
    }
  };
  let n = 0;
  for (let y = box.y0; y <= box.y1; y++) {
    for (let z = box.z0; z <= box.z1; z++) {
      for (let x = box.x0; x <= box.x1; x++) {
        const id = idAt(x, y, z);
        const look = L[id];
        const waterHere = id !== 0 && look?.shape !== "liquid" && wl(x, y, z);
        if (!look || look.shape === "none") {
          if (!waterHere) continue;
        }
        const shape = look?.shape ?? "none";
        if (shape === "cube" || shape === "cutout" || shape === "translucent") {
          const buf = shape === "cube" ? solid : shape === "cutout" ? cutout : translucent;
          for (const f of FACES) {
            const [nx, ny, nz] = NORMAL[f];
            const nb = L[idAt(x + nx, y + ny, z + nz)];
            if (nb?.opaque) continue;
            if (shape !== "cube" && nb && nb.shape === shape && idAt(x + nx, y + ny, z + nz) === id) continue;
            const key = look.faces[f];
            const pts = [], uvs = [], ao = [];
            for (const k of CORNERS[f]) {
              pts.push([x + k[0], y + k[1], z + k[2]]);
              const [s, t] = UVF[f](k[0], k[1], k[2]);
              uvs.push(uvOf(key, s, t));
              // corner shading from the three blocks touching this corner in front of the face
              const axis = nx ? 0 : ny ? 1 : 2;
              const t1 = [0, 0, 0], t2 = [0, 0, 0];
              t1[(axis + 1) % 3] = k[(axis + 1) % 3] * 2 - 1;
              t2[(axis + 2) % 3] = k[(axis + 2) % 3] * 2 - 1;
              const bx = x + nx, by = y + ny, bz = z + nz;
              const s1 = opaqueAt(bx + t1[0], by + t1[1], bz + t1[2]) ? 1 : 0;
              const s2 = opaqueAt(bx + t2[0], by + t2[1], bz + t2[2]) ? 1 : 0;
              const cc = opaqueAt(bx + t1[0] + t2[0], by + t1[1] + t2[1], bz + t1[2] + t2[2]) ? 1 : 0;
              const level = s1 && s2 ? 0 : 3 - (s1 + s2 + cc);
              ao.push(level);
            }
            const cols = ao.map((a) => SHADE[f] * [0.5, 0.66, 0.82, 1][a]);
            buf.quad(pts, uvs, cols, ao[0] + ao[2] < ao[1] + ao[3]);
          }
        } else if (shape === "slabB" || shape === "slabT") {
          const top = shape === "slabT";
          emitBox(solid, x, y, z, [0, top ? 0.5 : 0, 0], [1, top ? 1 : 0.5, 1], look, { down: !top && opaqueAt(x, y - 1, z), up: top && opaqueAt(x, y + 1, z) });
        } else if (shape === "stairs") {
          const dir = look.states?.weirdo_direction ?? 0;
          const up = look.states?.upside_down_bit === 1 || look.states?.upside_down_bit === true;
          emitBox(solid, x, y, z, [0, up ? 0.5 : 0, 0], [1, up ? 1 : 0.5, 1], look);
          const half = [[0.5, 0, 1, 1], [0, 0, 0.5, 1], [0, 0.5, 1, 1], [0, 0, 1, 0.5]][dir] ?? [0.5, 0, 1, 1];
          emitBox(solid, x, y, z, [half[0], up ? 0 : 0.5, half[1]], [half[2], up ? 0.5 : 1, half[3]], look);
        } else if (shape === "thin") {
          const n2 = shortName(look.name);
          let h = 1 / 16;
          if (n2 === "snow_layer") h = ((look.states?.height ?? 0) + 1) / 8;
          emitBox(cutout, x, y, z, [0, 0, 0], [1, h, 1], look, { down: true });
        } else if (shape === "pane") {
          emitBox(cutout, x, y, z, [7 / 16, 0, 0], [9 / 16, 1, 1], look);
          emitBox(cutout, x, y, z, [0, 0, 7 / 16], [1, 1, 9 / 16], look);
        } else if (shape === "fence") {
          const wall = /wall/.test(look.name);
          const a = wall ? 4 / 16 : 6 / 16, b = 1 - a;
          emitBox(solid, x, y, z, [a, 0, a], [b, 1, b], look);
        } else if (shape === "torch") {
          emitBox(cutout, x, y, z, [7 / 16, 0, 7 / 16], [9 / 16, 10 / 16, 9 / 16], look, {}, 1.15);
        } else if (shape === "cross") {
          const key = look.faces.north;
          const c = [0.95, 0.95, 0.95, 0.95];
          const uv = [uvOf(key, 0, 0), uvOf(key, 1, 0), uvOf(key, 1, 1), uvOf(key, 0, 1)];
          const e = 0.15, f2 = 0.85;
          const q1 = [[x + e, y, z + e], [x + f2, y, z + f2], [x + f2, y + 1, z + f2], [x + e, y + 1, z + e]];
          const q2 = [[x + f2, y, z + e], [x + e, y, z + f2], [x + e, y + 1, z + f2], [x + f2, y + 1, z + e]];
          for (const q of [q1, q2]) {
            cutout.quad(q, uv, c, false);
            cutout.quad([q[1], q[0], q[3], q[2]], [uv[0], uv[1], uv[2], uv[3]], c, false);
          }
        }
        if (shape === "liquid" || waterHere) {
          const lava = look && /lava/.test(look.name);
          const buf = lava ? solid : water;
          const key = look && shape === "liquid" ? look.faces.up : waterKey(L);
          if (!key) continue;
          const above = lava ? L[idAt(x, y + 1, z)]?.shape === "liquid" : isWater(x, y + 1, z);
          const h = above ? 1 : 14 / 16;
          for (const f of FACES) {
            const [nx, ny, nz] = NORMAL[f];
            const nid = idAt(x + nx, y + ny, z + nz);
            const nb = L[nid];
            if (nb?.opaque) continue;
            if (lava ? nb?.shape === "liquid" && /lava/.test(nb.name) : isWater(x + nx, y + ny, z + nz)) continue;
            const pts = [], uvs = [], cols = [];
            for (const k of CORNERS[f]) {
              const ly = k[1] ? h : 0;
              pts.push([x + k[0], y + ly, z + k[2]]);
              const [s, t] = UVF[f](k[0], ly, k[2]);
              uvs.push(uvOf(key, s, t));
              cols.push(lava ? 1 : SHADE[f]);
            }
            buf.quad(pts, uvs, cols, false);
          }
        }
      }
    }
    if ((++n & 3) === 0) yield;
  }
  out.solid = solid.empty ? null : solid.geometry();
  out.cutout = cutout.empty ? null : cutout.geometry();
  out.translucent = translucent.empty ? null : translucent.geometry();
  out.water = water.empty ? null : water.geometry();
}

function waterKey(L) {
  for (const lk of L) if (lk?.shape === "liquid" && /water/.test(lk.name)) return lk.faces.up;
  return null;
}

// materials shared by all level meshes
export function levelMaterials(atlas) {
  const tex = new THREE.CanvasTexture(atlas.canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.magFilter = THREE.NearestFilter;
  tex.minFilter = THREE.NearestMipmapLinearFilter;
  tex.generateMipmaps = true;
  tex.anisotropy = 4;
  return {
    texture: tex,
    solid: new THREE.MeshBasicMaterial({ map: tex, vertexColors: true, alphaTest: 0.5 }),
    cutout: new THREE.MeshBasicMaterial({ map: tex, vertexColors: true, alphaTest: 0.4, side: THREE.DoubleSide }),
    translucent: new THREE.MeshBasicMaterial({ map: tex, vertexColors: true, transparent: true, opacity: 0.85, depthWrite: false, side: THREE.DoubleSide }),
    water: new THREE.MeshBasicMaterial({ map: tex, vertexColors: true, transparent: true, opacity: 0.72, depthWrite: false, side: THREE.DoubleSide }),
  };
}
