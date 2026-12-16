// The 3D scene: level meshes, characters, particles and the camera, drawn for any moment
// of the camera path. The same code draws the preview and the exported video.
import * as THREE from "three";
import { meshRegion, levelMaterials, blockLooks } from "./mesher.js";
import { buildAtlas } from "./atlas.js";
import { racerAt } from "../core/director.js";
import { MODE } from "../core/race.js";
import { makeRng } from "../core/rng.js";

export class Stage {
  constructor(canvas) {
    this.canvas = canvas;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true, powerPreference: "high-performance" });
    this.renderer.setPixelRatio(1);
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color("#8fb8ff");
    this.scene.fog = new THREE.Fog("#8fb8ff", 60, 140);
    this.camera = new THREE.PerspectiveCamera(72, 9 / 16, 0.05, 400);
    this.levelGroup = new THREE.Group();
    this.scene.add(this.levelGroup);
    this.charGroup = new THREE.Group();
    this.scene.add(this.charGroup);
    this.characters = [];
    this.fx = new Particles(this.scene);
    this.materials = null;
  }

  setSize(w, h) {
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  clearLevels() {
    for (const m of [...this.levelGroup.children]) { m.geometry.dispose(); this.levelGroup.remove(m); }
    if (this.materials) { for (const v of Object.values(this.materials)) v.dispose?.(); this.materials = null; }
  }

  /** world: VoxelWorld, levels: prepared levels (with .box), textures: blockTextures() or null */
  async buildLevels(world, levels, textures, progress = () => {}) {
    this.clearLevels();
    const { looks, tiles } = blockLooks(world, textures);
    progress(0.05, "Teksture blokova");
    // only tiles of blocks that appear in the levels
    const used = new Set();
    for (const L of levels) {
      const b = L.box;
      for (let y = b.y0; y <= b.y1; y++) for (let z = b.z0; z <= b.z1; z++) for (let x = b.x0; x <= b.x1; x++) used.add(world.get(x, y, z));
    }
    const need = new Map();
    for (const id of used) for (const k of Object.values(looks[id]?.faces ?? {})) need.set(k, tiles.get(k));
    for (const [k, t] of tiles) if (t.pattern === "water") need.set(k, t);
    const atlas = await buildAtlas(need, (f) => progress(0.05 + f * 0.25, "Teksture blokova"));
    this.materials = levelMaterials(atlas);
    let i = 0;
    for (const L of levels) {
      const out = {};
      const gen = meshRegion(world, L.box, looks, atlas, out);
      let r = gen.next();
      let n = 0;
      while (!r.done) {
        r = gen.next();
        if ((++n & 31) === 0) await new Promise((ok) => setTimeout(ok, 0));
      }
      for (const kind of ["solid", "cutout", "translucent", "water"]) {
        if (!out[kind]) continue;
        const m = new THREE.Mesh(out[kind], this.materials[kind]);
        m.renderOrder = kind === "water" ? 2 : kind === "translucent" ? 1 : 0;
        m.frustumCulled = true;
        this.levelGroup.add(m);
      }
      progress(0.3 + (0.7 * ++i) / levels.length, `Crtam nivo ${i}`);
    }
  }

  setCharacters(chars) {
    for (const c of this.characters) this.charGroup.remove(c.root);
    this.characters = chars;
    for (const c of chars) this.charGroup.add(c.root);
  }

  /** draw one frame of the camera path */
  render(race, camFrame, opts = {}) {
    const t = camFrame.t;
    for (let r = 0; r < this.characters.length && r < race.racers; r++) {
      const s = racerAt(race, r, t);
      const place = race.finish.find((f) => f.racer === r)?.place ?? 0;
      const ch = this.characters[r];
      // racers who have finished turn to the camera
      if (s.mode === MODE.DONE) s.yaw = (Math.atan2(-(camFrame.cam[0] - s.x), camFrame.cam[2] - s.z) * 180) / Math.PI;
      ch.pose({ ...s, t, place });
      // name tags fade out when the camera looks down on the head or is very close,
      // where the tag would cover the face
      let show = opts.names !== false && s.mode !== MODE.DEAD;
      if (show && ch.tag) {
        const cam = camFrame.cam;
        const dx = cam[0] - s.x, dy = cam[1] - (ch.root.position.y + ch.height), dz = cam[2] - s.z;
        const d = Math.hypot(dx, dy, dz);
        const elev = Math.asin(Math.max(-1, Math.min(1, dy / Math.max(1e-6, d))));
        const a = Math.min(1, Math.max(0, (1.05 - elev) / 0.25)) * Math.min(1, Math.max(0, (d - 1.4) / 0.8));
        ch.tag.material.opacity = a;
        show = a > 0.02;
      }
      ch.showTag(show);
    }
    this.fx.update(race, t);
    const c = this.camera;
    c.position.set(...camFrame.cam);
    c.fov = camFrame.fov;
    c.updateProjectionMatrix();
    c.lookAt(...camFrame.look);
    if (this.materials?.texture) {
      // gentle water shimmer
      this.materials.water.opacity = 0.7 + Math.sin(t * 0.15) * 0.03;
    }
    this.renderer.render(this.scene, c);
  }
}

