// particles.js — foxfire sparks, bell bursts and drifting cherry petals.
// A single pooled particle field keeps the shrine alive without allocations
// in the hot loop. Visual randomness here is cosmetic only; gameplay and
// maze generation stay fully seeded.

(function () {
"use strict";
/** Pooled 2D particle system drawn in world space. */
class ParticleField {
  constructor(capacity = 900) {
    this.capacity = capacity;
    this.particles = [];
  }

  /** Add one particle, recycling the oldest when the pool is full. */
  spawn(particle) {
    if (this.particles.length >= this.capacity) this.particles.shift();
    this.particles.push({
      x: 0, y: 0, vx: 0, vy: 0, life: 0, maxLife: 1,
      size: 3, color: "#9be7ff", gravity: 0, drag: 0, glow: true,
      ...particle,
    });
  }

  /** A radial burst (bell chime, gem pickup, wisp hit). */
  burst(x, y, { count = 26, color = "#ffd76a", speed = 150, size = 3.4, life = 0.8 } = {}) {
    for (let i = 0; i < count; i++) {
      const angle = (i / count) * Math.PI * 2 + Math.random() * 0.5;
      const velocity = speed * (0.35 + Math.random() * 0.85);
      this.spawn({
        x, y,
        vx: Math.cos(angle) * velocity,
        vy: Math.sin(angle) * velocity - 30,
        life: 0,
        maxLife: life * (0.6 + Math.random() * 0.7),
        size: size * (0.6 + Math.random() * 0.9),
        color,
        gravity: 60,
        drag: 2.2,
      });
    }
  }

  /** One foxfire mote trailing behind the running fox. */
  trailMote(x, y, color = "#7fe3ff") {
    this.spawn({
      x: x + (Math.random() - 0.5) * 10,
      y: y + (Math.random() - 0.5) * 10,
      vx: (Math.random() - 0.5) * 26,
      vy: -18 - Math.random() * 30,
      life: 0,
      maxLife: 0.55 + Math.random() * 0.5,
      size: 2.4 + Math.random() * 3.2,
      color,
      drag: 1.4,
    });
  }

  /** A slow ember rising from the torii portal or a stone lantern. */
  risingEmber(x, y, color = "#ffb35c") {
    this.spawn({
      x: x + (Math.random() - 0.5) * 26,
      y,
      vx: (Math.random() - 0.5) * 16,
      vy: -34 - Math.random() * 44,
      life: 0,
      maxLife: 1.1 + Math.random() * 0.9,
      size: 1.8 + Math.random() * 2.6,
      color,
      drag: 0.4,
    });
  }

  /** Advance every particle by dt seconds and cull the dead. */
  update(dt) {
    const alive = [];
    for (const p of this.particles) {
      p.life += dt;
      if (p.life >= p.maxLife) continue;
      const dragFactor = Math.max(0, 1 - p.drag * dt);
      p.vx *= dragFactor;
      p.vy = p.vy * dragFactor + p.gravity * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      alive.push(p);
    }
    this.particles = alive;
  }

  /** Draw all particles, offset by the camera. */
  draw(ctx, cameraX, cameraY) {
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    for (const p of this.particles) {
      const fade = 1 - p.life / p.maxLife;
      ctx.globalAlpha = Math.min(1, fade * 1.6) * 0.9;
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x - cameraX, p.y - cameraY, p.size * (0.5 + fade * 0.7), 0, Math.PI * 2);
      ctx.fill();
      if (p.glow) {
        ctx.globalAlpha *= 0.35;
        ctx.beginPath();
        ctx.arc(p.x - cameraX, p.y - cameraY, p.size * 2.6, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.restore();
  }

  /** Remove every particle (depth change, restart). */
  clear() {
    this.particles = [];
  }
}

/**
 * Cherry petals drifting across the whole view. Positions are a pure
 * function of time and index, so the fall is smooth and allocation-free.
 */
function drawDriftingPetals(ctx, time, viewWidth, viewHeight) {
  ctx.save();
  for (let i = 0; i < 42; i++) {
    const speed = 14 + (i % 7) * 4;
    const x = ((i * 173.3 + time * speed) % (viewWidth + 60)) - 30;
    const y = ((i * 97.7 + time * (9 + (i % 5) * 3)) % (viewHeight + 40)) - 20;
    const sway = Math.sin(time * 1.3 + i * 1.7) * 9;
    const angle = time * (0.6 + (i % 4) * 0.22) + i;
    ctx.save();
    ctx.translate(x + sway, y);
    ctx.rotate(angle);
    ctx.globalAlpha = 0.30 + (i % 3) * 0.13;
    ctx.fillStyle = i % 4 === 0 ? "#ffd9e8" : "#f7b8d0";
    ctx.beginPath();
    ctx.ellipse(0, 0, 5.2, 3.1, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
  ctx.restore();
}

/** Fireflies: tiny cyan lights pulsing over the dark parts of the shrine. */
function drawFireflies(ctx, time, cameraX, cameraY, viewWidth, viewHeight) {
  ctx.save();
  ctx.globalCompositeOperation = "lighter";
  for (let i = 0; i < 34; i++) {
    const baseX = ((i * 211.7) % 1600) + Math.sin(time * 0.4 + i * 2.1) * 26;
    const baseY = ((i * 137.9) % 1100) + Math.cos(time * 0.33 + i * 1.3) * 20;
    const x = ((baseX - cameraX * 0.55) % (viewWidth + 80) + viewWidth + 80) % (viewWidth + 80) - 40;
    const y = ((baseY - cameraY * 0.55) % (viewHeight + 80) + viewHeight + 80) % (viewHeight + 80) - 40;
    const pulse = 0.35 + 0.65 * Math.max(0, Math.sin(time * 1.8 + i * 2.7));
    ctx.globalAlpha = pulse * 0.75;
    ctx.fillStyle = "#a8f4ff";
    ctx.beginPath();
    ctx.arc(x, y, 1.9, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = pulse * 0.22;
    ctx.beginPath();
    ctx.arc(x, y, 6.5, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

Object.assign(window.Kitsunebi, { ParticleField, drawDriftingPetals, drawFireflies });
})();
