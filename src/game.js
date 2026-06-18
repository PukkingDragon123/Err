// Game scene + logic: the hellish arena, music-reactive hellfire backdrop,
// flaming-skull targets rising from the abyss, collision with the puppet,
// scoring/combos, screen shake, and the pinch fire-blast special.

import { TAU, rand, randInt, clamp, lerp, pick, dist, now } from "./utils.js";
import { Puppet } from "./puppet.js";

class Target {
  constructor(x, y, r, type) {
    this.x = x;
    this.y = y;
    this.r = r;
    this.type = type;
    this.vx = rand(-20, 20);
    this.vy = -rand(40, 90);
    this.hp = type === "demon" ? 2 : 1;
    this.born = now();
    this.wob = rand(0, TAU);
    this.hue = type === "demon" ? rand(-6, 8) : rand(14, 34);
    this.dead = false;
    this.scored = false;
  }
}

class FloatText {
  constructor(x, y, text, hue) {
    this.x = x;
    this.y = y;
    this.text = text;
    this.hue = hue;
    this.life = 1.1;
    this.vy = -60;
  }
}

export class Game {
  constructor(particles, audio) {
    this.particles = particles;
    this.audio = audio;
    this.w = 1280;
    this.h = 720;
    this.puppet = new Puppet(640, 360, 1);
    this.targets = [];
    this.floats = [];
    this.score = 0;
    this.combo = 0;
    this.bestCombo = 0;
    this.multiplier = 1;
    this.misses = 0;
    this.shake = 0;
    this.beatPulse = 0;
    this.level = 0;
    this.elapsed = 0;
    this.spawnTimer = 0;
    this._wasPinch = false;
    this._blastCd = 0;
    this.running = false;
    this.intensity = 0; // music-driven 0..1
    this._dustTimer = 0;

    this.audio.onBeat((beatInBar, bar) => this.onBeat(beatInBar, bar));
  }

  resize(w, h) {
    this.w = w;
    this.h = h;
  }

  reset() {
    this.targets.length = 0;
    this.floats.length = 0;
    this.score = 0;
    this.combo = 0;
    this.bestCombo = 0;
    this.multiplier = 1;
    this.misses = 0;
    this.shake = 0;
    this.level = 0;
    this.elapsed = 0;
    this.puppet = new Puppet(this.w / 2, this.h * 0.42, this._scaleForSize());
  }

  _scaleForSize() {
    return clamp(Math.min(this.w, this.h) / 760, 0.6, 1.3);
  }

  start() {
    this.reset();
    this.running = true;
  }

  // ---- Rhythm hooks ----------------------------------------------------

  onBeat(beatInBar, bar) {
    if (!this.running) return;
    this.beatPulse = 1;
    // Spawn in time with the music; density grows with level.
    const n = 1 + Math.min(3, Math.floor(this.level / 2));
    for (let i = 0; i < n; i++) this.spawnTarget();
    // Occasional flame gust from the floor on the downbeat.
    if (beatInBar === 0) this.shake = Math.max(this.shake, 6);
  }

  spawnTarget() {
    const r = rand(22, 40) * this._scaleForSize();
    const x = rand(r * 2, this.w - r * 2);
    const y = this.h + r + rand(0, 60);
    const type = Math.random() < clamp(0.12 + this.level * 0.03, 0, 0.4) ? "demon" : "skull";
    const t = new Target(x, y, r, type);
    t.vy = -rand(45, 80) - this.level * 4;
    this.targets.push(t);
  }

  // ---- Update ----------------------------------------------------------

