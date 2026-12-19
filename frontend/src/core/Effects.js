const TAU = Math.PI * 2;

/** Short-lived visual effects (hit sparks, numbers, rings). Pooled: no per-frame allocation once warm. */
export class Effects {
  constructor() {
    this.list = [];
    this.pool = [];
    this.low = false; // Low graphics: skip purely decorative particles (numbers and warning rings stay)
  }

  add(kind, x, y, ttl, data = null) {
    if (this.low && (kind === 'spark' || kind === 'flash' || (kind === 'disc' && ttl < 0.5))) return null;
    const e = this.pool.pop() ?? {};
    e.kind = kind; e.x = x; e.y = y; e.age = 0; e.ttl = ttl; e.data = data;
    this.list.push(e);
    if (this.list.length > 300) this.pool.push(this.list.shift());
    return e;
  }

  update(dt) {
    const l = this.list;
    for (let i = l.length - 1; i >= 0; i--) {
      const e = l[i];
      e.age += dt;
      if (e.age >= e.ttl) { l[i] = l[l.length - 1]; l.pop(); this.pool.push(e); }
    }
  }

  /** Draw in world space; `cam` is used for culling and constant-size text. */
  draw(ctx, cam) {
    let font = ''; // setting ctx.font is slow (Safari parses it each time): only when it changes
    for (const e of this.list) {
      if (!cam.sees(e.x, e.y, 160)) continue;
      const t = e.age / e.ttl;
      switch (e.kind) {
        case 'num': { // floating damage / gain numbers
          const fs = (e.data.size ?? 14) / cam.scale;
          const f = `900 ${Math.round(fs * 2) / 2}px "Trebuchet MS", system-ui, sans-serif`;
          if (f !== font) { ctx.font = f; font = f; }
          ctx.textAlign = 'center';
          ctx.globalAlpha = 1 - t * t;
          ctx.lineWidth = 3 / cam.scale; ctx.strokeStyle = '#1d2b3a'; ctx.lineJoin = 'round';
          const y = e.y - 10 - t * 26;
          ctx.strokeText(e.data.text, e.x, y);
          ctx.fillStyle = e.data.color;
          ctx.fillText(e.data.text, e.x, y);
          ctx.globalAlpha = 1;
          break;
        }
        case 'ring':
          ctx.globalAlpha = (1 - t) * 0.8;
          ctx.strokeStyle = e.data.color; ctx.lineWidth = 3 / cam.scale;
          ctx.beginPath(); ctx.arc(e.x, e.y, e.data.r * (0.3 + 0.7 * t), 0, TAU); ctx.stroke();
          ctx.globalAlpha = 1;
          break;
        case 'disc':
          ctx.globalAlpha = (1 - t) * 0.55;
          ctx.fillStyle = e.data.color;
          ctx.beginPath(); ctx.arc(e.x, e.y, e.data.r * (0.4 + 0.6 * Math.sqrt(t)), 0, TAU); ctx.fill();
          ctx.globalAlpha = 1;
          break;
        case 'spark': {
          ctx.globalAlpha = 1 - t;
          ctx.fillStyle = e.data.color ?? '#fff3a8';
          for (let i = 0; i < 5; i++) {
            const a = (i / 5) * TAU + e.data.seed, d = 4 + t * 14;
            ctx.beginPath(); ctx.arc(e.x + Math.cos(a) * d, e.y + Math.sin(a) * d, 2.2 * (1 - t) + 0.6, 0, TAU); ctx.fill();
          }
          ctx.globalAlpha = 1;
          break;
        }
        case 'swing':
          ctx.globalAlpha = (1 - t) * 0.7;
          ctx.strokeStyle = e.data.hit ? '#fff3a8' : '#ffffff'; ctx.lineWidth = 4 / cam.scale;
          ctx.beginPath(); ctx.arc(e.x, e.y, 30 + t * 8, e.data.a - 0.8 + t * 0.4, e.data.a + 0.8 + t * 0.4); ctx.stroke();
          ctx.globalAlpha = 1;
          break;
        case 'flash':
          ctx.globalAlpha = (1 - t) * 0.9;
          ctx.fillStyle = '#ffe8a0';
          ctx.beginPath(); ctx.arc(e.x + Math.cos(e.data.a) * 20, e.y + Math.sin(e.data.a) * 20, 6 * (1 - t) + 2, 0, TAU); ctx.fill();
          ctx.globalAlpha = 1;
          break;
        default: break;
      }
    }
  }
}
