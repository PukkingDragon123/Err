// Small math + helper utilities shared across modules.

export const TAU = Math.PI * 2;

export const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);

export const lerp = (a, b, t) => a + (b - a) * t;

export const rand = (min = 0, max = 1) => min + Math.random() * (max - min);

export const randInt = (min, max) => Math.floor(rand(min, max + 1));

export const pick = (arr) => arr[(Math.random() * arr.length) | 0];

export const dist2 = (ax, ay, bx, by) => {
  const dx = ax - bx;
  const dy = ay - by;
  return dx * dx + dy * dy;
};

export const dist = (ax, ay, bx, by) => Math.sqrt(dist2(ax, ay, bx, by));

// Smoothly approach a target value (frame-rate independent-ish).
export const approach = (current, target, rate) =>
  current + (target - current) * (1 - Math.pow(1 - rate, 1));

// Convert HSL to a CSS string quickly.
export const hsla = (h, s, l, a = 1) => `hsla(${h},${s}%,${l}%,${a})`;

// Seedable-ish noise via sine hashing — cheap, good enough for drifting motion.
export const noise1 = (x) => {
  const s = Math.sin(x * 12.9898) * 43758.5453;
  return s - Math.floor(s);
};

export const now = () =>
  (typeof performance !== "undefined" ? performance.now() : Date.now()) / 1000;
