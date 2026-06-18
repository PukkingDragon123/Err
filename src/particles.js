// High-throughput particle system with object pooling.
// Handles the hell-themed VFX: fire, embers, smoke, dust, sparks,
// explosions and expanding shockwave rings.

import { TAU, rand, clamp } from "./utils.js";

// Particle "kinds" decide how a particle is drawn/blended.
const KIND = {
  FIRE: 0,
  EMBER: 1,
  SMOKE: 2,
  DUST: 3,
  SPARK: 4,
  SHOCK: 5,
};

class Particle {
  constructor() {
    this.reset();
  }
  reset() {
    this.alive = false;
    this.kind = KIND.FIRE;
    this.x = 0;
    this.y = 0;
    this.vx = 0;
    this.vy = 0;
    this.life = 0;
    this.maxLife = 1;
    this.size = 1;
    this.size0 = 1;
    this.grow = 0;
    this.spin = 0;
    this.rot = 0;
    this.hue = 20;
    this.sat = 100;
    this.light = 60;
    this.alpha = 1;
    this.drag = 0.98;
    this.gravity = 0;
    this.flicker = 0;
  }
}

export class Particles {
  constructor(max = 4000) {
    this.pool = [];
    this.active = [];
    for (let i = 0; i < max; i++) this.pool.push(new Particle());
    this.wind = 0;
  }

  _take() {
    const p = this.pool.pop();
    if (!p) return null; // exhausted — drop the emission to protect frame rate
    p.reset();
    p.alive = true;
    this.active.push(p);
    return p;
  }

  get count() {
    return this.active.length;
  }

  // ---- Emitters --------------------------------------------------------

  fire(x, y, opts = {}) {
    const p = this._take();
    if (!p) return;
    p.kind = KIND.FIRE;
    p.x = x;
    p.y = y;
    p.vx = (opts.vx ?? 0) + rand(-18, 18);
    p.vy = (opts.vy ?? -60) + rand(-30, 10);
    p.maxLife = p.life = rand(0.5, 1.1) * (opts.lifeScale ?? 1);
    p.size = p.size0 = rand(8, 22) * (opts.sizeScale ?? 1);
    p.grow = rand(10, 40);
    p.hue = rand(8, 38);
    p.sat = 100;
    p.light = rand(55, 70);
    p.drag = 0.9;
    p.gravity = -20; // fire rises
    p.flicker = rand(2, 6);
  }

  ember(x, y, opts = {}) {
    const p = this._take();
    if (!p) return;
    p.kind = KIND.EMBER;
    p.x = x;
    p.y = y;
    p.vx = (opts.vx ?? 0) + rand(-30, 30);
    p.vy = (opts.vy ?? -40) + rand(-90, -10);
    p.maxLife = p.life = rand(1.4, 3.2);
    p.size = p.size0 = rand(1.2, 3.2);
    p.hue = rand(15, 45);
    p.sat = 100;
    p.light = rand(60, 80);
    p.drag = 0.985;
    p.gravity = -8;
    p.flicker = rand(6, 14);
  }

  smoke(x, y, opts = {}) {
    const p = this._take();
    if (!p) return;
    p.kind = KIND.SMOKE;
    p.x = x;
    p.y = y;
    p.vx = (opts.vx ?? 0) + rand(-12, 12);
    p.vy = (opts.vy ?? -22) + rand(-18, 0);
    p.maxLife = p.life = rand(1.6, 3.4);
    p.size = p.size0 = rand(20, 48) * (opts.sizeScale ?? 1);
    p.grow = rand(30, 70);
    p.hue = rand(0, 20);
    p.sat = rand(5, 18);
    p.light = rand(8, 22);
    p.alpha = rand(0.18, 0.4);
    p.drag = 0.97;
    p.gravity = -6;
    p.rot = rand(0, TAU);
    p.spin = rand(-0.6, 0.6);
  }

  dust(x, y) {
    const p = this._take();
    if (!p) return;
    p.kind = KIND.DUST;
    p.x = x;
    p.y = y;
    p.vx = rand(-8, 8);
    p.vy = rand(-14, 6);
    p.maxLife = p.life = rand(2.5, 6);
    p.size = p.size0 = rand(0.8, 2.2);
    p.hue = rand(20, 40);
    p.sat = rand(20, 50);
    p.light = rand(40, 70);
    p.alpha = rand(0.1, 0.35);
    p.drag = 0.99;
    p.gravity = rand(-2, 3);
    p.flicker = rand(0.5, 2);
  }

  spark(x, y, opts = {}) {
    const p = this._take();
    if (!p) return;
    const ang = rand(0, TAU);
    const spd = rand(120, 460) * (opts.power ?? 1);
    p.kind = KIND.SPARK;
    p.x = x;
    p.y = y;
    p.vx = Math.cos(ang) * spd;
    p.vy = Math.sin(ang) * spd;
    p.maxLife = p.life = rand(0.25, 0.7);
    p.size = p.size0 = rand(1, 2.6);
    p.hue = rand(20, 50);
    p.sat = 100;
    p.light = rand(65, 90);
    p.drag = 0.86;
    p.gravity = 220;
  }

  shock(x, y, opts = {}) {
    const p = this._take();
    if (!p) return;
    p.kind = KIND.SHOCK;
    p.x = x;
    p.y = y;
    p.maxLife = p.life = rand(0.35, 0.5);
    p.size = p.size0 = rand(6, 12);
    p.grow = (opts.radius ?? 220) / p.maxLife;
    p.hue = opts.hue ?? 26;
    p.sat = 100;
    p.light = 70;
    p.alpha = 0.9;
  }

