const wrap = (v, m) => ((v % m) + m) % m;
const TAU = Math.PI * 2;
/** How fast the air drifts (to the right, down) and how much faster it does in a storm. */
const DRIFT = { snow: [34, 66, 330, 130], dust: [150, 16, 520, 30], ash: [14, 30, 0, 0], embers: [18, 26, 360, 40], mist: [11, 3, 0, 0] }, CALM = [0, 0, 0, 0];

/**
 * The weather of a world (`{ air, storm }`, see art/worlds.js). Only for looks.
 *   air    what is always about: snow (falling snow), dust (sand blown along the ground), ash, embers (ash, and sparks
 *          that rise), mist; or nothing
 *   storm  what comes with a boss and in some waves in between: rain with lightning, a blizzard (snow), a sandstorm
 *          (dust) or a storm of ash and sparks
 * Drops and flakes belong to the world, not to the screen, so they stream past when you run.
 */
export class Weather {
  constructor({ air = null, storm = 'rain' } = {}) {
    this.air = air;
    this.kind = storm;
    this.force = 0; // how hard the storm blows, 0..1
    this.want = 0;
    this.glow = 0; // how bright lightning makes the sky right now, 0..1
    this.t = 0;
    this._next = 6;
    this._bolt = -9;
    this._x = 0; // how far the wind has carried the flakes: it changes speed, they must not jump
    this._y = 0;
  }

  get rain() { return this.kind === 'rain' ? this.force : 0; }
  /** How hard it blows in the storms without rain. */
  get gale() { return this.kind === 'rain' ? 0 : this.force; }

  /** `strikes`: may lightning light up the screen? `onStrike` is called for each. */
  update(dt, strikes, onStrike) {
    this.t += dt;
    this.force += Math.sign(this.want - this.force) * Math.min(Math.abs(this.want - this.force), dt * (this.want > this.force ? 0.35 : 0.22));
    const g = this.gale, [x, y, gx, gy] = DRIFT[this.air] ?? CALM;
    this._x += dt * (x + gx * g); this._y += dt * (y + gy * g);
    if (this.rain > 0.45 && (this._next -= dt) <= 0) {
      this._next = 7 + Math.random() * 12;
      if (strikes) this._bolt = this.t;
      onStrike?.();
    }
    const u = this.t - this._bolt; // it flickers: one flash and a weaker second one
    this.glow = u < 1.2 ? Math.min(1, Math.exp(-u * 11) + (u > 0.16 ? 0.75 * Math.exp((0.16 - u) * 6) : 0)) : 0;
  }

  /** In world coordinates, over everything that stands there. `q`: how much decoration (0..1). `night`: how dark it is. */
  draw(ctx, cam, q, art, night = 0) {
    if (!q) return;
    const vw = cam.worldViewW + 160, vh = cam.worldViewH + 160, x0 = cam.x - vw / 2, y0 = cam.y - vh / 2, much = q * Math.min(1.4, (vw * vh) / 1.1e6);
    if (this.air === 'dust') this._dust(ctx, x0, y0, vw, vh, much, art);
    else if (this.air === 'mist') this._gusts(ctx, x0, y0, vw, vh, art, '#d2e6c6', 0.34 * (1 - night * 0.8), 0.07 * (1 - night), '#bcd6b0'); // (by night it is part of the light: see Renderer)
    else if (this.air) this._flakes(ctx, x0, y0, vw, vh, much, art);
    if (this.air === 'embers') this._embers(ctx, x0, y0, vw, vh, much, art);
    if (this.rain > 0.02) this._rain(ctx, x0, y0, vw, vh, much);
    ctx.globalAlpha = 1;
  }

  _rain(ctx, x0, y0, vw, vh, much) {
    const t = this.t, n = Math.round(200 * this.rain * much);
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
  }

