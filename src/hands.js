// Webcam hand tracking via MediaPipe Tasks Vision (HandLandmarker), loaded
// from CDN as an ES module. Exposes normalized control points used to drive
// the marionette. Falls back gracefully: if the camera or model can't load,
// the game uses the MouseController instead.
//
// Landmark indices (MediaPipe Hands): 0 wrist, 4 thumb tip, 8 index tip,
// 12 middle tip, 20 pinky tip, 9 middle-finger base (palm center-ish).

import { clamp, dist } from "./utils.js";

// CDN bases tried in order — falls back if one is blocked/down on the
// user's network. Each must serve both `vision_bundle.mjs` and `wasm/`.
const CDN_BASES = [
  "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.18",
  "https://unpkg.com/@mediapipe/tasks-vision@0.10.18",
];
const MODEL_URL =
  "https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task";

export class HandController {
  constructor(video) {
    this.video = video;
    this.landmarker = null;
    this.ready = false;
    this.active = false; // a hand was seen this frame
    this.lastVideoTime = -1;
    this.error = null;
    // Normalized [0,1] control points (x already mirrored for selfie view).
    this.points = {
      head: { x: 0.5, y: 0.3 },
      left: { x: 0.4, y: 0.4 },
      right: { x: 0.6, y: 0.4 },
    };
    this.pinch = false;
    this.openness = 0.5;
    this.landmarks = null; // raw, for the cam overlay
    // Smoothing state.
    this._s = {
      head: { x: 0.5, y: 0.3 },
      left: { x: 0.4, y: 0.4 },
      right: { x: 0.6, y: 0.4 },
    };
  }

  async _createLandmarker(onStatus) {
    let lastErr;
    for (const base of CDN_BASES) {
      try {
        onStatus("Loading hand-tracking model…");
        const { HandLandmarker, FilesetResolver } = await import(
          `${base}/vision_bundle.mjs`
        );
        const fileset = await FilesetResolver.forVisionTasks(`${base}/wasm`);
        return await HandLandmarker.createFromOptions(fileset, {
          baseOptions: { modelAssetPath: MODEL_URL, delegate: "GPU" },
          runningMode: "VIDEO",
          numHands: 1,
          minHandDetectionConfidence: 0.5,
          minHandPresenceConfidence: 0.5,
          minTrackingConfidence: 0.5,
        });
      } catch (e) {
        lastErr = e;
        console.warn(`HandLandmarker load failed via ${base}:`, e);
      }
    }
    throw lastErr || new Error("All CDNs failed");
  }

  async init(onStatus = () => {}) {
    try {
      this.landmarker = await this._createLandmarker(onStatus);

      onStatus("Requesting camera…");
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { width: 1280, height: 720, facingMode: "user" },
        audio: false,
      });
      this.video.srcObject = stream;
      await this.video.play();
      this.ready = true;
      onStatus("Camera live — raise your hand!");
      return true;
    } catch (err) {
      this.error = err;
      console.warn("Hand tracking unavailable:", err);
      onStatus("Camera/model unavailable — using mouse control.");
      return false;
    }
  }

  // Detect once per frame; updates points/pinch/openness. Returns active flag.
  update() {
    if (!this.ready || !this.landmarker || this.video.readyState < 2) {
      this.active = false;
      return false;
    }
    const tMs = performance.now();
    if (this.video.currentTime === this.lastVideoTime) return this.active;
    this.lastVideoTime = this.video.currentTime;

    let res;
    try {
      res = this.landmarker.detectForVideo(this.video, tMs);
    } catch (e) {
      this.active = false;
      return false;
    }

    if (!res || !res.landmarks || res.landmarks.length === 0) {
      this.active = false;
      this.landmarks = null;
      return false;
    }

    const lm = res.landmarks[0];
    this.landmarks = lm;
    const mx = (n) => 1 - n.x; // mirror X for selfie view

    const wrist = lm[0];
    const palm = lm[9];
    const thumb = lm[4];
    const index = lm[8];
    const pinky = lm[20];

    // Head string follows palm center; hands follow thumb & pinky so
    // spreading your fingers spreads the puppet's arms.
    const head = { x: mx(palm), y: palm.y - 0.06 };
    const left = { x: mx(thumb), y: thumb.y };
    const right = { x: mx(pinky), y: pinky.y };

    // Pinch = thumb tip close to index tip (normalized distance).
    const pinchDist = dist(thumb.x, thumb.y, index.x, index.y);
    this.pinch = pinchDist < 0.06;

    // Openness from thumb↔pinky spread, for subtle effects.
    this.openness = clamp(dist(thumb.x, thumb.y, pinky.x, pinky.y) / 0.4, 0, 1);

    // Exponential smoothing to remove jitter.
    const k = 0.35;
    const sm = (a, b) => {
      a.x += (b.x - a.x) * k;
      a.y += (b.y - a.y) * k;
    };
    sm(this._s.head, head);
    sm(this._s.left, left);
    sm(this._s.right, right);
    this.points.head = { ...this._s.head };
    this.points.left = { ...this._s.left };
    this.points.right = { ...this._s.right };

    this.active = true;
    return true;
  }
}

