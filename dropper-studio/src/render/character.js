// Characters: Bedrock entity geometry (from the user's addon) or a built-in figure, as a
// three.js model with bones, posed every frame for standing, walking, falling, crashing,
// swimming and celebrating.
import * as THREE from "three";
import { MODE } from "../core/race.js";

const DEG = Math.PI / 180;
// which corner of the texture rect goes where, per face (x already mirrored, model faces -z)
const FACE_DEF = {
  north: { n: [0, 0, -1], shade: 0.8 },
  south: { n: [0, 0, 1], shade: 0.8 },
  east: { n: [1, 0, 0], shade: 0.62 },
  west: { n: [-1, 0, 0], shade: 0.62 },
  up: { n: [0, 1, 0], shade: 1 },
  down: { n: [0, -1, 0], shade: 0.5 },
};

// four corners of a box face as [x,y,z] and their (fu, fv) position in the uv rect
function faceCorners(face, a, b) {
  const [x0, y0, z0] = a, [x1, y1, z1] = b;
  switch (face) {
    case "north": return [[x1, y1, z0, 0, 0], [x0, y1, z0, 1, 0], [x0, y0, z0, 1, 1], [x1, y0, z0, 0, 1]];
    case "south": return [[x0, y1, z1, 0, 0], [x1, y1, z1, 1, 0], [x1, y0, z1, 1, 1], [x0, y0, z1, 0, 1]];
    case "east": return [[x1, y1, z1, 0, 0], [x1, y1, z0, 1, 0], [x1, y0, z0, 1, 1], [x1, y0, z1, 0, 1]];
    case "west": return [[x0, y1, z0, 0, 0], [x0, y1, z1, 1, 0], [x0, y0, z1, 1, 1], [x0, y0, z0, 0, 1]];
    case "up": return [[x0, y1, z0, 0, 0], [x1, y1, z0, 1, 0], [x1, y1, z1, 1, 1], [x0, y1, z1, 0, 1]];
    default: return [[x0, y0, z0, 0, 0], [x1, y0, z0, 1, 0], [x1, y0, z1, 1, 1], [x0, y0, z1, 0, 1]];
  }
}

// box-uv layout of a cube (Blockbench's rules for Bedrock)
function boxUv(u, v, w, h, d, mirror) {
  const f = {
    east: { from: [u, v + d], size: [d, h] },
    west: { from: [u + d + w, v + d], size: [d, h] },
    up: { from: [u + d + w, v + d], size: [-w, -d] },
    down: { from: [u + d + w * 2, v], size: [-w, d] },
    south: { from: [u + d * 2 + w, v + d], size: [w, h] },
    north: { from: [u + d, v + d], size: [w, h] },
  };
  if (mirror) {
    for (const k in f) { f[k].from[0] += f[k].size[0]; f[k].size[0] *= -1; }
    [f.east, f.west] = [f.west, f.east];
  }
  return f;
}

function cubeGeometry(cube, tw, th, boneMirror, inflateBone) {
  const [ox, oy, oz] = cube.origin ?? [0, 0, 0];
  const [w, h, d] = cube.size ?? [1, 1, 1];
  const inf = cube.inflate ?? inflateBone ?? 0;
  // mirror x: the file's x points the other way
  const a = [-(ox + w) - inf, oy - inf, oz - inf];
  const b = [-ox + inf, oy + h + inf, oz + d + inf];
  let faces;
  if (Array.isArray(cube.uv) || cube.uv === undefined) {
    const [u, v] = cube.uv ?? [0, 0];
    faces = boxUv(u, v, Math.floor(w), Math.floor(h), Math.floor(d), cube.mirror ?? boneMirror ?? false);
  } else {
    faces = {};
    for (const k of Object.keys(FACE_DEF)) {
      const e = cube.uv[k];
      if (e && e.uv) faces[k] = { from: e.uv, size: e.uv_size ?? [w, h] };
    }
  }
  const pos = [], uv = [], col = [], idx = [];
  for (const [name, def] of Object.entries(FACE_DEF)) {
    const fr = faces[name];
    if (!fr) continue;
    const base = pos.length / 3;
    for (const [x, y, z, fu, fv] of faceCorners(name, a, b)) {
      pos.push(x, y, z);
      uv.push((fr.from[0] + fr.size[0] * fu) / tw, (fr.from[1] + fr.size[1] * fv) / th);
      col.push(def.shade, def.shade, def.shade);
    }
    idx.push(base, base + 2, base + 1, base, base + 3, base + 2);
  }
  return { pos, uv, col, idx };
}

