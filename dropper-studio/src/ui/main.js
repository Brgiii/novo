// The page: map, characters, race and video settings on the left, the live preview on the
// right. Opens with the demo map and two built-in characters already racing.
import { demoWorld } from "../demo.js";
import { loadMapFiles } from "../import/world.js";
import { findLevels } from "../import/detect.js";
import { readPacks, listCharacters, blockTextures, decodeImage } from "../import/packs.js";
import { prepareLevels, raceAndCamera, runSliced } from "../app/pipeline.js";
import { Stage } from "../render/stage.js";
import { buildCharacter, PRESETS, HUMANOID, humanoidFor, paintPreset } from "../render/character.js";
import { drawHud } from "../render/hud.js";
import { encodeVideo } from "../export/video.js";
import { renderSfx } from "../export/audio.js";

{
  const $ = (id) => document.getElementById(id);
  const COLORS = ["#ff5a5f", "#3fa7ff", "#ffd23f", "#4cd964", "#c77dff"];
  const SHOT_NAMES = { lineup: "Kamera: likovi na startu", chase: "Kamera: prati lidera", arrive: "Kamera: novi nivo", crash: "Kamera: pad (usporeno)", below: "Kamera: iz vode", winner: "Kamera: pobjednik", podium: "Kamera: kraj" };

  const state = {
    world: null,
    levelDefs: [],
    textures: null,
    models: PRESETS.map((p) => ({ key: "preset:" + p.key, label: p.name + " (ugrađen)", kind: "preset", preset: p })),
    racers: [
      { name: "Beba", color: COLORS[0], model: "preset:beba", scale: 1, fails: null },
      { name: "Baka", color: COLORS[1], model: "preset:baka", scale: 1, fails: null },
    ],
    order: [-1, -1],
    drama: 1,
    seed: 7,
    prepared: null,
    preparedKey: "",
    builtKey: "",
    result: null,
    frame: 0,
    playing: false,
    exportBlob: null,
  };

  const stage = new Stage($("view"));
  const hud = $("hud");
  const hudCtx = hud.getContext("2d");

  // --- small helpers ----------------------------------------------------------------
  const el = (tag, props = {}, ...kids) => {
    const e = document.createElement(tag);
    for (const [k, v] of Object.entries(props)) {
      if (k === "class") e.className = v;
      else if (k.startsWith("on")) e.addEventListener(k.slice(2), v);
      else if (k in e) e[k] = v;
      else e.setAttribute(k, v);
    }
    for (const k of kids) e.append(k);
    return e;
  };
  const setStatus = (id, text, err = false) => { const s = $(id); s.textContent = text; s.classList.toggle("err", err); };
  const progress = (id, f, text) => {
    const p = $(id);
    p.hidden = f === null;
    if (f === null) return;
    p.querySelector("i").style.width = Math.round(f * 100) + "%";
    p.querySelector("span").textContent = text ?? "";
  };
  const busy = (text) => { $("busy").hidden = !text; $("busy").querySelector("span").textContent = text ?? ""; };
  const fmt = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;
  const readFiles = async (fileList) => Promise.all([...fileList].map(async (f) => ({ name: f.name, path: f.webkitRelativePath || f.name, data: new Uint8Array(await f.arrayBuffer()) })));

  function wireDrop(labelId, inputId, onFiles) {
    const lab = $(labelId), inp = $(inputId);
    inp.addEventListener("change", async () => { if (inp.files.length) onFiles(await readFiles(inp.files)); inp.value = ""; });
    lab.addEventListener("dragover", (e) => { e.preventDefault(); lab.classList.add("over"); });
    lab.addEventListener("dragleave", () => lab.classList.remove("over"));
    lab.addEventListener("drop", async (e) => {
      e.preventDefault();
      lab.classList.remove("over");
      if (e.dataTransfer.files.length) onFiles(await readFiles(e.dataTransfer.files));
    });
  }

  // --- 1. map -----------------------------------------------------------------------
  function renderLevels() {
    const ol = $("levels");
    ol.replaceChildren();
    state.levelDefs.forEach((L, i) => {
      const inputs = ["x", "y", "z"].map((k) => el("input", {
        type: "number", step: k === "y" ? "1" : "0.5", value: String(Math.round(L.start[k] * 10) / 10), "aria-label": k.toUpperCase(),
        onchange: (e) => { const v = parseFloat(e.target.value); if (Number.isFinite(v)) { L.start[k] = v; L.end = null; L.yaw = undefined; invalidate(); } },
      }));
      const li = el("li", { class: L.on ? "" : "off" },
        el("input", { type: "checkbox", checked: L.on, "aria-label": "Uključi nivo", onchange: (e) => { L.on = e.target.checked; li.classList.toggle("off", !L.on); invalidate(); } }),
        el("div", {},
          el("div", { class: "name", textContent: `Nivo ${i + 1}` }),
          el("div", { class: "meta", textContent: `visina ${L.height ?? "?"} blokova · ${L.source === "teleport" ? "nađen preko komandnog bloka" : L.source === "manual" ? "dodan ručno" : L.source === "demo" ? "demo" : "nađen automatski"}` }),
          el("div", { class: "xyz" }, ...inputs)),
        el("div", { class: "mini" },
          el("button", { type: "button", textContent: "↑", title: "Gore", "aria-label": "Pomjeri gore", onclick: () => move(i, -1) }),
          el("button", { type: "button", textContent: "↓", title: "Dolje", "aria-label": "Pomjeri dolje", onclick: () => move(i, 1) })));
      ol.append(li);
    });
  }
  function move(i, d) {
    const j = i + d;
    if (j < 0 || j >= state.levelDefs.length) return;
    [state.levelDefs[i], state.levelDefs[j]] = [state.levelDefs[j], state.levelDefs[i]];
    renderLevels();
    invalidate();
  }
  const invalidate = () => { state.preparedKey = ""; setStatus("race-status", "Promijenio si nivoe: klikni „Napravi trku”."); };

  async function loadMap(files) {
    stop();
    busy("Učitavam mapu…");
    setStatus("map-status", "Učitavam…");
    await new Promise((r) => setTimeout(r, 30));
    try {
      const warnings = [];
      const world = loadMapFiles(files, (m) => warnings.push(m));
      setStatus("map-status", "Tražim nivoe…");
      const det = {};
      await runSliced(findLevels(world, det, (f) => busy(`Tražim nivoe… ${Math.round(f * 100)}%`)));
      state.world = world;
      state.levelDefs = det.levels.map((L) => ({ ...L, on: true }));
      state.preparedKey = "";
      state.builtKey = "";
      renderLevels();
      const name = world.name ? `„${world.name}”` : "Mapa";
      if (!det.levels.length) setStatus("map-status", `${name} je učitana, ali nisam našao nivoe sam. Dodaj ih ručno (koordinate mjesta skoka).`, true);
      else setStatus("map-status", `${name}: našao sam ${det.levels.length} ${det.levels.length === 1 ? "nivo" : "nivoa"}. Isključi one koje ne želiš i poredaj ih.${warnings.length ? " (Neki dijelovi svijeta nisu pročitani.)" : ""}`);
      busy(null);
      if (det.levels.length) await makeRace();
    } catch (e) {
      busy(null);
      setStatus("map-status", "Ne mogu pročitati mapu: " + e.message, true);
    }
  }
  wireDrop("drop-map", "f-map", loadMap);
  $("add-level").addEventListener("click", () => {
    const x = parseFloat($("add-x").value), y = parseFloat($("add-y").value), z = parseFloat($("add-z").value);
    if (![x, y, z].every(Number.isFinite)) { setStatus("map-status", "Upiši sve tri koordinate.", true); return; }
    state.levelDefs.push({ start: { x, y, z }, end: null, on: true, source: "manual", height: null });
    renderLevels();
    invalidate();
  });
  wireDrop("drop-tex", "f-tex", async (files) => {
    try {
      const packs = readPacks(files);
      const tex = blockTextures(packs);
      if (!tex) { $("tex-status").textContent = "U ovom packu nema blocks/terrain_texture.json."; return; }
      state.textures = tex;
      state.builtKey = "";
      $("tex-status").textContent = "Teksture učitane: " + packs.map((p) => p.name).join(", ");
      if (state.result) await buildScene();
    } catch (e) { $("tex-status").textContent = "Greška: " + e.message; }
  });

  // --- 2. characters ---------------------------------------------------------------------
  function renderRacers() {
    const box = $("racers");
    box.replaceChildren();
    $("char-count").textContent = `(${state.racers.length} od 5)`;
    state.racers.forEach((r, i) => {
      const modelSel = el("select", { "aria-label": "Model", onchange: (e) => { r.model = e.target.value; refreshCharacters(); } });
      for (const m of state.models) modelSel.append(el("option", { value: m.key, textContent: m.label, selected: m.key === r.model }));
      const failSel = el("select", { "aria-label": "Padovi", onchange: (e) => { r.fails = e.target.value === "" ? null : +e.target.value; setStatus("race-status", "Promijenio si padove: klikni „Napravi trku”."); } });
      failSel.append(el("option", { value: "", textContent: "Sam odluči", selected: r.fails == null }));
      for (let k = 0; k <= 6; k++) failSel.append(el("option", { value: String(k), textContent: k === 0 ? "Bez padova" : `${k} ${k === 1 ? "pad" : k < 5 ? "pada" : "padova"}`, selected: r.fails === k }));
      const scale = el("select", { "aria-label": "Veličina", onchange: (e) => { r.scale = +e.target.value; refreshCharacters(); } });
      for (const [v, t] of [[0.6, "Mali"], [0.8, "Manji"], [1, "Normalan"], [1.2, "Veći"], [1.5, "Veliki"]]) scale.append(el("option", { value: String(v), textContent: t, selected: r.scale === v }));
      const row = el("div", { class: "racer" },
        el("input", { type: "color", class: "sw", value: r.color, "aria-label": "Boja", oninput: (e) => { r.color = e.target.value; refreshCharacters(); renderPlaces(); } }),
        el("label", {}, "Ime", el("input", { type: "text", value: r.name, maxLength: 18, oninput: (e) => { r.name = e.target.value || `Lik ${i + 1}`; renderPlaces(); }, onchange: () => refreshCharacters() })),
        el("label", {}, "Model", modelSel),
        el("div", { class: "opts" },
          el("label", {}, "Padovi", failSel),
          el("label", {}, "Veličina", scale),
          el("button", { type: "button", class: "del", textContent: "✕", title: "Ukloni", "aria-label": "Ukloni lika", disabled: state.racers.length <= 2, onclick: () => removeRacer(i) })));
      box.append(row);
    });
    $("add-racer").disabled = state.racers.length >= 5;
    renderPlaces();
  }
  function addRacer() {
    if (state.racers.length >= 5) return;
    const used = new Set(state.racers.map((r) => r.model));
    const m = state.models.find((x) => !used.has(x.key)) ?? state.models[0];
    const i = state.racers.length;
    state.racers.push({ name: m.preset?.name ?? m.label.replace(/ \(.*\)$/, ""), color: COLORS[i % COLORS.length], model: m.key, scale: 1, fails: null });
    state.order.push(-1);
    renderRacers();
    setStatus("race-status", "Dodan lik: klikni „Napravi trku”.");
  }
  function removeRacer(i) {
    if (state.racers.length <= 2) return;
    state.racers.splice(i, 1);
    state.order = state.order.filter((_, k) => k < state.racers.length).map((v) => (v === i ? -1 : v > i ? v - 1 : v));
    renderRacers();
    setStatus("race-status", "Uklonjen lik: klikni „Napravi trku”.");
  }
  $("add-racer").addEventListener("click", addRacer);
  wireDrop("drop-chars", "f-chars", async (files) => {
    try {
      const pngs = files.filter((f) => /\.(png|tga)$/i.test(f.name));
      const packs = readPacks(files);
      const found = listCharacters(packs);
      let added = 0;
      for (const c of found) {
        const key = "pack:" + c.packName + ":" + c.id;
        if (state.models.some((m) => m.key === key)) continue;
        state.models.push({ key, label: `${c.name} (${c.packName})`, kind: "entity", geometry: c.geometry, texture: c.texture, scale: c.scale });
        added++;
      }
      // lone PNGs with no model: player skins
      if (!found.length) for (const p of pngs) {
        const key = "skin:" + p.name;
        if (state.models.some((m) => m.key === key)) continue;
        state.models.push({ key, label: p.name.replace(/\.(png|tga)$/i, "") + " (skin)", kind: "skin", texture: { path: p.name, data: p.data } });
        added++;
      }
      if (!added) { setStatus("chars-status", "U ovim fajlovima nisam našao likove (entitet + model + tekstura).", true); return; }
      setStatus("chars-status", `Dodano ${added} ${added === 1 ? "lik" : "likova"} u listu „Model”. Izaberi ih kod svakog lika.`);
      // the first new characters replace the built-in ones automatically
      const fresh = state.models.slice(-added);
      state.racers.forEach((r, i) => {
        if (i < fresh.length && r.model.startsWith("preset:")) { r.model = fresh[i].key; r.name = fresh[i].label.replace(/ \(.*\)$/, ""); }
      });
      renderRacers();
      await refreshCharacters();
    } catch (e) { setStatus("chars-status", "Greška: " + e.message, true); }
  });

  // --- 3. race ---------------------------------------------------------------------------
  function renderPlaces() {
    const ol = $("places");
    ol.replaceChildren();
    state.order.length = state.racers.length;
    for (let p = 0; p < state.racers.length; p++) {
      if (state.order[p] === undefined) state.order[p] = -1;
      const sel = el("select", { "aria-label": `${p + 1}. mjesto`, onchange: (e) => setPlace(p, +e.target.value) });
      sel.append(el("option", { value: "-1", textContent: "Nasumično", selected: state.order[p] === -1 }));
      state.racers.forEach((r, i) => sel.append(el("option", { value: String(i), textContent: r.name, selected: state.order[p] === i })));
      ol.append(el("li", {}, sel));
    }
  }
  function setPlace(p, who) {
    if (who >= 0) {
      const other = state.order.indexOf(who);
      if (other >= 0 && other !== p) state.order[other] = state.order[p];
    }
    state.order[p] = who;
    renderPlaces();
    setStatus("race-status", "Promijenio si poredak: klikni „Napravi trku”.");
  }
  $("drama").addEventListener("click", (e) => {
    const b = e.target.closest("button");
    if (!b) return;
    state.drama = +b.dataset.v;
    for (const x of $("drama").children) x.classList.toggle("on", x === b);
  });
  $("go").addEventListener("click", () => makeRace());
  $("reroll").addEventListener("click", () => { state.seed = Math.floor(Math.random() * 1e6); makeRace(); });

  function orderForPlanner() {
    // places the user fixed, in order; "random" places are left to the planner
    const fixed = [];
    let prefix = true;
    const out = [];
    for (const v of state.order) {
      if (v >= 0 && prefix) out.push(v);
      else prefix = false;
      if (v >= 0) fixed.push(v);
    }
    // later fixed places with random ones before them: fill the gaps with the unused racers
    if (fixed.length > out.length) {
      const free = state.racers.map((_, i) => i).filter((i) => !fixed.includes(i));
      for (let i = 0; i < free.length; i++) {
        const j = Math.floor(Math.random() * (i + 1));
        [free[i], free[j]] = [free[j], free[i]];
      }
      return state.order.map((v) => (v >= 0 ? v : free.shift()));
    }
    return out;
  }

  async function makeRace() {
    stop();
    const defs = state.levelDefs.filter((L) => L.on);
    if (!defs.length) { setStatus("race-status", "Uključi bar jedan nivo.", true); return; }
    $("go").disabled = true;
    $("reroll").disabled = true;
    state.exportBlob = null;
    $("save").hidden = true;
    try {
      const key = JSON.stringify(defs.map((d) => [d.start, d.end, d.yaw]));
      if (state.preparedKey !== key) {
        const out = {};
        busy("Čitam nivoe…");
        await runSliced(prepareLevels(state.world, defs, out, (f, t) => progress("race-progress", f * 0.2, t)));
        if (out.error) throw new Error(out.error);
        defs.forEach((d, i) => { d.end = out.levels[i].end; d.yaw = d.yaw ?? out.levels[i].yaw; d.height = Math.round(d.start.y - d.end.y); });
        state.prepared = out.levels;
        state.preparedKey = JSON.stringify(defs.map((d) => [d.start, d.end, d.yaw]));
        state.builtKey = "";
        renderLevels();
      }
      busy("Likovi traže put kroz nivoe…");
      const res = {};
      const fps = +$("fps").value;
      const opts = {
        racers: state.racers.length,
        order: orderForPlanner(),
        drama: state.drama,
        photoFinish: $("photo").checked,
        slowmo: $("slowmo").checked,
        fails: state.racers.map((r) => r.fails),
        seed: state.seed,
        fps,
      };
      await runSliced(raceAndCamera(state.prepared, opts, res, (f, t) => { progress("race-progress", 0.2 + f * 0.75, t); busy(t); }));
      if (res.error) throw new Error(res.error);
      state.result = { ...res, fps };
      await buildScene();
      progress("race-progress", null);
      busy(null);
      const win = state.racers[res.race.finish[0].racer].name;
      const crashes = res.race.events.filter((e) => e.type === "crash" || e.type === "hazard").length;
      setStatus("race-status", `Gotovo: pobjeđuje ${win}. Video traje ${fmt(res.camera.duration)}, ${crashes} ${crashes === 1 ? "pad" : "padova"}.${res.camera.duration > 60 ? " Duže je od 60 s: isključi neki nivo za Shorts." : ""}`);
      state.frame = 0;
      play();
    } catch (e) {
      busy(null);
      progress("race-progress", null);
      setStatus("race-status", e.message, true);
    } finally {
      $("go").disabled = false;
      $("reroll").disabled = false;
    }
  }

  // --- scene ---------------------------------------------------------------------------------
  async function buildScene() {
    const key = state.preparedKey + "|" + (state.textures ? "t" : "c");
    if (state.builtKey !== key) {
      busy("Crtam mapu…");
      await stage.buildLevels(state.world, state.prepared, state.textures, (f, t) => busy(`${t}… ${Math.round(f * 100)}%`));
      state.builtKey = key;
    }
    await refreshCharacters();
  }

  async function makeCharacter(r) {
    const m = state.models.find((x) => x.key === r.model) ?? state.models[0];
    let geo = HUMANOID, img = null, scale = r.scale;
    if (m.kind === "preset") { img = paintPreset(m.preset); scale *= m.preset.scale; }
    else if (m.kind === "skin") { img = await decodeImage(m.texture); geo = humanoidFor(img); }
    else { geo = m.geometry; img = m.texture ? await decodeImage(m.texture).catch(() => null) : null; scale *= m.scale ?? 1; }
    return buildCharacter(geo, img, { name: r.name, color: r.color, scale });
  }

  async function refreshCharacters() {
    if (!state.result) return;
    const chars = [];
    for (const r of state.racers.slice(0, state.result.race.racers)) {
      try { chars.push(await makeCharacter(r)); }
      catch { chars.push(buildCharacter(HUMANOID, paintPreset(PRESETS[0]), { name: r.name, color: r.color })); }
    }
    stage.setCharacters(chars);
    draw();
  }

  // --- preview -----------------------------------------------------------------------------
  function hudState(frame) {
    return {
      race: state.result.race, levels: state.prepared, frame,
      racers: state.racers.map((r) => ({ name: r.name, color: r.color })),
      opts: {
        countdown: $("o-countdown").checked, standings: $("o-standings").checked, level: $("o-level").checked,
        winner: $("o-winner").checked, goText: $("t-go").value, winnerText: $("t-win").value, levelText: $("t-level").value,
      },
    };
  }
  function sizePreview() {
    const scr = $("screen");
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const w = Math.max(180, Math.round(scr.clientWidth * dpr)), h = Math.round((w * 16) / 9);
    if ($("view").width !== w) { stage.setSize(w, h); hud.width = w; hud.height = h; }
  }
  function draw() {
    if (!state.result) return;
    sizePreview();
    const frames = state.result.camera.frames;
    const i = Math.max(0, Math.min(frames.length - 1, Math.floor(state.frame)));
    const f = frames[i];
    stage.render(state.result.race, f, { names: $("o-names").checked });
    drawHud(hudCtx, hud.width, hud.height, hudState(f));
    $("scrub").value = String(Math.round((i / Math.max(1, frames.length - 1)) * 1000));
    $("clock").textContent = `${fmt(i / state.result.fps)} / ${fmt(frames.length / state.result.fps)}`;
    $("shot").textContent = SHOT_NAMES[f.shot] ?? "";
  }
  let last = 0, raf = 0;
  function loop(ts) {
    if (!state.playing) return;
    const dt = last ? Math.min(0.1, (ts - last) / 1000) : 0;
    last = ts;
    state.frame += dt * state.result.fps;
    if (state.frame >= state.result.camera.frames.length) state.frame = 0;
    draw();
    raf = requestAnimationFrame(loop);
  }
  function play() { if (!state.result) return; state.playing = true; last = 0; $("play").textContent = "❚❚"; $("play").setAttribute("aria-label", "Pauza"); cancelAnimationFrame(raf); raf = requestAnimationFrame(loop); }
  function stop() { state.playing = false; cancelAnimationFrame(raf); $("play").textContent = "▶"; $("play").setAttribute("aria-label", "Pusti"); }
  $("play").addEventListener("click", () => (state.playing ? stop() : play()));
  $("scrub").addEventListener("input", (e) => {
    if (!state.result) return;
    stop();
    state.frame = (+e.target.value / 1000) * (state.result.camera.frames.length - 1);
    draw();
  });
  for (const id of ["o-names", "o-countdown", "o-standings", "o-level", "o-winner", "t-go", "t-win", "t-level"]) $(id).addEventListener("input", () => draw());
  $("fps").addEventListener("change", () => setStatus("exp-status", "Za novu brzinu sličica klikni „Napravi trku” pa izvezi."));
  new ResizeObserver(() => draw()).observe($("screen"));

  // --- 4. export -------------------------------------------------------------------------------
  let abort = null;
  $("export").addEventListener("click", async () => {
    if (!state.result) return;
    stop();
    const res = +$("res").value;
    const W = res === 720 ? 720 : 1080, H = res === 720 ? 1280 : 1920;
    const fps = state.result.fps;
    const frames = state.result.camera.frames;
    abort = new AbortController();
    $("export").disabled = true;
    $("cancel").hidden = false;
    $("save").hidden = true;
    state.exportBlob = null;
    setStatus("exp-status", "");
    const hudCanvas = new OffscreenCanvas(W, H);
    const hg = hudCanvas.getContext("2d");
    try {
      let audio = null;
      if ($("o-sound").checked) {
        progress("exp-progress", 0, "Pravim zvukove…");
        audio = await renderSfx(state.result.race, state.result.camera, fps, { countdown: $("o-countdown").checked });
      }
      stage.setSize(W, H);
      const names = $("o-names").checked;
      const t0 = performance.now();
      const out = await encodeVideo({
        frames: frames.length, width: W, height: H, fps, audio, signal: abort.signal,
        drawFrame: (i, g) => {
          const f = frames[i];
          stage.render(state.result.race, f, { names });
          g.drawImage(stage.canvas, 0, 0, W, H);
          drawHud(hg, W, H, hudState(f));
          g.drawImage(hudCanvas, 0, 0);
        },
        onProgress: (p, what) => {
          const el2 = (performance.now() - t0) / 1000;
          const eta = p > 0.02 ? Math.max(0, el2 / p - el2) : 0;
          progress("exp-progress", p, what === "video" ? `Video ${Math.round(p * 100)}%${eta ? ` · još oko ${fmt(eta)}` : ""}` : "Dodajem zvuk…");
        },
      });
      state.exportBlob = out.blob;
      progress("exp-progress", null);
      const mb = (out.blob.size / 1048576).toFixed(1);
      setStatus("exp-status", `Video je spreman (${mb} MB, ${W}×${H}, ${fps} fps${out.audioCodec ? ", sa zvukom" : ""}).${out.audioSkipped ? " Ovaj preglednik ne zna dodati zvuk u MP4, pa je video bez zvuka." : ""} Klikni „Sačuvaj video”.`);
      $("save").hidden = false;
    } catch (e) {
      progress("exp-progress", null);
      setStatus("exp-status", e.message, true);
    } finally {
      $("export").disabled = false;
      $("cancel").hidden = true;
      sizePreview();
      const scr = $("view");
      stage.setSize(scr.width, scr.height);
      draw();
    }
  });
  $("cancel").addEventListener("click", () => abort?.abort());

  let downloads;
  const getDownloads = async () => {
    if (downloads !== undefined) return downloads;
    try { downloads = window.claude?.use ? await window.claude.use("downloads") : null; } catch { downloads = null; }
    return downloads;
  };
  getDownloads();
  $("save").addEventListener("click", async () => {
    if (!state.exportBlob) return;
    const winner = state.racers[state.result.race.finish[0].racer].name.replace(/[^\p{L}\p{N}_-]+/gu, "_");
    const filename = `dropper_trka_${winner}.mp4`;
    const d = await getDownloads();
    if (d) {
      try {
        await d.save({ filename, data: state.exportBlob });
        setStatus("exp-status", "Video je sačuvan.");
      } catch (e) {
        const msg = {
          declined: "Čuvanje je otkazano.",
          rate_limited: "Pričekaj malo pa klikni „Sačuvaj video” ponovo.",
          host_unavailable: "Ova aplikacija ne može sačuvati fajl. Otvori program u pregledniku na računaru.",
        }[e?.code] ?? "Ne mogu sačuvati ovdje: " + (e?.message ?? e);
        setStatus("exp-status", msg, e?.code !== "declined" && e?.code !== "rate_limited");
      }
      return;
    }
    const url = URL.createObjectURL(state.exportBlob);
    const a = el("a", { href: url, download: filename });
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 60000);
    setStatus("exp-status", "Preuzimanje je pokrenuto. Ako se ništa ne desi, otvori program kao fajl (index.html) u Chrome-u ili Edge-u.");
  });

  // --- start: demo map, two built-in characters --------------------------------------------
  const demo = demoWorld();
  state.world = demo.world;
  state.levelDefs = demo.levels.map((L) => ({ ...L, on: true }));
  renderLevels();
  renderRacers();
  window.__studio = { state, stage, makeRace, loadMap };
  makeRace();
}
