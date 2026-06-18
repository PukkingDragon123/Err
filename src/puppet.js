// A marionette built from verlet points + distance constraints.
// Three "strings" (head, left hand, right hand) are pulled toward
// control points driven by the player's tracked hand. Gravity makes the
// body and legs dangle and swing — you puppeteer it like a real marionette.

import { TAU, clamp, dist } from "./utils.js";

class Point {
  constructor(x, y, pinned = false) {
    this.x = x;
    this.y = y;
    this.px = x;
    this.py = y;
    this.pinned = pinned;
  }
}

class Stick {
  constructor(a, b, len, stiffness = 1) {
    this.a = a;
    this.b = b;
    this.len = len;
    this.stiffness = stiffness;
  }
}

export class Puppet {
  constructor(cx, cy, scale = 1) {
    this.scale = scale;
    this.gravity = 1400;
    this.friction = 0.985;
    this.iterations = 12;
    this.points = {};
    this.sticks = [];
    this.strings = []; // visual+physical strings to control bar
    this.build(cx, cy);
    // External control targets (set each frame from the hand/mouse).
    this.ctrl = {
      head: { x: cx, y: cy - 220 * scale },
      left: { x: cx - 120 * scale, y: cy - 160 * scale },
      right: { x: cx + 120 * scale, y: cy - 160 * scale },
    };
  }

  P(name, x, y, pinned = false) {
    const p = new Point(x, y, pinned);
    this.points[name] = p;
    return p;
  }

  link(a, b, stiffness = 1) {
    const pa = this.points[a];
    const pb = this.points[b];
    this.sticks.push(new Stick(pa, pb, dist(pa.x, pa.y, pb.x, pb.y), stiffness));
  }

  build(cx, cy) {
    const s = this.scale;
    // Skeleton layout (relative to a hanging pose).
    this.P("head", cx, cy - 150 * s);
    this.P("neck", cx, cy - 110 * s);
    this.P("chest", cx, cy - 70 * s);
    this.P("lShoulder", cx - 34 * s, cy - 96 * s);
    this.P("rShoulder", cx + 34 * s, cy - 96 * s);
    this.P("lElbow", cx - 64 * s, cy - 56 * s);
    this.P("rElbow", cx + 64 * s, cy - 56 * s);
    this.P("lHand", cx - 86 * s, cy - 18 * s);
    this.P("rHand", cx + 86 * s, cy - 18 * s);
    this.P("hip", cx, cy + 6 * s);
    this.P("lHip", cx - 22 * s, cy + 10 * s);
    this.P("rHip", cx + 22 * s, cy + 10 * s);
    this.P("lKnee", cx - 26 * s, cy + 70 * s);
    this.P("rKnee", cx + 26 * s, cy + 70 * s);
    this.P("lFoot", cx - 30 * s, cy + 132 * s);
    this.P("rFoot", cx + 30 * s, cy + 132 * s);

    // Bones.
    this.link("head", "neck");
    this.link("neck", "chest");
    this.link("neck", "lShoulder");
    this.link("neck", "rShoulder");
    this.link("lShoulder", "rShoulder", 0.6); // collarbone keeps width
    this.link("lShoulder", "lElbow");
    this.link("rShoulder", "rElbow");
    this.link("lElbow", "lHand");
    this.link("rElbow", "rHand");
    this.link("chest", "hip");
    this.link("hip", "lHip", 0.8);
    this.link("hip", "rHip", 0.8);
    this.link("lHip", "rHip", 0.6);
    this.link("lShoulder", "lHip", 0.5); // torso rigidity
    this.link("rShoulder", "rHip", 0.5);
    this.link("lShoulder", "hip", 0.3);
    this.link("rShoulder", "hip", 0.3);
    this.link("lHip", "lKnee");
    this.link("rHip", "rKnee");
    this.link("lKnee", "lFoot");
    this.link("rKnee", "rFoot");

    // Strings: multi-segment chains so they sag and behave like real string.
    this.strings = [
      this.makeString("head", "head"),
      this.makeString("left", "lHand"),
      this.makeString("right", "rHand"),
    ];
  }

  // Build a chain of free points between a control anchor and an attach point.
  makeString(ctrlKey, attachName, segments = 7) {
    const attach = this.points[attachName];
    const nodes = [];
    for (let i = 0; i < segments; i++) {
      const t = i / (segments - 1);
      const x = attach.x;
      const y = attach.y - (1 - t) * 200 * this.scale;
      nodes.push(new Point(x, y, i === 0)); // node[0] pinned to control
    }
    const links = [];
    const segLen = (200 * this.scale) / (segments - 1);
    for (let i = 0; i < segments - 1; i++) links.push({ a: i, b: i + 1, len: segLen });
    return { ctrlKey, attachName, nodes, links };
  }