  update(dt, control, pinch) {
    this.elapsed += dt;
    this.intensity = this.intensity * 0.85 + (this.audio.getLevel() * 0.6 + this.audio.getBass() * 0.4) * 0.15;
    this.beatPulse *= Math.pow(0.02, dt); // fast decay
    this.shake *= Math.pow(0.0008, dt);
    this.level = Math.floor(this.score / 1500);
    if (this._blastCd > 0) this._blastCd -= dt;

    // Drive the puppet from the control points.
    if (control) {
      this.puppet.setControl(control.head, control.left, control.right);
    }
    this.puppet.update(dt);

    // Pinch → fire blast (edge-triggered, with cooldown).
    if (pinch && !this._wasPinch && this._blastCd <= 0) this.fireBlast();
    this._wasPinch = pinch;

    this.updateTargets(dt);
    this.emitAmbient(dt);

    // Floating score texts.
    for (let i = this.floats.length - 1; i >= 0; i--) {
      const f = this.floats[i];
      f.life -= dt;
      f.y += f.vy * dt;
      f.vy *= 0.92;
      if (f.life <= 0) this.floats.splice(i, 1);
    }

    this.particles.wind = Math.sin(this.elapsed * 0.3) * 0.4 + this.intensity * 0.3;

    // Simulate all VFX particles.
    this.particles.update(dt, this.w, this.h);
  }

  updateTargets(dt) {
    const hits = this.puppet.hitPoints();
    for (let i = this.targets.length - 1; i >= 0; i--) {
      const t = this.targets[i];
      t.wob += dt * 4;
      t.x += (t.vx + Math.sin(t.wob) * 14) * dt;
      t.y += t.vy * dt;
      t.vy *= 0.999;

      // Trailing flames so targets look like comets from hell.
      if (Math.random() < 0.9) {
        this.particles.fire(t.x + rand(-t.r, t.r) * 0.4, t.y + t.r * 0.3, {
          vy: 30,
          sizeScale: 0.6,
          lifeScale: 0.6,
        });
      }
      if (Math.random() < 0.3) this.particles.ember(t.x, t.y, { vy: 20 });

      // Off the top = missed.
      if (t.y < -t.r) {
        this.targets.splice(i, 1);
        this.registerMiss();
        continue;
      }

      // Collision with any puppet hit point.
      let hit = false;
      for (const hp of hits) {
        if (dist(hp.x, hp.y, t.x, t.y) < t.r + 14) {
          hit = true;
          break;
        }
      }
      if (hit) {
        t.hp -= 1;
        if (t.hp <= 0) {
          this.destroyTarget(t);
          this.targets.splice(i, 1);
        } else {
          // Glancing blow on a demon: knock it and spark.
          t.vy = -Math.abs(t.vy) * 0.6;
          this.particles.spark(t.x, t.y, { power: 0.6 });
          this.shake = Math.max(this.shake, 4);
        }
      }
    }
  }

  destroyTarget(t) {
    this.combo += 1;
    this.bestCombo = Math.max(this.bestCombo, this.combo);
    this.multiplier = 1 + Math.floor(this.combo / 5);
    const base = t.type === "demon" ? 250 : 100;
    const gain = base * this.multiplier;
    this.score += gain;

    const power = t.type === "demon" ? 1.8 : 1.1;
    this.particles.explosion(t.x, t.y, { power, hue: t.hue + 18 });
    for (let i = 0; i < 8; i++)
      this.particles.smoke(t.x + rand(-15, 15), t.y, { vy: rand(-50, -10) });
    this.shake = Math.max(this.shake, t.type === "demon" ? 14 : 8);

    this.floats.push(
      new FloatText(
        t.x,
        t.y,
        `+${gain}${this.multiplier > 1 ? ` x${this.multiplier}` : ""}`,
        t.hue + 20
      )
    );
  }

  registerMiss() {
    this.misses += 1;
    if (this.combo > 0) {
      this.floats.push(new FloatText(this.w / 2, this.h * 0.2, "COMBO LOST", 0));
    }
    this.combo = 0;
    this.multiplier = 1;
  }

