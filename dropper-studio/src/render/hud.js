// Text on top of the video: countdown, level, standings and the winner. Drawn on a 2D
// canvas at any size; positions keep clear of the YouTube Shorts / TikTok buttons.
import { MODE, progressAt } from "../core/race.js";
import { racerAt } from "../core/director.js";

const FONT = "'Pixelify Sans', 'Trebuchet MS', system-ui, sans-serif";

function outlined(g, text, x, y, size, fill, align = "center") {
  g.font = `700 ${size}px ${FONT}`;
  g.textAlign = align;
  g.textBaseline = "middle";
  g.lineJoin = "round";
  g.lineWidth = Math.max(3, size * 0.16);
  g.strokeStyle = "rgba(0,0,0,0.85)";
  g.strokeText(text, x, y);
  g.fillStyle = fill;
  g.fillText(text, x, y);
}

/**
 * g: 2D context, w/h: size, s: { race, levels, frame, racers: [{name, color}], opts }
 * opts: { countdown, standings, level, winner, goText, winnerText, levelText }
 */
export function drawHud(g, w, h, s) {
  g.clearRect(0, 0, w, h);
  const { race, frame, racers, opts } = s;
  const t = frame.t;
  const u = h / 1920;
  // countdown 3, 2, 1, GO
  if (opts.countdown !== false) {
    const left = race.intro - t;
    if (left > -16 && left <= 60) {
      const n = Math.ceil(left / 20);
      const text = n >= 1 ? String(n) : opts.goText || "GO!";
      const ph = n >= 1 ? 1 - (left - (n - 1) * 20) / 20 : Math.min(1, -left / 16);
      const pop = n >= 1 ? 1 + 0.35 * Math.max(0, 1 - ph * 4) : 1 + ph * 0.25;
      const alpha = n >= 1 ? 1 : 1 - ph;
      g.globalAlpha = Math.max(0, alpha);
      outlined(g, text, w / 2, h * 0.36, 220 * u * pop, n >= 1 ? "#ffffff" : "#7dff6a");
      g.globalAlpha = 1;
    }
  }
  // level of the racer on screen
  if (opts.level !== false && frame.focus >= 0 && t > race.intro && !(race.finish[0] && t > race.finish[0].t)) {
    const p = racerAt(race, frame.focus, t);
    outlined(g, `${opts.levelText || "LEVEL"} ${p.level + 1}/${race.levels}`, w / 2, h * 0.115, 64 * u, "#ffe14d");
  }
  // standings
  if (opts.standings !== false && t > race.intro - 20) {
    const meta = s.levels.map((L) => ({ start: L.start, endY: L.end.y }));
    const order = racers.map((r, i) => ({ i, p: progressAt(race, meta, i, Math.floor(t)) })).sort((a, b) => b.p - a.p);
    const x = w * 0.045, y0 = h * 0.17, rowH = 62 * u;
    g.font = `700 ${40 * u}px ${FONT}`;
    order.forEach((o, k) => {
      const y = y0 + k * rowH;
      const r = racers[o.i];
      const done = race.tracks[o.i].mode[Math.min(race.ticks - 1, Math.floor(t))] === MODE.DONE;
      g.fillStyle = "rgba(0,0,0,0.45)";
      const label = `${k + 1}. ${r.name}${done ? " ✓" : ""}`;
      g.font = `700 ${40 * u}px ${FONT}`;
      const tw = g.measureText(label).width;
      g.fillRect(x, y - rowH * 0.42, tw + 64 * u, rowH * 0.84);
      g.fillStyle = r.color;
      g.fillRect(x + 12 * u, y - 14 * u, 28 * u, 28 * u);
      g.fillStyle = "#ffffff";
      g.textAlign = "left";
      g.textBaseline = "middle";
      g.fillText(label, x + 52 * u, y + 2 * u);
    });
  }
  // winner card
  const win = race.finish[0];
  if (opts.winner !== false && win && t >= win.t + 4) {
    const k = Math.min(1, (t - win.t - 4) / 10);
    const r = racers[win.racer];
    g.globalAlpha = k;
    // lower third: the winner's face and name tag sit in the middle of the picture
    outlined(g, opts.winnerText || "WINNER!", w / 2, h * 0.655, 120 * u * (0.8 + 0.2 * k), "#ffe14d");
    outlined(g, r.name, w / 2, h * 0.655 + 130 * u, 96 * u, r.color);
    g.globalAlpha = 1;
  }
}
