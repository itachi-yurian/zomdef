import { WORLD_SIZE } from '@zd/shared';

/** Smooth-follow camera with world-boundary clamping. Pure maths (no DOM) => unit-testable. */
export class Camera {
  constructor() {
    this.x = WORLD_SIZE / 2;
    this.y = WORLD_SIZE / 2;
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

  // The UI scales independently of the world: base scale keeps ~720 world units of the
  // short screen side visible on any device, then the player's zoom multiplies it.
  _updateScale() {
    const base = Math.max(0.45, Math.min(this.viewW, this.viewH) / 720);
    this.scale = base * this.zoom;
  }

  /** Visible world size in world units. */
  get worldViewW() { return this.viewW / this.scale; }
  get worldViewH() { return this.viewH / this.scale; }

  _clamp(x, y) {
    const hw = this.worldViewW / 2, hh = this.worldViewH / 2;
    const cx = hw * 2 >= WORLD_SIZE ? WORLD_SIZE / 2 : Math.max(hw, Math.min(WORLD_SIZE - hw, x));
    const cy = hh * 2 >= WORLD_SIZE ? WORLD_SIZE / 2 : Math.max(hh, Math.min(WORLD_SIZE - hh, y));
    return [cx, cy];
  }

  follow(tx, ty, dt) {
    const [cx, cy] = this._clamp(tx, ty);
    if (this.snapNext) {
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