  setControl(head, left, right) {
    if (head) this.ctrl.head = head;
    if (left) this.ctrl.left = left;
    if (right) this.ctrl.right = right;
  }

  update(dt) {
    dt = clamp(dt, 0, 1 / 30); // guard against huge steps on tab refocus
    const g = this.gravity * dt * dt;
    const fr = this.friction;

    // Integrate body points.
    for (const k in this.points) {
      const p = this.points[k];
      if (p.pinned) continue;
      const vx = (p.x - p.px) * fr;
      const vy = (p.y - p.py) * fr;
      p.px = p.x;
      p.py = p.y;
      p.x += vx;
      p.y += vy + g;
    }

    // Integrate string nodes (lighter, breezier).
    for (const str of this.strings) {
      const anchor = this.ctrl[str.ctrlKey];
      const first = str.nodes[0];
      first.x = anchor.x;
      first.y = anchor.y;
      first.px = anchor.x;
      first.py = anchor.y;
      for (let i = 1; i < str.nodes.length; i++) {
        const p = str.nodes[i];
        const vx = (p.x - p.px) * 0.99;
        const vy = (p.y - p.py) * 0.99;
        p.px = p.x;
        p.py = p.y;
        p.x += vx;
        p.y += vy + g * 0.5;
      }
    }

    // Relax constraints.
    for (let it = 0; it < this.iterations; it++) {
      this.solveSticks();
      this.solveStrings();
      this.applyLimits();
    }
  }

  solveSticks() {
    for (const s of this.sticks) {
      const a = s.a;
      const b = s.b;
      let dx = b.x - a.x;
      let dy = b.y - a.y;
      let d = Math.hypot(dx, dy) || 0.0001;
      const diff = ((s.len - d) / d) * 0.5 * s.stiffness;
      const ox = dx * diff;
      const oy = dy * diff;
      if (!a.pinned) {
        a.x -= ox;
        a.y -= oy;
      }
      if (!b.pinned) {
        b.x += ox;
        b.y += oy;
      }
    }
  }

  solveStrings() {
    for (const str of this.strings) {
      const nodes = str.nodes;
      for (const l of str.links) {
        const a = nodes[l.a];
        const b = nodes[l.b];
        let dx = b.x - a.x;
        let dy = b.y - a.y;
        let d = Math.hypot(dx, dy) || 0.0001;
        // Strings can only pull (taut), not push — only correct when stretched.
        if (d <= l.len) continue;
        const diff = ((l.len - d) / d) * 0.5;
        const ox = dx * diff;
        const oy = dy * diff;
        if (!a.pinned) {
          a.x -= ox;
          a.y -= oy;
        }
        b.x += ox;
        b.y += oy;
      }
      // Last node tugs the attached body part toward it.
      const last = nodes[nodes.length - 1];
      const bp = this.points[str.attachName];
      let dx = last.x - bp.x;
      let dy = last.y - bp.y;
      bp.x += dx * 0.5;
      bp.y += dy * 0.5;
      last.x = bp.x;
      last.y = bp.y;
    }
  }

  // Keep joints from inverting/over-extending too crazily.
  applyLimits() {
    // nothing strict for now; constraints + string tension keep it stable
  }

  // Points the game checks for hitting targets.
  hitPoints() {
    return [
      this.points.lHand,
      this.points.rHand,
      this.points.lFoot,
      this.points.rFoot,
      this.points.head,
    ];
  }

  // ---- Rendering -------------------------------------------------------

