# 🔥 MASTER OF PUPPETS — *Marionette of Flame*

A webcam **hand-tracking** game with a **rock / fire / hell** theme, inspired by
Metallica's *Master of Puppets*. Your hand becomes the control bar of a
**marionette** dangling on glowing strings over a pit of hellfire — dance it
into the rising flaming skulls and pinch to unleash an inferno. Everything is
drenched in **flame, ember, smoke, dust and explosion VFX** that pulse with the
music.

![themed](https://img.shields.io/badge/theme-rock%20%2F%20fire%20%2F%20hell-orange) ![control](https://img.shields.io/badge/control-webcam%20hand%20tracking-red)

---

## ▶ Run it

A server is required (ES modules + the webcam need a secure context;
`localhost` counts as secure). Pick one:

```bash
# Option A — Node (zero dependencies, included)
node serve.mjs
#   → open http://localhost:5173

# Option B — npm
npm start

# Option C — Python
python3 -m http.server 5173
#   → open http://localhost:5173
```

Then click **START** and allow camera access.

> Best in **Chrome / Edge** (MediaPipe GPU delegate). Camera needs decent
> lighting. No camera? It automatically falls back to **mouse / touch** control.

---

## 🎮 How to play

| Action | Control |
| --- | --- |
| **Take the strings** | Raise one hand to the camera — your palm is the control bar |
| **Dance the puppet** | Move your hand; the marionette swings on physics-driven strings |
| **Fling its arms** | Spread your **thumb** and **pinky** (they hold the two hand-strings) |
| **Smash a skull** | Swing the puppet's hands / feet / head into a rising flaming skull |
| **INFERNO blast** | **Pinch** thumb + index together (mouse: click) — incinerates everything nearby |
| **Mouse mode** | Move to puppeteer, hold the button to blast |

- 💀 **Skulls** rise from the abyss — hit them before they escape off the top, or
  your **combo** resets.
- 😈 **Demon skulls** (darker, red) take **two** hits and are worth more.
- Chaining kills builds your **multiplier** (every 5 combo = +1×).
- Spawns and screen pulses are locked to the **beat**.

---

## 🎵 Music & copyright

This is an **unofficial fan tribute**. Metallica's recording/composition of
*Master of Puppets* is **copyrighted and is NOT included**. Instead the game
**synthesizes an original** palm-muted thrash-metal gallop riff (guitar power
chords + double-kick drums) live with the Web Audio API, so it ships with
driving music out of the box.

Want the real thing? Click **🎵 Load Song** and pick your own legally-owned
audio file (MP3/OGG/WAV) — it loops locally in your browser and is never
uploaded. Click **🎸 Synth Riff** to switch back. The flame VFX react to the
audio level of whatever is playing.

---

## 🛠 How it works

```
index.html        markup + HUD + title overlay
styles.css        hellish theme, glow, animations
serve.mjs         tiny static server (node, no deps)
src/
  main.js         bootstrap: canvas sizing, render loop, UI wiring
  hands.js        MediaPipe HandLandmarker (CDN) + mouse/touch fallback
  puppet.js       verlet-physics marionette (points, sticks, sagging strings)
  particles.js    pooled VFX engine: fire, embers, smoke, dust, sparks,
                  shockwaves, explosions (additive glow + normal passes)
  game.js         scene, rising-skull targets, scoring/combos, fire-blast,
                  music-reactive hellfire backdrop, screen shake
  audio.js        Web Audio synth riff + drums, file playback, analyser
  utils.js        small math/helpers
```

**Hand → puppet mapping:** the palm drives the head-string control point;
the **thumb tip** and **pinky tip** drive the left/right hand-strings. Strings
are multi-segment verlet chains that can only *pull* (go taut), so the body and
legs dangle and swing under gravity — you puppeteer it like a real marionette.

**Dependencies:** only [MediaPipe Tasks Vision](https://developers.google.com/mediapipe)
loaded from a CDN at runtime (model + wasm). Everything else is vanilla JS +
Canvas 2D + Web Audio — no build step.

---

## ⚙ Tuning

- Tempo / riff: `bpm`, `_scheduleStep` in `src/audio.js`
- VFX density: `emitAmbient` in `src/game.js`, pool size in `src/main.js`
- Difficulty: `spawnTarget` / level scaling in `src/game.js`
- Puppet feel: `gravity`, `friction`, `iterations` in `src/puppet.js`

Made as a flame-soaked tribute. 🤘