/**
 * geo: { tw, th, bones }, image: { width, height, data } or null.
 * Returns a Character with .root (Object3D) to add to the scene.
 */
export function buildCharacter(geo, image, opts = {}) {
  let texture = null;
  if (image) {
    texture = new THREE.DataTexture(new Uint8Array(image.data.buffer, image.data.byteOffset, image.data.byteLength), image.width, image.height, THREE.RGBAFormat);
    texture.magFilter = THREE.NearestFilter;
    texture.minFilter = THREE.NearestFilter;
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.flipY = false;
    texture.needsUpdate = true;
  }
  const material = new THREE.MeshBasicMaterial({ map: texture, color: texture ? 0xffffff : 0xcc8866, vertexColors: true, alphaTest: 0.1, side: THREE.DoubleSide });
  const model = new THREE.Group();
  const byName = new Map();
  const tw = geo.tw || 64, th = geo.th || 64;
  for (const bone of geo.bones) {
    const o = new THREE.Group();
    o.name = bone.name;
    o.userData.pivot = bone.pivot ?? [0, 0, 0];
    const r = bone.rotation ?? [0, 0, 0];
    o.rotation.order = "ZYX";
    o.rotation.set(-r[0] * DEG, -r[1] * DEG, r[2] * DEG);
    o.userData.bind = o.rotation.clone();
    byName.set(bone.name, { obj: o, bone });
  }
  let minY = Infinity, maxY = -Infinity;
  for (const { obj, bone } of byName.values()) {
    const p = obj.userData.pivot;
    const parent = bone.parent && byName.get(bone.parent);
    const pp = parent ? parent.obj.userData.pivot : [0, 0, 0];
    obj.position.set(-(p[0] - pp[0]), p[1] - pp[1], p[2] - pp[2]);
    (parent ? parent.obj : model).add(obj);
    for (const cube of bone.cubes ?? []) {
      const g = cubeGeometry(cube, tw, th, bone.mirror, bone.inflate);
      const geom = new THREE.BufferGeometry();
      geom.setAttribute("position", new THREE.Float32BufferAttribute(g.pos, 3));
      geom.setAttribute("uv", new THREE.Float32BufferAttribute(g.uv, 2));
      geom.setAttribute("color", new THREE.Float32BufferAttribute(g.col, 3));
      geom.setIndex(g.idx);
      const mesh = new THREE.Mesh(geom, material);
      // cube vertices are in model space: shift them into the bone's space
      if (cube.rotation) {
        const cp = cube.pivot ?? [0, 0, 0];
        const holder = new THREE.Group();
        holder.position.set(-cp[0] + p[0], cp[1] - p[1], cp[2] - p[2]);
        holder.rotation.order = "ZYX";
        holder.rotation.set(-cube.rotation[0] * DEG, -cube.rotation[1] * DEG, cube.rotation[2] * DEG);
        mesh.position.set(cp[0], -cp[1], -cp[2]);
        holder.add(mesh);
        obj.add(holder);
      } else {
        mesh.position.set(p[0], -p[1], -p[2]);
        obj.add(mesh);
      }
      const oy = cube.origin?.[1] ?? 0, h = cube.size?.[1] ?? 0;
      minY = Math.min(minY, oy);
      maxY = Math.max(maxY, oy + h);
    }
  }
  if (!Number.isFinite(minY)) { minY = 0; maxY = 32; }
  return new Character(model, material, byName, { height: maxY / 16, ...opts });
}