// Mouse / touch fallback. Maps pointer to the head string; the two hand
// strings spread symmetrically around it. Hold the button to "pinch".
export class MouseController {
  constructor(target) {
    this.points = {
      head: { x: 0.5, y: 0.35 },
      left: { x: 0.38, y: 0.45 },
      right: { x: 0.62, y: 0.45 },
    };
    this.pinch = false;
    this.active = false;
    this._spread = 0.12;

    const move = (clientX, clientY) => {
      const r = target.getBoundingClientRect();
      const x = clamp((clientX - r.left) / r.width, 0, 1);
      const y = clamp((clientY - r.top) / r.height, 0, 1);
      this.points.head = { x, y: y - 0.04 };
      this.points.left = { x: x - this._spread, y: y + 0.06 };
      this.points.right = { x: x + this._spread, y: y + 0.06 };
      this.active = true;
    };

    target.addEventListener("mousemove", (e) => move(e.clientX, e.clientY));
    target.addEventListener("mousedown", () => (this.pinch = true));
    window.addEventListener("mouseup", () => (this.pinch = false));
    target.addEventListener(
      "touchmove",
      (e) => {
        const t = e.touches[0];
        if (t) {
          move(t.clientX, t.clientY);
          this.pinch = true;
        }
        e.preventDefault();
      },
      { passive: false }
    );
    target.addEventListener("touchstart", (e) => {
      const t = e.touches[0];
      if (t) move(t.clientX, t.clientY);
      this.pinch = true;
    });
    window.addEventListener("touchend", () => (this.pinch = false));
  }
}

// Draw the detected hand skeleton onto the small cam overlay canvas.
const HAND_CONNECTIONS = [
  [0, 1], [1, 2], [2, 3], [3, 4],
  [0, 5], [5, 6], [6, 7], [7, 8],
  [5, 9], [9, 10], [10, 11], [11, 12],
  [9, 13], [13, 14], [14, 15], [15, 16],
  [13, 17], [17, 18], [18, 19], [19, 20],
  [0, 17],
];

export function drawHandOverlay(ctx, landmarks, w, h, pinch) {
  ctx.clearRect(0, 0, w, h);
  if (!landmarks) return;
  ctx.save();
  ctx.translate(w, 0);
  ctx.scale(-1, 1); // mirror to match the mirrored video
  ctx.strokeStyle = pinch ? "#ffd27f" : "rgba(255,120,40,0.9)";
  ctx.lineWidth = 2;
  for (const [a, b] of HAND_CONNECTIONS) {
    ctx.beginPath();
    ctx.moveTo(landmarks[a].x * w, landmarks[a].y * h);
    ctx.lineTo(landmarks[b].x * w, landmarks[b].y * h);
    ctx.stroke();
  }
  for (const p of landmarks) {
    ctx.fillStyle = "#ffe9c0";
    ctx.beginPath();
    ctx.arc(p.x * w, p.y * h, 2.6, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}