  // Big composite burst used for hits and pinch fireballs.
  explosion(x, y, opts = {}) {
    const power = opts.power ?? 1;
    const fireN = (28 * power) | 0;
    const smokeN = (10 * power) | 0;
    const sparkN = (30 * power) | 0;
    for (let i = 0; i < fireN; i++) {
      const a = rand(0, TAU);
      const s = rand(40, 260) * power;
      this.fire(x, y, {
        vx: Math.cos(a) * s,
        vy: Math.sin(a) * s - 40,
        sizeScale: rand(0.8, 1.8) * power,
        lifeScale: rand(0.8, 1.4),
      });
    }
    for (let i = 0; i < smokeN; i++) {
      this.smoke(x + rand(-20, 20), y + rand(-20, 20), {
        vy: rand(-60, -10),
        sizeScale: power,
      });
    }
    for (let i = 0; i < sparkN; i++) this.spark(x, y, { power });
    this.shock(x, y, { radius: 160 * power, hue: opts.hue ?? 24 });
    for (let i = 0; i < 6 * power; i++) this.ember(x, y, { vy: rand(-160, -40) });
  }

  // ---- Simulation ------------------------------------------------------

  update(dt, w, h) {
    const wind = this.wind;
    const arr = this.active;
    for (let i = arr.length - 1; i >= 0; i--) {
      const p = arr[i];
      p.life -= dt;
      if (p.life <= 0) {
        p.alive = false;
        arr[i] = arr[arr.length - 1];
        arr.pop();
        this.pool.push(p);
        continue;
      }
      p.vx += wind * dt * (p.kind === KIND.SMOKE || p.kind === KIND.DUST ? 18 : 8);
      p.vy += p.gravity * dt;
      p.vx *= Math.pow(p.drag, dt * 60);
      p.vy *= Math.pow(p.drag, dt * 60);
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      if (p.grow) p.size += p.grow * dt;
      if (p.spin) p.rot += p.spin * dt;
    }
  }

  // ---- Rendering -------------------------------------------------------
  // Two passes: additive (fire/ember/spark/shock) then normal (smoke/dust)
  // so glow stacks correctly without smoke being blown out.

  draw(ctx) {
    const arr = this.active;

    // Additive glow pass.
    ctx.globalCompositeOperation = "lighter";
    for (let i = 0; i < arr.length; i++) {
      const p = arr[i];
      const t = p.life / p.maxLife;
      switch (p.kind) {
        case KIND.FIRE: {
          const fl = 1 + Math.sin(p.life * p.flicker * 6) * 0.12;
          const r = p.size * fl;
          const a = clamp(t, 0, 1) * 0.85;
          const g = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, r);
          const light = 40 + t * 30;
          g.addColorStop(0, `hsla(${p.hue + 18},100%,${light + 18}%,${a})`);
          g.addColorStop(0.4, `hsla(${p.hue},100%,${light}%,${a * 0.8})`);
          g.addColorStop(1, `hsla(${p.hue - 6},100%,25%,0)`);
          ctx.fillStyle = g;
          ctx.beginPath();
          ctx.arc(p.x, p.y, r, 0, TAU);
          ctx.fill();
          break;
        }
        case KIND.EMBER: {
          const fl = 0.6 + Math.abs(Math.sin(p.life * p.flicker)) * 0.6;
          ctx.fillStyle = `hsla(${p.hue},100%,${p.light}%,${t * fl})`;
          ctx.beginPath();
          ctx.arc(p.x, p.y, p.size, 0, TAU);
          ctx.fill();
          break;
        }
        case KIND.SPARK: {
          ctx.strokeStyle = `hsla(${p.hue},100%,${p.light}%,${t})`;
          ctx.lineWidth = p.size;
          ctx.beginPath();
          ctx.moveTo(p.x, p.y);
          ctx.lineTo(p.x - p.vx * 0.02, p.y - p.vy * 0.02);
          ctx.stroke();
          break;
        }
        case KIND.SHOCK: {
          const a = Math.pow(t, 1.4) * p.alpha;
          ctx.strokeStyle = `hsla(${p.hue},100%,${p.light}%,${a})`;
          ctx.lineWidth = clamp(p.size * 0.25, 1, 14) * t;
          ctx.beginPath();
          ctx.arc(p.x, p.y, p.size, 0, TAU);
          ctx.stroke();
          break;
        }
        default:
          break;
      }
    }

    // Normal pass for opaque-ish smoke and dust.
    ctx.globalCompositeOperation = "source-over";
    for (let i = 0; i < arr.length; i++) {
      const p = arr[i];
      const t = p.life / p.maxLife;
      if (p.kind === KIND.SMOKE) {
        const a = Math.sin(Math.PI * t) * p.alpha; // fade in then out
        const g = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, p.size);
        g.addColorStop(0, `hsla(${p.hue},${p.sat}%,${p.light}%,${a})`);
        g.addColorStop(1, `hsla(${p.hue},${p.sat}%,${p.light * 0.4}%,0)`);
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size, 0, TAU);
        ctx.fill();
      } else if (p.kind === KIND.DUST) {
        const fl = 0.5 + Math.abs(Math.sin(p.life * p.flicker)) * 0.5;
        ctx.fillStyle = `hsla(${p.hue},${p.sat}%,${p.light}%,${t * p.alpha * fl})`;
        ctx.fillRect(p.x, p.y, p.size, p.size);
      }
    }
  }
}