  fireBlast() {
    this._blastCd = 0.5;
    const c = this.puppet.points.chest;
    this.particles.explosion(c.x, c.y, { power: 2.2, hue: 30 });
    this.particles.shock(c.x, c.y, { radius: 320, hue: 34 });
    this.shake = Math.max(this.shake, 18);
    // Incinerate every target within the blast radius.
    const R = 260 * this._scaleForSize();
    for (let i = this.targets.length - 1; i >= 0; i--) {
      const t = this.targets[i];
      if (dist(c.x, c.y, t.x, t.y) < R) {
        this.destroyTarget(t);
        this.targets.splice(i, 1);
      }
    }
    this.floats.push(new FloatText(c.x, c.y - 40, "INFERNO!", 30));
  }

  // ---- Ambient VFX (the "a lot" of fire/smoke/dust) --------------------

  emitAmbient(dt) {
    const w = this.w;
    const h = this.h;
    const intensity = 0.5 + this.intensity * 0.9 + this.beatPulse * 0.5;

    // Floor hellfire across the bottom.
    const fireCount = Math.round(rand(6, 10) * intensity);
    for (let i = 0; i < fireCount; i++) {
      const x = rand(0, w);
      this.particles.fire(x, h - rand(0, 24), {
        vy: -rand(70, 160) * intensity,
        sizeScale: rand(0.8, 1.7),
        lifeScale: rand(0.8, 1.3),
      });
    }
    // Rising embers.
    for (let i = 0; i < Math.round(2 * intensity); i++) {
      this.particles.ember(rand(0, w), h - rand(0, 40));
    }
    // Smoke columns from a few vents.
    if (Math.random() < 0.5) {
      const vent = pick([0.12, 0.32, 0.5, 0.68, 0.88]);
      this.particles.smoke(vent * w + rand(-30, 30), h - rand(0, 30), {
        vy: -rand(20, 45),
        sizeScale: rand(0.8, 1.6),
      });
    }
    // Drifting dust through the whole scene.
    this._dustTimer += dt;
    if (this._dustTimer > 0.05) {
      this._dustTimer = 0;
      for (let i = 0; i < 3; i++) this.particles.dust(rand(0, w), rand(0, h));
    }
  }

  // ---- Rendering -------------------------------------------------------

  draw(ctx) {
    const w = this.w;
    const h = this.h;
    const sx = (Math.random() - 0.5) * this.shake;
    const sy = (Math.random() - 0.5) * this.shake;

    // Background fills the whole canvas (no shake) so it always clears the
    // previous frame — only the actors below jolt with the shake offset.
    this.drawBackground(ctx, w, h);

    ctx.save();
    ctx.translate(sx, sy);

    // Particles behind & around the puppet.
    this.particles.draw(ctx);
    ctx.globalCompositeOperation = "source-over";

    // Targets.
    for (const t of this.targets) this.drawTarget(ctx, t);

    // The marionette.
    const glow = clamp(0.4 + this.intensity * 0.5 + this.beatPulse * 0.4, 0, 1);
    this.puppet.draw(ctx, this.elapsed, glow);

    // Floating texts.
    ctx.textAlign = "center";
    for (const f of this.floats) {
      const a = clamp(f.life, 0, 1);
      ctx.font = `900 ${Math.round(28 * this._scaleForSize())}px Oswald, Impact, sans-serif`;
      ctx.fillStyle = `hsla(${f.hue},100%,70%,${a})`;
      ctx.shadowColor = `hsla(${f.hue},100%,50%,${a})`;
      ctx.shadowBlur = 18;
      ctx.fillText(f.text, f.x, f.y);
      ctx.shadowBlur = 0;
    }

    ctx.restore();

    this.drawVignette(ctx, w, h);
  }

  drawBackground(ctx, w, h) {
    // Deep hell gradient.
    const g = ctx.createLinearGradient(0, 0, 0, h);
    const pulse = this.intensity * 12 + this.beatPulse * 14;
    g.addColorStop(0, "#0a0405");
    g.addColorStop(0.55, `rgb(${30 + pulse},${6},${8})`);
    g.addColorStop(0.82, `rgb(${90 + pulse * 2},${20},${10})`);
    g.addColorStop(1, `rgb(${200 + pulse},${70 + pulse},${20})`);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);

