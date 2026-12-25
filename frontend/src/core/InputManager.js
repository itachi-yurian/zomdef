/**
 * Keyboard + mouse + touch input. Produces *intent* only (movement vector, aim angle).
 *  - PC:     WASD / arrows, mouse aim, wheel zoom
 *  - Mobile: virtual joystick on the left half (fixed bottom-left base, or floating where the thumb lands),
 *            aim-drag on the right half; the HUD's Attack button doubles as an aim stick (see HUD). In build mode only
 *            the place of the joystick is for walking (`walks`): a finger anywhere else builds
 * Pointer events are used so that multi-touch (move with one thumb, aim with another) works.
 */
export class InputManager {
  constructor(target, { joystickEl, knobEl, onZoom, onEscape, onKey, onKeyUp, onBlur, onPointer, onTap, onTouchMode, walks, settings = {} }) {
    this.target = target;
    this.keys = new Set();
    this.mouse = { x: 0, y: 0, active: false };
    this.touchMode = false;
    this.stick = { id: null, ox: 0, oy: 0, x: 0, y: 0 };
    this.aimTouch = { id: null, x: 0, y: 0, active: false };
    this.joystickEl = joystickEl;
    this.knobEl = knobEl;
    this.onZoom = onZoom;
    this.onEscape = onEscape;
    this.onKey = onKey;
    this.onKeyUp = onKeyUp;
    this.onBlur = onBlur; // the window or the app is not in front any more: whatever is held is let go
    this.onPointer = onPointer; // (type 'down'|'up'|'move'|'cancel', {x,y,button,touch})
    this.walks = walks ?? ((x) => x < window.innerWidth * 0.5); // is a finger that comes down here for walking?
    this.onTap = onTap; // touch tap without drag: (x, y)
    this.mouse.down = false;
    this.maxRadius = 56;
    this.settings = settings;
    this.onTouchMode = onTouchMode;
    this.aimStick = null; // angle from the Attack button's aim stick (touch), or null
    this._bind();
  }

  _bind() {
    const t = this.target;
    this._h = {
      kd: (e) => {
        if (e.code === 'Escape') { this.onEscape?.(); return; }
        if (isTyping(e)) return;
        if (!this.keys.has(e.code) && this.onKey?.(e.code, e)) e.preventDefault();
        this.keys.add(e.code);
        if (e.code.startsWith('Arrow') || e.code === 'Space') e.preventDefault();
      },
      ku: (e) => { this.keys.delete(e.code); this.onKeyUp?.(e.code); },
      blur: () => { this.keys.clear(); this.mouse.down = false; this.aimStick = null; this._releaseStick(); this.onBlur?.(); },
      wheel: (e) => { e.preventDefault(); this.onZoom?.(e.deltaY < 0 ? 1.1 : 1 / 1.1); },
      pd: (e) => this._down(e),
      pm: (e) => this._move(e),
      pu: (e) => this._up(e),
      ctx: (e) => e.preventDefault(),
      gesture: (e) => e.preventDefault(), // iOS pinch-zoom
    };
    window.addEventListener('keydown', this._h.kd);
    window.addEventListener('keyup', this._h.ku);
    window.addEventListener('blur', this._h.blur);
    document.addEventListener('visibilitychange', this._h.blur); // app switched away: never leave the stick "held"
    t.addEventListener('wheel', this._h.wheel, { passive: false });
    t.addEventListener('pointerdown', this._h.pd);
    t.addEventListener('pointermove', this._h.pm);
    t.addEventListener('pointerup', this._h.pu);
    t.addEventListener('pointercancel', this._h.pu);
    t.addEventListener('contextmenu', this._h.ctx);
    document.addEventListener('gesturestart', this._h.gesture);
  }

  destroy() {
    const t = this.target;
    window.removeEventListener('keydown', this._h.kd);
    window.removeEventListener('keyup', this._h.ku);
    window.removeEventListener('blur', this._h.blur);
    document.removeEventListener('visibilitychange', this._h.blur);
    t.removeEventListener('wheel', this._h.wheel);
    t.removeEventListener('pointerdown', this._h.pd);
    t.removeEventListener('pointermove', this._h.pm);
    t.removeEventListener('pointerup', this._h.pu);
    t.removeEventListener('pointercancel', this._h.pu);
    t.removeEventListener('contextmenu', this._h.ctx);
    document.removeEventListener('gesturestart', this._h.gesture);
    this._releaseStick();
  }

  _down(e) {
    if (e.pointerType === 'mouse') {
      this.mouse.active = true; this._mouse(e);
      if (e.button === 0) this.mouse.down = true;
      this.onPointer?.('down', { x: e.clientX, y: e.clientY, button: e.button, touch: false });
      return;
    }
    this.setTouchMode(true);
    e.preventDefault();
    const left = this.walks(e.clientX, e.clientY);
    if (left && this.stick.id === null) {
      this.stick.id = e.pointerId;
      let ox = e.clientX, oy = e.clientY;
      const el = this.joystickEl;
      if (el && this.fixedStick && !el.hidden) { // thumb landed on (or near) the fixed base: anchor there
        const r = el.getBoundingClientRect();
        const cx = r.left + r.width / 2, cy = r.top + r.height / 2;
        if (Math.hypot(ox - cx, oy - cy) <= r.width * 0.95) { ox = cx; oy = cy; }
      }
      if (el) this.maxRadius = Math.max(40, (el.offsetWidth || 136) * 0.4);
      this.stick.ox = ox; this.stick.oy = oy;
      this.stick.x = e.clientX; this.stick.y = e.clientY;
      this.target.setPointerCapture?.(e.pointerId);
      this._drawStick();
    } else if (!left && this.aimTouch.id === null) {
      this.aimTouch = { id: e.pointerId, x: e.clientX, y: e.clientY, active: true, sx: e.clientX, sy: e.clientY, t0: performance.now() };
      this.onPointer?.('down', { x: e.clientX, y: e.clientY, button: 0, touch: true });
      this.target.setPointerCapture?.(e.pointerId);
    }
  }

