const wrap = (v, m) => ((v % m) + m) % m;
const TAU = Math.PI * 2;

/**
 * Rain and lightning. Only for looks: it rains when a boss comes, and in some waves in between.
 * Drops belong to the world, not to the screen, so they stream past when you run.
 */
export class Weather {
  constructor() {
    this.rain = 0; // how hard it rains, 0..1
    this.want = 0;
    this.glow = 0; // how bright lightning makes the sky right now, 0..1
    this.t = 0;
    this._next = 6;
    this._bolt = -9;
  }

  /** `strikes`: may lightning light up the screen? `onStrike` is called for each. */
  update(dt, strikes, onStrike) {
    this.t += dt;
    this.rain += Math.sign(this.want - this.rain) * Math.min(Math.abs(this.want - this.rain), dt * (this.want > this.rain ? 0.35 : 0.22));
    if (this.rain > 0.45 && (this._next -= dt) <= 0) {
      this._next = 7 + Math.random() * 12;
      if (strikes) this._bolt = this.t;
      onStrike?.();
    }
    const u = this.t - this._bolt; // it flickers: one flash and a weaker second one
    this.glow = u < 1.2 ? Math.min(1, Math.exp(-u * 11) + (u > 0.16 ? 0.75 * Math.exp((0.16 - u) * 6) : 0)) : 0;
  }

  /** In world coordinates, over everything that stands there. `q`: how much decoration (0..1). */
  draw(ctx, cam, q) {
    if (this.rain < 0.02 || !q) return;
    const vw = cam.worldViewW + 160, vh = cam.worldViewH + 160, x0 = cam.x - vw / 2, y0 = cam.y - vh / 2, t = this.t, n = Math.round(200 * q * this.rain * Math.min(1.4, (vw * vh) / 1.1e6));
    ctx.lineCap = 'butt';
    ctx.beginPath();
    for (let i = 0; i < n; i++) { // streaks, falling a little to the left
      const v = 760 + ((i * 37) % 11) * 26, x = x0 + wrap(i * 173.3 - t * 150 - x0, vw), y = y0 + wrap(i * 311.7 + t * v - y0, vh), l = 15 + (i % 5) * 3;
      ctx.moveTo(x, y); ctx.lineTo(x + l * 0.19, y - l);
    }
    ctx.globalAlpha = 0.34; ctx.strokeStyle = '#cfe4ff'; ctx.lineWidth = 1.4; ctx.stroke();
    ctx.beginPath();
    for (let i = 0, m = Math.round(n * 0.24); i < m; i++) { // where they hit the ground
      const u = t * 2.6 + i * 0.618, k = Math.floor(u), f = u - k, x = x0 + wrap(k * 769.1 + i * 431.7 - x0, vw), y = y0 + wrap(k * 523.3 + i * 277.9 - y0, vh), r = 1.5 + f * 6.5;
      if (f > 0.6) continue;
      ctx.moveTo(x + r, y); ctx.ellipse(x, y, r, r * 0.5, 0, 0, TAU);
    }
    ctx.globalAlpha = 0.3; ctx.lineWidth = 1; ctx.stroke();
    ctx.globalAlpha = 1;
  }
}