// Splashes, smoke puffs and sparkles, worked out from the race events for any time, so
// scrubbing back and forth always shows the same thing.
class Particles {
  constructor(scene) {
    const max = 900;
    this.mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.9, depthWrite: false }), max);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.setColorAt(0, new THREE.Color());
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 3;
    scene.add(this.mesh);
    this.max = max;
    this.m = new THREE.Matrix4();
    this.q = new THREE.Quaternion();
    this.col = new THREE.Color();
    this.cache = new Map();
  }

  spec(e, i) {
    const key = e.t * 1000 + i;
    let s = this.cache.get(key);
    if (s) return s;
    const rng = makeRng(e.t * 31 + (e.racer ?? 0) * 7 + i * 1013);
    const kind = e.type;
    const n = kind === "splash" || kind === "finish" ? 46 : kind === "crash" || kind === "hazard" ? 30 : 14;
    const parts = [];
    for (let k = 0; k < n; k++) {
      const a = rng() * Math.PI * 2;
      const sp = rng();
      if (kind === "splash" || kind === "finish") parts.push({ v: [Math.cos(a) * (0.05 + sp * 0.12), 0.22 + rng() * 0.3, Math.sin(a) * (0.05 + sp * 0.12)], g: 0.04, size: 0.09 + rng() * 0.08, col: rng() < 0.5 ? "#ffffff" : "#9fd4ff", life: 18 + rng() * 10 });
      else if (kind === "crash") parts.push({ v: [Math.cos(a) * 0.05 * sp, 0.03 + rng() * 0.05, Math.sin(a) * 0.05 * sp], g: -0.002, size: 0.18 + rng() * 0.15, col: rng() < 0.6 ? "#e8e8e8" : "#9a9a9a", life: 22 + rng() * 12, delay: 18, rise: 0.4 + rng() * 0.8 });
      else if (kind === "hazard") parts.push({ v: [Math.cos(a) * 0.06 * sp, 0.08 + rng() * 0.08, Math.sin(a) * 0.06 * sp], g: 0.004, size: 0.12 + rng() * 0.1, col: rng() < 0.6 ? "#ff8a1c" : "#3a3a3a", life: 20 + rng() * 10 });
      else parts.push({ v: [Math.cos(a) * 0.04, 0.05 + rng() * 0.06, Math.sin(a) * 0.04], g: 0, size: 0.08 + rng() * 0.05, col: "#fff6a8", life: 14 + rng() * 6, rise: rng() * 1.6 });
    }
    s = parts;
    this.cache.set(key, s);
    return s;
  }

  update(race, t) {
    let n = 0;
    for (let i = 0; i < race.events.length && n < this.max; i++) {
      const e = race.events[i];
      if (!["splash", "finish", "crash", "hazard", "respawn"].includes(e.type)) continue;
      const age0 = t - e.t;
      if (age0 < 0 || age0 > 60) continue;
      let at;
      if (e.type === "respawn" || e.type === "finish") {
        const p = racerAt(race, e.racer, e.type === "finish" ? e.t + 8 : e.t);
        at = [p.x, p.y + (e.type === "respawn" ? 0.2 : 0.3), p.z];
      } else at = [e.x, e.y + (e.type === "splash" ? 0.05 : 0.4), e.z];
      for (const p of this.spec(e, i)) {
        const age = age0 - (p.delay ?? 0);
        if (age < 0 || age > p.life || n >= this.max) continue;
        const x = at[0] + p.v[0] * age;
        const y = at[1] + (p.rise ?? 0) + p.v[1] * age - 0.5 * p.g * age * age;
        const z = at[2] + p.v[2] * age;
        const sz = p.size * (1 - (age / p.life) * 0.6);
        this.m.compose(new THREE.Vector3(x, y, z), this.q, new THREE.Vector3(sz, sz, sz));
        this.mesh.setMatrixAt(n, this.m);
        this.mesh.setColorAt(n, this.col.set(p.col));
        n++;
      }
    }
    this.mesh.count = n;
    this.mesh.instanceMatrix.needsUpdate = true;
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
  }
}