  _move(e) {
    if (e.pointerType === 'mouse') { this._mouse(e); this.onPointer?.('move', { x: e.clientX, y: e.clientY, button: 0, touch: false }); return; }
    if (e.pointerId === this.stick.id) { this.stick.x = e.clientX; this.stick.y = e.clientY; this._drawStick(); }
    else if (e.pointerId === this.aimTouch.id) { this.aimTouch.x = e.clientX; this.aimTouch.y = e.clientY; this.onPointer?.('move', { x: e.clientX, y: e.clientY, button: 0, touch: true }); }
  }

  _up(e) {
    if (e.pointerType === 'mouse') {
      if (e.button === 0) this.mouse.down = false;
      this.onPointer?.('up', { x: e.clientX, y: e.clientY, button: e.button, touch: false });
      return;
    }
    if (e.pointerId === this.stick.id) this._releaseStick();
    else if (e.pointerId === this.aimTouch.id) {
      const a = this.aimTouch;
      const off = e.type === 'pointercancel';
      if (!off && performance.now() - a.t0 < 280 && Math.hypot(a.x - a.sx, a.y - a.sy) < 14) this.onTap?.(a.x, a.y);
      this.onPointer?.(off ? 'cancel' : 'up', { x: a.x, y: a.y, button: 0, touch: true });
      this.aimTouch = { id: null, x: 0, y: 0, active: false };
    }
  }

  _mouse(e) { this.mouse.x = e.clientX; this.mouse.y = e.clientY; this.mouse.active = true; }

  get fixedStick() { return (this.settings.stickMode ?? 'fixed') === 'fixed'; }

  /** Switch to the touch layout (first real touch, or a coarse-pointer device). */
  setTouchMode(v) {
    if (this.touchMode === v) return;
    this.touchMode = v;
    this.onTouchMode?.(v);
    this._releaseStick();
  }

  /** Re-apply the stick mode (fixed base visible at rest / floating hidden at rest). */
  _releaseStick() {
    this.stick.id = null;
    this.stick.x = this.stick.ox;
    this.stick.y = this.stick.oy;
    const el = this.joystickEl;
    if (!el) return;
    el.classList.remove('active');
    el.classList.toggle('fixed', this.fixedStick);
    if (this.knobEl) this.knobEl.style.transform = '';
    el.style.left = ''; el.style.top = '';
    el.hidden = !(this.touchMode && this.fixedStick);
  }

  refreshStick() { if (this.stick.id === null) this._releaseStick(); }

  _drawStick() {
    if (!this.joystickEl) return;
    const { dx, dy } = this._stickVec();
    this.joystickEl.hidden = false;
    this.joystickEl.classList.add('active');
    this.joystickEl.style.left = `${this.stick.ox}px`;
    this.joystickEl.style.top = `${this.stick.oy}px`;
    this.knobEl.style.transform = `translate(${dx * this.maxRadius}px, ${dy * this.maxRadius}px)`;
  }

  _stickVec() {
    let dx = this.stick.x - this.stick.ox, dy = this.stick.y - this.stick.oy;
    const len = Math.hypot(dx, dy);
    // sensitivity > 1 reaches full speed with a shorter drag; < 1 needs a longer, finer drag
    const sens = Math.max(0.5, Math.min(2, this.settings?.stickSens ?? 1));
    const mag = Math.min(1, (len * sens) / this.maxRadius);
    if (len > 0) { dx /= len; dy /= len; }
    return { dx: dx * mag, dy: dy * mag, mag };
  }

  /** Movement intent, each axis in [-1,1]; magnitude <= 1 (analog on touch). */
  getMove(out) {
    let mx = 0, my = 0;
    const k = this.keys;
    if (k.has('KeyA') || k.has('ArrowLeft')) mx -= 1;
    if (k.has('KeyD') || k.has('ArrowRight')) mx += 1;
    if (k.has('KeyW') || k.has('ArrowUp')) my -= 1;
    if (k.has('KeyS') || k.has('ArrowDown')) my += 1;
    if (this.stick.id !== null) {
      const v = this._stickVec();
      if (v.mag > 0.12) { mx += v.dx; my += v.dy; } // dead zone
    }
    out.mx = Math.max(-1, Math.min(1, mx));
    out.my = Math.max(-1, Math.min(1, my));
    return out;
  }

  /**
   * Aim angle (radians) given the player's position on screen.
   * Mouse: towards the cursor. Touch: towards the aim finger; else the movement direction.
   */
  getAim(playerSx, playerSy, mv, fallback) {
    if (this.aimStick !== null) return this.aimStick;
    if (this.aimTouch.active) return Math.atan2(this.aimTouch.y - playerSy, this.aimTouch.x - playerSx);
    if (this.touchMode) return mv.mx !== 0 || mv.my !== 0 ? Math.atan2(mv.my, mv.mx) : fallback;
    if (this.mouse.active) return Math.atan2(this.mouse.y - playerSy, this.mouse.x - playerSx);
    return fallback;
  }
}

function isTyping(e) {
  const t = e.target;
  return t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable);
}