  /** Snow (or ash) in three sizes, the big ones nearer and faster; a blizzard drives it sideways in white gusts. */
  _flakes(ctx, x0, y0, vw, vh, much, art) {
    const ash = this.air !== 'snow', g = this.gale, t = this.t, n = Math.round((ash ? 46 + 90 * g : 105 + 190 * g) * much);
    ctx.fillStyle = ash ? '#3c3a3a' : '#ffffff';
    for (let k = 0; k < 3; k++) {
      const near = 0.72 + k * 0.38, r = (ash ? 0.9 : 1.15) + k * (ash ? 0.45 : 0.85), long = g > 0.25 && !ash;
      ctx.beginPath();
      for (let i = k; i < n; i += 3) {
        const sway = Math.sin(t * (0.7 + (i % 7) * 0.13) + i * 1.9) * (14 + (i % 5) * 4) * (1 - g * 0.7);
        const x = x0 + wrap(i * 173.3 - this._x * near + sway - x0, vw), y = y0 + wrap(i * 311.7 + this._y * near - y0, vh);
        if (long) { const l = g * (9 + k * 7); ctx.moveTo(x, y); ctx.lineTo(x + l, y - l * 0.42); } else if (ash) ctx.rect(x, y, r * 2, r * (1.1 + Math.sin(t * 3 + i))); else { ctx.moveTo(x + r, y); ctx.arc(x, y, r, 0, TAU); }
      }
      ctx.globalAlpha = (ash ? 0.5 : 0.82) - k * 0.07;
      if (long) { ctx.strokeStyle = '#ffffff'; ctx.lineCap = 'round'; ctx.lineWidth = r * 1.7; ctx.stroke(); } else ctx.fill();
    }
    if (g > 0.05 && ash) this._gusts(ctx, x0, y0, vw, vh, art, '#6a5a60', g * 0.66, g * 0.2, '#4a3034');
    else if (g > 0.05) this._gusts(ctx, x0, y0, vw, vh, art, '#f2f8ff', g * 0.62, g * 0.17, '#e6f0ff');
  }

  /** Sparks that rise from the lava, sway and go out; a storm blows them along. */
  _embers(ctx, x0, y0, vw, vh, much, art) {
    const g = this.gale, t = this.t, n = Math.round((20 + 60 * g) * much), im = art.ember('#ff7a1a');
    ctx.globalCompositeOperation = 'lighter';
    for (let i = 0; i < n; i++) {
      const near = 0.7 + (i % 5) * 0.16, sway = Math.sin(t * (0.9 + (i % 7) * 0.17) + i * 2.1) * (12 + (i % 4) * 6) * (1 - g * 0.6);
      const x = x0 + wrap(i * 271.7 + this._x * near + sway - x0, vw), y = y0 + wrap(i * 193.1 - t * (26 + (i % 6) * 7) * near - y0, vh), s = 5 + (i % 4) * 2.2;
      ctx.globalAlpha = 0.35 + 0.6 * Math.max(0, Math.sin(t * (2 + (i % 5) * 0.4) + i * 1.3));
      ctx.drawImage(im, x - s, y - s, s * 2, s * 2);
    }
    ctx.globalCompositeOperation = 'source-over';
  }

  /** Sand blown along: thin streaks, and in a storm rolling clouds that tint everything. */
  _dust(ctx, x0, y0, vw, vh, much, art) {
    const g = this.gale, n = Math.round((26 + 170 * g) * much);
    ctx.lineCap = 'round';
    for (let k = 0; k < 2; k++) {
      ctx.beginPath();
      for (let i = k; i < n; i += 2) {
        const near = 0.8 + ((i * 37) % 11) * 0.06 + k * 0.2, x = x0 + wrap(i * 173.3 - this._x * near - x0, vw), y = y0 + wrap(i * 311.7 + this._y * near + Math.sin(this._x * 0.012 + i) * 9 - y0, vh), l = 13 + (i % 5) * 5 + g * 26;
        ctx.moveTo(x, y); ctx.lineTo(x + l, y - 1.6);
      }
      ctx.globalAlpha = 0.3 + 0.16 * g; ctx.strokeStyle = k ? '#fff0c8' : '#a8683a'; ctx.lineWidth = k ? 1.5 : 1.1; ctx.stroke();
    }
    this._gusts(ctx, x0, y0, vw, vh, art, '#f0c98a', 0.1 + g * 0.6, g * 0.24, '#d99a4c');
  }

  /** Clouds of it rolling by (`a`), and a veil over everything (`veil`). */
  _gusts(ctx, x0, y0, vw, vh, art, color, a, veil, tone) {
    if (veil > 0.01) { ctx.globalAlpha = veil; ctx.fillStyle = tone; ctx.fillRect(x0, y0, vw, vh); }
    if (!art || a < 0.02) return;
    const im = art.tint('fog', color), w = vw + 700, h = vh + 260;
    for (let i = 0; i < 5; i++) {
      const x = x0 - 350 + wrap(i * 761 - this._x * (0.75 + i * 0.07) - x0, w), y = y0 - 130 + wrap(i * 433 + this._y * 0.3 + Math.sin(this.t * 0.4 + i) * 40 - y0, h);
      ctx.globalAlpha = a * (0.6 + 0.3 * Math.sin(this.t * 0.7 + i * 2));
      ctx.drawImage(im, x - 380, y - 130, 760, 260);
    }
  }
}
