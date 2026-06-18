// Bootstrap: wires the DOM, sizes the canvas, sets up controllers and the
// render loop, and connects the UI (start, load song, volume, mute).

import { Particles } from "./particles.js";
import { Game } from "./game.js";
import { AudioEngine } from "./audio.js";
import { HandController, MouseController, drawHandOverlay } from "./hands.js";
import { clamp } from "./utils.js";

const canvas = document.getElementById("scene");
const ctx = canvas.getContext("2d", { alpha: false });
const video = document.getElementById("cam");
const camCanvas = document.getElementById("camOverlay");
const camCtx = camCanvas.getContext("2d");

const ui = {
  overlay: document.getElementById("overlay"),
  start: document.getElementById("startBtn"),
  status: document.getElementById("status"),
  score: document.getElementById("score"),
  combo: document.getElementById("combo"),
  mult: document.getElementById("mult"),
  level: document.getElementById("level"),
  loadSong: document.getElementById("loadSong"),
  songFile: document.getElementById("songFile"),
  useSynth: document.getElementById("useSynthBtn"),
  mute: document.getElementById("muteBtn"),
  volume: document.getElementById("volume"),
  controlMode: document.getElementById("controlMode"),
  songName: document.getElementById("songName"),
};

const audio = new AudioEngine();
const particles = new Particles(4500);
const game = new Game(particles, audio);
const hand = new HandController(video);
const mouse = new MouseController(canvas);

let dpr = 1;
let started = false;
let muted = false;
let lastVol = 0.7;

function resize() {
  dpr = Math.min(window.devicePixelRatio || 1, 2);
  const w = window.innerWidth;
  const h = window.innerHeight;
  canvas.width = Math.floor(w * dpr);
  canvas.height = Math.floor(h * dpr);
  canvas.style.width = w + "px";
  canvas.style.height = h + "px";
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  game.resize(w, h);
}
window.addEventListener("resize", resize);
resize();

// Map a normalized control point to canvas pixels. Vertically compressed
// to the upper portion so the marionette hangs into view.
function mapPoint(p) {
  return {
    x: clamp(p.x, 0.03, 0.97) * game.w,
    y: (0.05 + clamp(p.y, 0, 1) * 0.55) * game.h,
  };
}

function currentControl() {
  // Prefer live hand tracking; fall back to mouse/touch.
  const c = hand.active ? hand : mouse.active ? mouse : null;
  if (!c) return { control: null, pinch: false, mode: "—" };
  return {
    control: {
      head: mapPoint(c.points.head),
      left: mapPoint(c.points.left),
      right: mapPoint(c.points.right),
    },
    pinch: !!c.pinch,
    mode: c === hand ? "HAND" : "MOUSE",
  };
}

let last = performance.now();
function loop(t) {
  const dt = Math.min((t - last) / 1000, 1 / 20);
  last = t;

  if (started && game.running) {
    hand.update();
    const { control, pinch, mode } = currentControl();
    game.update(dt, control, pinch);

    // Render scene.
    game.draw(ctx);

    // Cam overlay (hand skeleton).
    if (hand.ready) {
      drawHandOverlay(camCtx, hand.landmarks, camCanvas.width, camCanvas.height, hand.pinch);
    }

    // HUD.
    ui.score.textContent = game.score.toLocaleString();
    ui.combo.textContent = game.combo;
    ui.mult.textContent = "x" + game.multiplier;
    ui.level.textContent = game.level + 1;
    ui.controlMode.textContent = mode + (hand.ready && !hand.active ? " (show hand)" : "");
  }

  requestAnimationFrame(loop);
}
requestAnimationFrame(loop);

// ---- UI wiring ---------------------------------------------------------

ui.start.addEventListener("click", async () => {
  ui.overlay.classList.add("hidden");
  started = true;
  game.start();

  // Audio must start from this user gesture.
  try {
    await audio.start();
  } catch (e) {
    console.warn("Audio failed to start:", e);
  }
  audio.setVolume(muted ? 0 : lastVol);

  // Kick off hand tracking (async; mouse works meanwhile).
  setStatus("Starting camera…");
  const ok = await hand.init(setStatus);
  if (!ok) setStatus("Mouse control active — move to puppeteer, click to blast.");
});

function setStatus(msg) {
  ui.status.textContent = msg;
}

ui.loadSong.addEventListener("click", () => ui.songFile.click());
ui.songFile.addEventListener("change", async (e) => {
  const file = e.target.files && e.target.files[0];
  if (!file) return;
  try {
    setStatus("Decoding audio…");
    await audio.loadFile(file);
    ui.songName.textContent = file.name;
    if (started && game.running) {
      audio.stop();
      await audio.start();
      audio.setVolume(muted ? 0 : lastVol);
    }
    setStatus(`Now playing your track: ${file.name}`);
  } catch (err) {
    console.warn(err);
    setStatus("Could not decode that file. Try MP3/OGG/WAV.");
  }
});

ui.useSynth.addEventListener("click", async () => {
  audio.useSynth();
  ui.songName.textContent = "Synth riff (original)";
  if (started && game.running) {
    audio.stop();
    await audio.start();
    audio.setVolume(muted ? 0 : lastVol);
  }
});

ui.volume.addEventListener("input", () => {
  lastVol = parseFloat(ui.volume.value);
  if (!muted) audio.setVolume(lastVol);
});

ui.mute.addEventListener("click", () => {
  muted = !muted;
  ui.mute.textContent = muted ? "🔇" : "🔊";
  audio.setVolume(muted ? 0 : lastVol);
});

// Pause audio when the tab is hidden to avoid runaway scheduling.
document.addEventListener("visibilitychange", () => {
  if (!audio.ctx) return;
  if (document.hidden) audio.ctx.suspend();
  else if (started) audio.ctx.resume();
});

// Keyboard: space to start, M to mute.
window.addEventListener("keydown", (e) => {
  if (e.code === "Space" && !started) {
    e.preventDefault();
    ui.start.click();
  } else if (e.key.toLowerCase() === "m") {
    ui.mute.click();
  }
});
