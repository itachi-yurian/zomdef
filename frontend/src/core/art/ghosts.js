import { Pen } from './sheets.js';

/**
 * Tinted copies of sprites that are only needed for one frame: the white blink of a hit, warning colours,
 * dash afterimages. They are collected on one scratch page before the scene is drawn, because
 * switching back and forth between two canvases is what makes this kind of effect slow.
 */
const SIZE = 1024;

export class Ghosts {
  constructor() {
    this.page = document.createElement('canvas');
    this.page.width = this.page.height = SIZE;
    this.g = this.page.getContext('2d');
    this.pen = new Pen();
    this.cells = [];
    this.n = 0;
    this.x = this.y = this.h = 0;
  }

  /** Start a new frame. */
  begin() {
    if (this.n) {
      this.g.setTransform(1, 0, 0, 1, 0, 0);
      this.g.clearRect(0, 0, SIZE, Math.min(SIZE, this.y + this.h));
    }
    this.n = this.x = this.y = this.h = 0;
  }

  _room(w, h) {
    if (this.x + w > SIZE) { this.x = 0; this.y += this.h; this.h = 0; }
    if (this.y + h > SIZE || w > SIZE) return null;
    const c = this.cells[this.n] ?? (this.cells[this.n] = { page: this.page, x: 0, y: 0, w: 0, h: 0, ax: 0, ay: 0, s: 1 });
    this.n++;
    c.x = this.x; c.y = this.y; c.w = w; c.h = h;
    this.x += w; this.h = Math.max(this.h, h);
    return c;
  }

  _paint(c, color) { // 'source-atop' colours what is there and leaves the rest of the page alone
    const g = this.g;
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.globalCompositeOperation = 'source-atop';
    g.fillStyle = color;
    g.fillRect(c.x, c.y, c.w, c.h);
    g.globalCompositeOperation = 'source-over';
    return c;
  }

  /** Frame `i` of a sheet in one flat colour, for Pen.cell (null when the page is full or the sheet missing). */
  frame(sh, i, color) {
    if (sh.img === null || i < 0) return null;
    const f = sh.f, o = i * 6, c = this._room(f[o + 2], f[o + 3]);
    if (!c) return null;
    c.ax = f[o + 4] / 8; c.ay = f[o + 5] / 8; c.s = sh.s;
    this.g.setTransform(1, 0, 0, 1, 0, 0);
    this.g.drawImage(sh.img, f[o], f[o + 1], c.w, c.h, c.x, c.y, c.w, c.h);
    return this._paint(c, color);
  }

  /** Everything `draw(pen, ctx)` paints around the world point (x, y) — `side` units left and right, `up` above, `down` below — tinted. */
  shot(draw, x, y, side, up, down, s, color) {
    const c = this._room(Math.ceil(side * 2 * s), Math.ceil((up + down) * s));
    if (!c) return null;
    c.ax = side * s; c.ay = up * s; c.s = s;
    this.pen.view(s, c.x + c.ax - x * s, c.y + c.ay - y * s);
    draw(this.pen, this.g);
    return this._paint(c, color);
  }
}