  draw(ctx, t, glow = 0.5) {
    const P = this.points;
    // Strings first (behind puppet), glowing.
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    for (const str of this.strings) {
      ctx.beginPath();
      ctx.moveTo(str.nodes[0].x, str.nodes[0].y);
      for (let i = 1; i < str.nodes.length; i++)
        ctx.lineTo(str.nodes[i].x, str.nodes[i].y);
      ctx.strokeStyle = `hsla(38,100%,${60 + glow * 25}%,${0.35 + glow * 0.3})`;
      ctx.lineWidth = 1.4;
      ctx.stroke();
    }
    ctx.restore();

    // Control bar (the marionette cross) following the hand.
    this.drawControlBar(ctx, glow);

    // Limbs as charred, ember-lit bones.
    const limb = (a, b, w) => this.bone(ctx, P[a], P[b], w, t, glow);
    limb("hip", "chest", 22 * this.scale);
    limb("chest", "neck", 16 * this.scale);
    limb("lShoulder", "rShoulder", 12 * this.scale);
    limb("lHip", "rHip", 12 * this.scale);
    limb("lShoulder", "lElbow", 11 * this.scale);
    limb("lElbow", "lHand", 9 * this.scale);
    limb("rShoulder", "rElbow", 11 * this.scale);
    limb("rElbow", "rHand", 9 * this.scale);
    limb("lHip", "lKnee", 12 * this.scale);
    limb("lKnee", "lFoot", 10 * this.scale);
    limb("rHip", "rKnee", 12 * this.scale);
    limb("rKnee", "rFoot", 10 * this.scale);

    this.drawHead(ctx, P.head, P.neck, t, glow);

    // Glowing joints.
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    for (const name of ["lHand", "rHand", "lFoot", "rFoot"]) {
      const p = P[name];
      const r = 7 * this.scale;
      const g = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, r * 2.2);
      g.addColorStop(0, `hsla(30,100%,75%,${0.7 + glow * 0.3})`);
      g.addColorStop(1, "hsla(20,100%,40%,0)");
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(p.x, p.y, r * 2.2, 0, TAU);
      ctx.fill();
    }
    ctx.restore();
  }

  bone(ctx, a, b, w, t, glow) {
    const mx = (a.x + b.x) / 2;
    const my = (a.y + b.y) / 2;
    const g = ctx.createLinearGradient(a.x, a.y, b.x, b.y);
    g.addColorStop(0, "#2a1410");
    g.addColorStop(0.5, `hsla(18,80%,${22 + glow * 14}%,1)`);
    g.addColorStop(1, "#1a0c0a");
    ctx.strokeStyle = g;
    ctx.lineWidth = w;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
    ctx.stroke();

    // Inner ember crack along the bone.
    ctx.strokeStyle = `hsla(${20 + Math.sin(t * 3 + mx) * 10},100%,${55 + glow * 20}%,${0.5 + glow * 0.3})`;
    ctx.lineWidth = Math.max(1, w * 0.22);
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
    ctx.stroke();
  }

  drawHead(ctx, head, neck, t, glow) {
    const r = 20 * this.scale;
    const ang = Math.atan2(head.y - neck.y, head.x - neck.x) + Math.PI / 2;
    ctx.save();
    ctx.translate(head.x, head.y);
    ctx.rotate(ang);

    // Skull base.
    const g = ctx.createRadialGradient(0, -2, 2, 0, 0, r * 1.4);
    g.addColorStop(0, `hsla(28,40%,${28 + glow * 12}%,1)`);
    g.addColorStop(1, "#160a08");
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, TAU);
    ctx.fill();

    // Jaw.
    ctx.beginPath();
    ctx.moveTo(-r * 0.6, r * 0.5);
    ctx.lineTo(0, r * 1.15);
    ctx.lineTo(r * 0.6, r * 0.5);
    ctx.closePath();
    ctx.fill();

    // Glowing eyes.
    ctx.globalCompositeOperation = "lighter";
    const eye = (ex) => {
      const eg = ctx.createRadialGradient(ex, -2, 0, ex, -2, r * 0.6);
      eg.addColorStop(0, `hsla(${20 + glow * 20},100%,70%,1)`);
      eg.addColorStop(1, "hsla(0,100%,40%,0)");
      ctx.fillStyle = eg;
      ctx.beginPath();
      ctx.arc(ex, -2, r * 0.6, 0, TAU);
      ctx.fill();
    };
    eye(-r * 0.42);
    eye(r * 0.42);
    ctx.restore();
  }

  drawControlBar(ctx, glow) {
    const h = this.ctrl.head;
    const l = this.ctrl.left;
    const r = this.ctrl.right;
    const cx = (l.x + r.x) / 2;
    const cy = (l.y + r.y) / 2;
    ctx.save();
    ctx.lineCap = "round";
    // Cross beams.
    ctx.strokeStyle = `hsla(30,45%,${30 + glow * 12}%,0.95)`;
    ctx.lineWidth = 7 * this.scale;
    ctx.beginPath();
    ctx.moveTo(l.x, l.y);
    ctx.lineTo(r.x, r.y);
    ctx.moveTo(cx, cy - 26 * this.scale);
    ctx.lineTo(cx, cy + 14 * this.scale);
    ctx.stroke();
    // Glow rim.
    ctx.globalCompositeOperation = "lighter";
    ctx.strokeStyle = `hsla(34,100%,60%,${0.25 + glow * 0.4})`;
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.moveTo(l.x, l.y);
    ctx.lineTo(r.x, r.y);
    ctx.stroke();
    // Anchor knobs.
    for (const p of [h, l, r]) {
      const gg = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, 10);
      gg.addColorStop(0, "hsla(40,100%,75%,0.9)");
      gg.addColorStop(1, "hsla(20,100%,45%,0)");
      ctx.fillStyle = gg;
      ctx.beginPath();
      ctx.arc(p.x, p.y, 10, 0, TAU);
      ctx.fill();
    }
    ctx.restore();
  }
}