const find = (map, re) => {
  for (const [name, v] of map) if (re.test(name)) return v.obj;
  return null;
};

export class Character {
  constructor(model, material, bones, opts) {
    this.model = model;
    this.material = material;
    this.scale = opts.scale ?? 1;
    this.height = opts.height * this.scale;
    this.root = new THREE.Group();
    this.body = new THREE.Group(); // turns the model to face its yaw, tips over on crashes
    this.body.add(model);
    model.scale.setScalar(this.scale / 16);
    this.root.add(this.body);
    this.parts = {
      head: find(bones, /^head$/i) ?? find(bones, /head/i),
      body: find(bones, /^(body|torso|chest|waist)$/i),
      armR: find(bones, /^(right_?arm|arm_?right|rightarm|r_?arm|armr)$/i) ?? find(bones, /right.*arm|arm.*right/i),
      armL: find(bones, /^(left_?arm|arm_?left|leftarm|l_?arm|arml)$/i) ?? find(bones, /left.*arm|arm.*left/i),
      legR: find(bones, /^(right_?leg|leg_?right|rightleg|r_?leg|legr)$/i) ?? find(bones, /right.*leg|leg.*right/i),
      legL: find(bones, /^(left_?leg|leg_?left|leftleg|l_?leg|legl)$/i) ?? find(bones, /left.*leg|leg.*left/i),
    };
    this.tag = null;
    if (opts.name) this.setName(opts.name, opts.color);
  }

  setName(text, color = "#ffffff") {
    if (this.tag) { this.root.remove(this.tag); this.tag.material.map.dispose(); }
    const c = document.createElement("canvas");
    const g = c.getContext("2d");
    const font = "600 44px 'Pixelify Sans', 'Trebuchet MS', sans-serif";
    g.font = font;
    const w = Math.ceil(g.measureText(text).width) + 36;
    c.width = w; c.height = 64;
    g.font = font;
    g.fillStyle = "rgba(0,0,0,0.45)";
    g.fillRect(0, 0, w, 64);
    g.fillStyle = color;
    g.textBaseline = "middle";
    g.fillText(text, 18, 34);
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.minFilter = THREE.LinearFilter;
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthTest: false, transparent: true }));
    sp.renderOrder = 10;
    const hgt = 0.3;
    sp.scale.set((hgt * w) / 64, hgt, 1);
    sp.position.y = this.height + 0.38;
    this.tag = sp;
    this.root.add(sp);
  }

  showTag(v) { if (this.tag) this.tag.visible = v; }

  /**
   * Pose for one moment. s: { x, y, z, yaw, mode, since (ticks, fractional), vy, speed,
   * place, t (global ticks) }
   */
  pose(s) {
    this.root.position.set(s.x, s.y, s.z);
    this.body.rotation.set(0, Math.PI - s.yaw * DEG, 0);
    this.root.visible = true;
    this.material.color.setRGB(1, 1, 1);
    const P = this.parts;
    const t = s.t;
    const set = (o, x = 0, y = 0, z = 0) => {
      if (!o) return;
      const b = o.userData.bind;
      o.rotation.set(b.x + x, b.y + y, b.z + z);
    };
    let arm = 0, armSpread = 0, leg = 0, head = 0, armSwing = 0, legSwing = 0;
    this.body.position.set(0, 0, 0);
    this.model.rotation.set(0, 0, 0);
    switch (s.mode) {
      case MODE.STAND:
        armSwing = Math.sin(t * 0.08) * 0.05;
        head = Math.sin(t * 0.05) * 0.08;
        break;
      case MODE.WALK: {
        const ph = t * 0.65;
        legSwing = Math.sin(ph) * 0.7;
        armSwing = -Math.sin(ph) * 0.6;
        break;
      }
      case MODE.AIR: {
        // arms go up as the fall gets faster, legs and arms flail
        const fall = Math.min(1, Math.max(0, -s.vy / 1.5));
        const fl = Math.sin(t * 0.9);
        arm = (0.6 + fall * 2.1) + fl * 0.25 * fall;
        armSpread = 0.35 + fall * 0.35;
        legSwing = Math.sin(t * 0.8) * (0.25 + fall * 0.35);
        head = -0.35 - fall * 0.4;
        if (s.vy > 0) { arm = 2.4; armSpread = 0.2; head = 0.1; legSwing = 0.3; }
        break;
      }
      case MODE.DEAD: {
        // the game's death: fall over sideways, turn red, then a puff of smoke
        const k = Math.min(1, s.since / 8);
        this.model.rotation.z = (k * k) * Math.PI / 2;
        this.material.color.setRGB(1, 0.42, 0.42);
        if (s.since > 18) this.root.visible = false;
        break;
      }
      case MODE.WATER:
      case MODE.DONE: {
        const win = s.mode === MODE.DONE && s.place === 1;
        // s.y is the water surface: float with head and shoulders out (the winner higher)
        this.root.position.y = s.y - this.height * (win ? 0.4 : 0.56);
        if (win) {
          arm = 2.8 + Math.sin(t * 0.5) * 0.25;
          armSpread = 0.3 + Math.sin(t * 0.5) * 0.2;
          head = 0.25;
          this.body.position.y = Math.max(0, Math.sin(t * 0.35)) * 0.25;
        } else {
          const ph = t * 0.4;
          arm = 1.2 + Math.sin(ph) * 0.5;
          armSpread = 0.6;
          legSwing = Math.sin(ph * 1.3) * 0.3;
        }
        break;
      }
    }
    set(P.head, head);
    set(P.armR, arm + armSwing, 0, armSpread);
    set(P.armL, arm - armSwing, 0, -armSpread);
    set(P.legR, leg + legSwing);
    set(P.legL, leg - legSwing);
    if (this.tag) this.tag.position.y = this.height + 0.38 + this.body.position.y;
  }
}

