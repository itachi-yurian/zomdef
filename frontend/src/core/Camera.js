import { WORLD_SIZE } from '@zd/shared';

const JUMP = 1500; // units: what is further away than this is shown at once (watching somebody else, on a big map)

/** Smooth-follow camera with world-boundary clamping. Pure maths (no DOM) => unit-testable. */
export class Camera {
  /** `size`: how big the world is. */
  constructor(size = WORLD_SIZE) {
    this.size = size;
    this.x = this.y = size / 2;
    this.zoom = 1;
    this.minZoom = 0.7;
    this.maxZoom = 1.8;
    this.viewW = 800; // CSS pixels
    this.viewH = 600;
    this.scale = 1; // world unit -> CSS pixel
    this.snapNext = true;
  }

  resize(w, h) {
    this.viewW = w;
    this.viewH = h;
    this._updateScale();
  }

  setZoom(z) {
    this.zoom = Math.max(this.minZoom, Math.min(this.maxZoom, z));
    this._updateScale();
  }

  // The UI scales independently of the world: the base scale shows ~720 world units across the
  // short side of a big screen and ~600 on a phone (so characters stay big enough to read), then
  // the player's zoom multiplies it.
  _updateScale() {
    const short = Math.min(this.viewW, this.viewH);
    const ref = Math.max(600, Math.min(720, 600 + (short - 400) * 0.6));
    const base = Math.max(0.45, short / ref);
    this.scale = base * this.zoom;
  }

  /** Visible world size in world units. */
  get worldViewW() { return this.viewW / this.scale; }
  get worldViewH() { return this.viewH / this.scale; }

  _clamp(x, y) {
    const hw = this.worldViewW / 2, hh = this.worldViewH / 2, S = this.size;
    const cx = hw * 2 >= S ? S / 2 : Math.max(hw, Math.min(S - hw, x));
    const cy = hh * 2 >= S ? S / 2 : Math.max(hh, Math.min(S - hh, y));
    return [cx, cy];
  }

  follow(tx, ty, dt) {
    const [cx, cy] = this._clamp(tx, ty);
    if (this.snapNext || Math.hypot(cx - this.x, cy - this.y) > JUMP) {
      this.x = cx; this.y = cy; this.snapNext = false;
      return;
    }
    const k = 1 - Math.exp(-9 * dt); // frame-rate independent smoothing
    this.x += (cx - this.x) * k;
    this.y += (cy - this.y) * k;
    [this.x, this.y] = this._clamp(this.x, this.y);
  }

  worldToScreenX(wx) { return (wx - this.x) * this.scale + this.viewW / 2; }
  worldToScreenY(wy) { return (wy - this.y) * this.scale + this.viewH / 2; }
  screenToWorldX(sx) { return (sx - this.viewW / 2) / this.scale + this.x; }
  screenToWorldY(sy) { return (sy - this.viewH / 2) / this.scale + this.y; }

  /** Is a circle/box (world units) within the view? Used to cull rendering. */
  sees(x, y, r) {
    const hw = this.worldViewW / 2 + r, hh = this.worldViewH / 2 + r;
    return Math.abs(x - this.x) <= hw && Math.abs(y - this.y) <= hh;
  }
}