    // Distant glow / heat dome at the bottom.
    const rg = ctx.createRadialGradient(w / 2, h, h * 0.1, w / 2, h, h * 0.9);
    rg.addColorStop(0, `hsla(28,100%,55%,${0.35 + this.intensity * 0.3})`);
    rg.addColorStop(1, "hsla(0,100%,30%,0)");
    ctx.globalCompositeOperation = "lighter";
    ctx.fillStyle = rg;
    ctx.fillRect(0, 0, w, h);
    ctx.globalCompositeOperation = "source-over";

    // Lava cracks along the floor.
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    const flicker = 0.6 + Math.sin(this.elapsed * 8) * 0.1 + this.intensity * 0.3;
    ctx.strokeStyle = `hsla(30,100%,60%,${flicker})`;
    ctx.lineWidth = 2;
    for (let i = 0; i < 7; i++) {
      const baseX = (i / 7) * w + Math.sin(this.elapsed + i) * 20;
      ctx.beginPath();
      ctx.moveTo(baseX, h);
      let x = baseX;
      let y = h;
      for (let s = 0; s < 5; s++) {
        x += rand(-26, 26);
        y -= rand(8, 22);
        ctx.lineTo(x, y);
      }
      ctx.stroke();
    }
    ctx.restore();
  }

  drawTarget(ctx, t) {
    ctx.save();
    // Fiery aura.
    ctx.globalCompositeOperation = "lighter";
    const aura = ctx.createRadialGradient(t.x, t.y, 0, t.x, t.y, t.r * 2);
    aura.addColorStop(0, `hsla(${t.hue + 20},100%,65%,0.9)`);
    aura.addColorStop(0.5, `hsla(${t.hue},100%,50%,0.5)`);
    aura.addColorStop(1, `hsla(${t.hue},100%,40%,0)`);
    ctx.fillStyle = aura;
    ctx.beginPath();
    ctx.arc(t.x, t.y, t.r * 2, 0, TAU);
    ctx.fill();

    // Skull body.
    ctx.globalCompositeOperation = "source-over";
    const body = ctx.createRadialGradient(t.x, t.y - t.r * 0.2, t.r * 0.2, t.x, t.y, t.r);
    body.addColorStop(0, t.type === "demon" ? "#3a0e0e" : "#e9dcca");
    body.addColorStop(1, t.type === "demon" ? "#120303" : "#7a6a55");
    ctx.fillStyle = body;
    ctx.beginPath();
    ctx.arc(t.x, t.y, t.r, 0, TAU);
    ctx.fill();
    // Jaw
    ctx.beginPath();
    ctx.moveTo(t.x - t.r * 0.55, t.y + t.r * 0.45);
    ctx.lineTo(t.x, t.y + t.r);
    ctx.lineTo(t.x + t.r * 0.55, t.y + t.r * 0.45);
    ctx.closePath();
    ctx.fill();

    // Burning eye sockets.
    ctx.globalCompositeOperation = "lighter";
    const eye = (ex) => {
      const eg = ctx.createRadialGradient(ex, t.y - t.r * 0.1, 0, ex, t.y - t.r * 0.1, t.r * 0.5);
      eg.addColorStop(0, `hsla(${t.hue + 15},100%,70%,1)`);
      eg.addColorStop(1, "hsla(0,100%,40%,0)");
      ctx.fillStyle = eg;
      ctx.beginPath();
      ctx.arc(ex, t.y - t.r * 0.1, t.r * 0.5, 0, TAU);
      ctx.fill();
    };
    eye(t.x - t.r * 0.4);
    eye(t.x + t.r * 0.4);
    ctx.restore();
  }

  drawVignette(ctx, w, h) {
    const g = ctx.createRadialGradient(
      w / 2,
      h / 2,
      Math.min(w, h) * 0.35,
      w / 2,
      h / 2,
      Math.max(w, h) * 0.75
    );
    g.addColorStop(0, "rgba(0,0,0,0)");
    g.addColorStop(1, "rgba(0,0,0,0.72)");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
  }
}