// --- built-in figures (original, generic) -------------------------------------------------

export const HUMANOID = {
  tw: 64, th: 64,
  bones: [
    { name: "root", pivot: [0, 0, 0] },
    { name: "body", parent: "root", pivot: [0, 24, 0], cubes: [{ origin: [-4, 12, -2], size: [8, 12, 4], uv: [16, 16] }] },
    { name: "head", parent: "body", pivot: [0, 24, 0], cubes: [{ origin: [-4, 24, -4], size: [8, 8, 8], uv: [0, 0] }, { origin: [-4, 24, -4], size: [8, 8, 8], uv: [32, 0], inflate: 0.5 }] },
    { name: "rightArm", parent: "body", pivot: [-5, 22, 0], cubes: [{ origin: [-8, 12, -2], size: [4, 12, 4], uv: [40, 16] }] },
    { name: "leftArm", parent: "body", pivot: [5, 22, 0], cubes: [{ origin: [4, 12, -2], size: [4, 12, 4], uv: [32, 48] }] },
    { name: "rightLeg", parent: "root", pivot: [-1.9, 12, 0], cubes: [{ origin: [-3.9, 0, -2], size: [4, 12, 4], uv: [0, 16] }] },
    { name: "leftLeg", parent: "root", pivot: [1.9, 12, 0], cubes: [{ origin: [-0.1, 0, -2], size: [4, 12, 4], uv: [16, 48] }] },
  ],
};

// a 64x32 skin (old format) has no separate left limbs: reuse the right ones
export function humanoidFor(image) {
  if (image && image.height === image.width / 2) {
    const g = JSON.parse(JSON.stringify(HUMANOID));
    g.th = 32;
    for (const b of g.bones) {
      if (b.name === "leftArm") b.cubes[0] = { ...b.cubes[0], uv: [40, 16], mirror: true };
      if (b.name === "leftLeg") b.cubes[0] = { ...b.cubes[0], uv: [0, 16], mirror: true };
    }
    return g;
  }
  return HUMANOID;
}

