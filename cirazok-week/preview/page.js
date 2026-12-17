// Preview of the Cirazok dancers: Bedrock geometry + animations rendered with three.js,
// so the choreography can be checked without opening Minecraft.
import * as THREE from "three";
import { buildCharacter } from "../../dropper-studio/src/render/character.js";

const DEG = Math.PI / 180;
let renderer, scene, camera;
const actors = [];

async function loadImage(url) {
  const img = new Image();
  img.src = url;
  await img.decode();
  const c = document.createElement("canvas");
  c.width = img.width; c.height = img.height;
  const g = c.getContext("2d");
  g.drawImage(img, 0, 0);
  return g.getImageData(0, 0, img.width, img.height);
}

function sample(keys, t) {
  // keys: [[time, [x,y,z]], ...] sorted; linear between neighbours, loops are handled by the caller
  if (t <= keys[0][0]) return keys[0][1];
  for (let i = 1; i < keys.length; i++) {
    if (t <= keys[i][0]) {
      const [t0, a] = keys[i - 1], [t1, b] = keys[i];
      const k = (t - t0) / (t1 - t0 || 1);
      return [0, 1, 2].map((j) => a[j] + (b[j] - a[j]) * k);
    }
  }
  return keys[keys.length - 1][1];
}

function prep(anim) {
  const out = {};
  for (const [bone, chans] of Object.entries(anim.bones ?? {})) {
    out[bone] = {};
    for (const [ch, keys] of Object.entries(chans)) {
      if (typeof keys === "number") { out[bone][ch] = [[0, [keys, keys, keys]]]; continue; }
      if (Array.isArray(keys)) { out[bone][ch] = [[0, keys.map((v) => (typeof v === "number" ? v : 1))]]; continue; }
      out[bone][ch] = Object.entries(keys).map(([t, v]) => [parseFloat(t), v.post ?? v]).sort((a, b) => a[0] - b[0]);
    }
  }
  return { len: anim.animation_length, loop: anim.loop === true, bones: out };
}

window.setup = async ({ chars, width, height, cam, sky }) => {
  renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
  renderer.setSize(width, height);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  document.body.appendChild(renderer.domElement);
  scene = new THREE.Scene();
  scene.background = new THREE.Color(sky ?? "#2a2140");
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(40, 40), new THREE.MeshBasicMaterial({ color: "#7a5230" }));
  floor.rotation.x = -Math.PI / 2;
  scene.add(floor);
  const grid = new THREE.GridHelper(40, 40, "#5d3d22", "#5d3d22");
  grid.position.y = 0.002;
  scene.add(grid);
  const wall = new THREE.Mesh(new THREE.PlaneGeometry(40, 20), new THREE.MeshBasicMaterial({ color: "#8f2a2a" }));
  wall.position.set(0, 10, 4);
  wall.rotation.y = Math.PI;
  scene.add(wall);
  camera = new THREE.PerspectiveCamera(cam.fov ?? 70, width / height, 0.05, 100);
  camera.position.set(...cam.pos);
  camera.lookAt(new THREE.Vector3(...cam.look));
  for (const c of chars) {
    const img = await loadImage(c.texture);
    const ch = buildCharacter({ tw: c.geo.description?.texture_width ?? 128, th: c.geo.description?.texture_height ?? 128, bones: c.geo.bones }, img, {});
    ch.root.position.set(...c.at);
    scene.add(ch.root);
    const bones = {};
    ch.model.traverse((o) => { if (o.userData.bind) bones[o.name] = { o, bind: o.userData.bind.clone(), pos: o.position.clone() }; });
    if (bones.hat) bones.hat.o.visible = !!c.hat;
    actors.push({ ch, bones, anim: prep(c.anim), offset: c.offset ?? 0 });
  }
};

window.frame = (t) => {
  for (const a of actors) {
    let at = t - a.offset;
    if (at < 0) at = 0;
    if (a.anim.loop) at = at % a.anim.len; else at = Math.min(at, a.anim.len);
    for (const [name, b] of Object.entries(a.bones)) {
      const ch = a.anim.bones[name];
      const r = ch?.rotation ? sample(ch.rotation, at) : [0, 0, 0];
      const p = ch?.position ? sample(ch.position, at) : [0, 0, 0];
      b.o.rotation.set(b.bind.x - r[0] * DEG, b.bind.y - r[1] * DEG, b.bind.z + r[2] * DEG);
      b.o.position.set(b.pos.x - p[0], b.pos.y + p[1], b.pos.z + p[2]);
      const sc = ch?.scale ? sample(ch.scale, at) : [1, 1, 1];
      b.o.scale.set(sc[0], sc[1], sc[2]);
    }
  }
  renderer.render(scene, camera);
  return renderer.domElement.toDataURL("image/jpeg", 0.85);
};