export const PRESETS = [
  { key: "beba", name: "Beba", skin: "#f2c6a0", shirt: "#5ab0f0", pants: "#5ab0f0", hair: "#e9c46a", scale: 0.72, extra: "bald" },
  { key: "baka", name: "Baka", skin: "#e8b796", shirt: "#8e5aa8", pants: "#4b4b5e", hair: "#d9d9d9", scale: 0.95, extra: "glasses" },
  { key: "deda", name: "Deda", skin: "#d9a07c", shirt: "#3c7a54", pants: "#5b4636", hair: "#bdbdbd", scale: 1, extra: "mustache" },
  { key: "robot", name: "Robot", skin: "#b7c0c7", shirt: "#7a8691", pants: "#59636c", hair: "#59636c", scale: 1, extra: "visor" },
  { key: "zabac", name: "Žabac", skin: "#68b34a", shirt: "#f2c14e", pants: "#3e7a2f", hair: "#68b34a", scale: 0.9, extra: "frog" },
];

// paints a 64x64 skin for a preset (simple shapes, original look)
export function paintPreset(p) {
  const c = new OffscreenCanvas(64, 64);
  const g = c.getContext("2d");
  const rect = (col, x, y, w, h) => { g.fillStyle = col; g.fillRect(x, y, w, h); };
  const noise = (x, y, w, h, a = 0.08) => {
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) if (((i * 7 + j * 13 + x) % 5) === 0) { g.fillStyle = `rgba(0,0,0,${a})`; g.fillRect(x + i, y + j, 1, 1); }
  };
  // head: top, bottom, sides, front, back
  rect(p.hair, 8, 0, 8, 8); rect(p.skin, 16, 0, 8, 8);
  rect(p.skin, 0, 8, 32, 8);
  rect(p.hair, 0, 8, 32, 2); rect(p.hair, 24, 8, 8, 6); rect(p.hair, 0, 8, 2, 5); rect(p.hair, 22, 8, 2, 5);
  if (p.extra === "bald") { rect(p.skin, 0, 8, 32, 2); rect(p.skin, 24, 8, 8, 8); rect(p.skin, 8, 0, 8, 8); rect(p.hair, 11, 2, 2, 2); }
  // face (front is x 8..16, y 8..16)
  rect("#ffffff", 9, 11, 2, 2); rect("#ffffff", 13, 11, 2, 2);
  rect("#2b2b2b", 10, 11, 1, 2); rect("#2b2b2b", 13, 11, 1, 2);
  rect("#b5655a", 11, 14, 2, 1);
  if (p.extra === "glasses") { rect("#2b2b2b", 9, 10, 6, 1); rect("#2b2b2b", 11, 11, 2, 1); }
  if (p.extra === "mustache") rect(p.hair, 10, 13, 4, 1);
  if (p.extra === "visor") { rect("#1c2a36", 9, 10, 6, 3); rect("#55e0ff", 10, 11, 4, 1); rect(p.skin, 11, 14, 2, 1); }
  if (p.extra === "frog") { rect("#ffffff", 8, 9, 3, 3); rect("#ffffff", 13, 9, 3, 3); rect("#2b2b2b", 9, 10, 1, 1); rect("#2b2b2b", 14, 10, 1, 1); rect("#2f5e22", 9, 14, 6, 1); }
  // hat layer stays empty (transparent)
  // body + arms + legs
  rect(p.shirt, 16, 16, 24, 16); noise(16, 16, 24, 16);
  rect(p.skin, 40, 16, 16, 16); rect(p.shirt, 40, 16, 16, 6); rect(p.skin, 44, 16, 4, 4);
  rect(p.skin, 32, 48, 16, 16); rect(p.shirt, 32, 48, 16, 6); rect(p.skin, 36, 48, 4, 4);
  rect(p.pants, 0, 16, 16, 16); rect(p.pants, 16, 48, 16, 16);
  rect("#3a2a20", 0, 28, 16, 4); rect("#3a2a20", 16, 60, 16, 4);
  if (p.extra === "frog") { rect(p.skin, 0, 16, 16, 16); rect(p.skin, 16, 48, 16, 16); }
  const img = g.getImageData(0, 0, 64, 64);
  return { width: 64, height: 64, data: img.data };
}
