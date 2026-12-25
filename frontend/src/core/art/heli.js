import { INK, NAME_FONT, SEEN_DEPTH, SEEN_HEIGHT } from './looks.js';

/**
 * THE HELICOPTER AND ITS LANDING PLACE
 * The body is one picture for each of the four corners it can fly out to (a mirrored one would throw its shadow to the
 * wrong side). What moves is drawn here: the rotors, the lamps on the pad, and the gas all around it.
 * `v` below is Heli.view: where it is, how high, and how fast its blades turn.
 */
const TAU = Math.PI * 2;
const AHEAD = 0.608; // a unit along its axis is so much to the side, and as much up or down, on the screen
const HUB = [4 * AHEAD, 81 * SEEN_HEIGHT]; // the mast: a little behind the middle, and this high
const TAIL = [[-67.3, -101.3], [67.3, -101.3], [59.1, 25.1], [-59.1, 25.1]]; // the tail rotor, for each of the four pictures
const REACH = 98; // how far the blades reach
const SUN = [0.72, -0.18]; // where the shadow of something falls, for every unit it is above the ground
const LAMPS = [0, 1, 2, 4, 5, 6]; // of the eight around the pad: two are broken
const LAMP_R = 104;

/** Which of the four pictures: right and down, left and down, left and up, right and up. */
export const heliLook = (l) => (Math.sin(l.a) > 0 ? (Math.cos(l.a) > 0 ? 0 : 1) : Math.cos(l.a) < 0 ? 2 : 3);
export const heliSheet = (l) => `v_heli${heliLook(l)}`;

let blurred = null;
/** What is left of the blades for the eye when they are fast: a thin disc, darker where one has just been, with a yellow rim from their tips. */
function blur() {
  if (blurred) return blurred;
  blurred = document.createElement('canvas');
  blurred.width = blurred.height = 256;
  const g = blurred.getContext('2d'), gr = g.createRadialGradient(128, 128, 8, 128, 128, 127);
  for (const [t, c] of [[0, 'rgba(34,42,60,0.34)'], [0.8, 'rgba(34,42,60,0.2)'], [0.88, 'rgba(255,205,70,0.34)'], [0.97, 'rgba(255,205,70,0.34)'], [1, 'rgba(255,205,70,0)']]) gr.addColorStop(t, c);
  g.fillStyle = gr;
  g.beginPath(); g.arc(128, 128, 127, 0, TAU); g.fill();
  g.translate(128, 128);
  for (let b = 0; b < 4; b++) for (let i = 0; i < 10; i++) {
    const a = (b * TAU) / 4 - i * 0.075;
    g.fillStyle = `rgba(24,30,46,${0.3 * (1 - i / 10) ** 1.5})`;
    g.beginPath(); g.moveTo(0, 0); g.arc(0, 0, 124, a - 0.08, a); g.fill();
  }
  return blurred;
}

/** One blade along +x, up to 128 units long. */
function blade(g, wide) {
  g.beginPath(); g.moveTo(6, -wide * 0.7); g.lineTo(118, -wide); g.quadraticCurveTo(127, -wide, 127, 0); g.quadraticCurveTo(127, wide, 118, wide); g.lineTo(6, wide * 0.7); g.closePath();
}

/** The big rotor around (x, y), `r` wide: single blades while it is slow, a blurred disc when it is fast. */
function rotor(ctx, pen, x, y, r, v) {
  const k = (pen.k * r) / 128, base = ctx.globalAlpha, fast = Math.min(1, v.spin * 1.5), slow = 1 - Math.max(0, Math.min(1, (v.spin - 0.12) * 2.2));
  const flat = (a) => { const c = Math.cos(a) * k, s = Math.sin(a) * k; ctx.setTransform(c, s * SEEN_DEPTH, -s, c * SEEN_DEPTH, pen.ox + pen.k * x, pen.oy + pen.k * y); };
  if (fast > 0.02) { flat(v.turn * 0.23); ctx.globalAlpha = base * fast; ctx.drawImage(blur(), -128, -128); }
  if (slow > 0.02) {
    ctx.globalAlpha = base * slow; ctx.lineJoin = 'round';
    for (let i = 0; i < 4; i++) {
      flat(v.turn + (i * TAU) / 4);
      blade(ctx, 6.4); ctx.strokeStyle = INK; ctx.lineWidth = 5; ctx.stroke();
      ctx.fillStyle = '#4b5570'; ctx.fill();
      ctx.fillStyle = '#ffc93c'; ctx.fillRect(100, -5.8, 13, 11.6);
      ctx.fillStyle = 'rgba(255,255,255,0.22)'; ctx.fillRect(12, -4.4, 86, 2.6);
    }
  }
  ctx.globalAlpha = base;
  flat(0);
  ctx.fillStyle = INK; ctx.beginPath(); ctx.arc(0, 0, 10.5, 0, TAU); ctx.fill();
  ctx.fillStyle = '#8b95ad'; ctx.beginPath(); ctx.arc(-0.6, -1.6, 7, 0, TAU); ctx.fill();
}

/** The small rotor at the tail, seen from the side: it turns in the plane of the tail and the sky. */
function tail(ctx, pen, x, y, s, v) {
  const k = pen.k * s, base = ctx.globalAlpha;
  ctx.setTransform(k * AHEAD * v.sx, k * AHEAD * v.sy, 0, -k * SEEN_HEIGHT, pen.ox + pen.k * x, pen.oy + pen.k * y);
  if (v.spin > 0.15) {
    ctx.globalAlpha = base * Math.min(1, v.spin * 1.4);
    ctx.fillStyle = 'rgba(34,42,60,0.3)'; ctx.beginPath(); ctx.arc(0, 0, 19, 0, TAU); ctx.fill();
    ctx.strokeStyle = 'rgba(255,205,70,0.5)'; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(0, 0, 18, 0, TAU); ctx.stroke();
  }
  if (v.spin < 0.6) {
    ctx.globalAlpha = base * Math.min(1, 1.5 - v.spin * 2.5); ctx.lineCap = 'round';
    for (const [w, col] of [[6.4, INK], [3.4, '#5a6480']]) {
      ctx.strokeStyle = col; ctx.lineWidth = w;
      ctx.beginPath();
      for (let i = 0; i < 3; i++) { const a = v.turn * 2.6 + (i * TAU) / 3; ctx.moveTo(0, 0); ctx.lineTo(Math.cos(a) * 17, Math.sin(a) * 17); }
      ctx.stroke();
    }
  }
  ctx.globalAlpha = base;
  ctx.fillStyle = INK; ctx.beginPath(); ctx.arc(0, 0, 3.6, 0, TAU); ctx.fill();
}

/** The helicopter, standing on its pad or up in the air. `R`: the renderer. */
export function drawHeli(ctx, R, v, time) {
  const { pen, assets } = R, sh = assets.sheet(v.sheet), night = R._night;
  if (sh.img === null) return;
  const s = 1 + v.h / 1400, x = v.x, y = v.y - v.h * SEEN_HEIGHT, hx = -HUB[0] * v.sx * s, hy = (-HUB[0] * v.sy - HUB[1]) * s, [tx, ty] = TAIL[v.look];
  const at = (ahead, up) => [x + AHEAD * ahead * v.sx * s, y + (AHEAD * ahead * v.sy - up * SEEN_HEIGHT) * s];
  if (night > 0.02) { // its headlamps, on the ground before it
    const [nx, ny] = at(56, 8);
    R._cone(ctx, nx, ny, v.a, 330 + v.h, 210 + v.h * 0.5, '#fff0b8', 0.42 * night);
    R._light(nx + v.sx * 95, ny + v.sy * 95 + v.h * 0.4, 170, '#ffeebb', 0.85);
    R._light(x, y - 30, 150, '#ffe9bd', 0.6);
  }
  ctx.globalAlpha = 1;
  pen.spin(ctx, sh, sh.id('body'), x, y, false, v.tilt, hx, hy, s);
  tail(ctx, pen, x + tx * s, y + ty * s, s, v);
  if ((time * 1.1) % 1 < 0.16 && v.spin > 0.02) { // the red light behind the rotor blinks
    const [bx, by] = at(-30, 67);
    pen.world(ctx); R._glow(ctx, bx, by, 30, '#ff4a3c', 0.95);
    if (night > 0.02) R._light(bx, by, 110, '#ff5a4a', 0.7);
  }
  rotor(ctx, pen, x + hx, y + hy, REACH * s, v);
  ctx.globalAlpha = 1;
  pen.world(ctx);
}

/** Its shadow, and that of the big rotor: further away and paler, the higher it is. */
export function shadeHeli(g, pen, R, v) {
  const sh = R.assets.sheet(v.sheet), a0 = g.globalAlpha;
  if (sh.img === null) return;
  g.globalAlpha = a0 * (1 - v.h / 420);
  pen.put(g, sh, sh.id('body#s'), v.x + v.h * SUN[0], v.y + v.h * SUN[1], false, 2);
  const h = v.h + 81, x = v.x - HUB[0] * v.sx + h * SUN[0], y = v.y - HUB[0] * v.sy + h * SUN[1];
  g.globalAlpha *= 0.42 + 0.16 * (1 - v.spin);
  if (v.spin > 0.3) R._blob(g, pen, x, y, REACH * 1.08, REACH * 1.08, 0);
  else {
    const k = (pen.k * REACH) / 128;
    g.fillStyle = 'rgb(10,24,40)';
    for (let i = 0; i < 4; i++) { const a = v.turn + (i * TAU) / 4, c = Math.cos(a) * k, s = Math.sin(a) * k; g.setTransform(c, s * SEEN_DEPTH, -s, c * SEEN_DEPTH, pen.ox + pen.k * x, pen.oy + pen.k * y); blade(g, 7); g.fill(); }
  }
  g.globalAlpha = a0;
}

/** The lamps around the pad: they burn at night, and run around it for a helicopter that is on its way. */
export function drawPad(ctx, R, l, time, coming) {
  const night = R._night;
  for (const i of LAMPS) {
    const a = Math.PI * (i / 4 + 0.125), x = l.x + Math.cos(a) * LAMP_R, y = l.y + Math.sin(a) * LAMP_R, run = coming ? Math.max(0, 1 - (((time * 1.3 - i / 8) % 1) + 1) % 1 * 2.4) : 0, on = Math.max(night * 0.75, run);
    if (on < 0.03) continue;
    R._glow(ctx, x, y, 20 + 12 * run, '#ffd34d', on * 0.95);
    if (night > 0.02) R._light(x, y, 80, '#ffdc8a', on);
  }
}

/**
 * The way to it: an arrow that goes around you, and under you how far it still is. `w`: Heli.way, (x, y): where you are,
 * `half`: half as wide as your name (world units). All of it stays outside of your name and your ride, and so close to you
 * that it also has room between the panels of a small phone.
 */
export function drawWay(ctx, R, w, x, y, scale, half = 0) {
  const c = Math.cos(w.a), s = Math.sin(w.a), px = 1 / scale, low = 28 * scale + 20;
  const far = Math.min(Math.max(48 + 28 * scale, half * scale + 13) / Math.abs(c || 1e-6), (s < 0 ? 48 * scale + 16 : low + 8) / Math.abs(s || 1e-6)), ax = c * far;
  R.pen.world(ctx);
  ctx.globalAlpha = 0.92 * w.k; ctx.lineJoin = 'round';
  ctx.save();
  ctx.translate(x + ax * px, y + (s * far - 8) * px); ctx.rotate(w.a); ctx.scale(px, px);
  ctx.beginPath(); ctx.moveTo(10, 0); ctx.lineTo(-6, -10); ctx.lineTo(-2.5, 0); ctx.lineTo(-6, 10); ctx.closePath();
  ctx.lineWidth = 4.5; ctx.strokeStyle = INK; ctx.stroke(); ctx.fillStyle = '#ffd34d'; ctx.fill();
  ctx.restore();
  ctx.font = `${12 * px}px ${NAME_FONT}`; ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
  ctx.lineWidth = 3.4 * px; ctx.strokeStyle = 'rgba(29,43,58,0.9)'; ctx.fillStyle = '#fff';
  const text = `${Math.round(w.d / 32)}m`, wide = ctx.measureText(text).width * scale + 26, aside = s > 0 ? Math.max(0, wide / 2 + 13 - Math.abs(ax)) * Math.min(1, s * 3) : 0; // (the arrow points down: they stand side by side)
  const left = x + (w.side * aside - wide / 2) * px, ty = y + (low + 5) * px;
  R.assets.icon(ctx, 'heli', left + 11 * px, y + low * px, 25 * px);
  ctx.strokeText(text, left + 26 * px, ty); ctx.fillText(text, left + 26 * px, ty);
  ctx.globalAlpha = 1; ctx.textAlign = 'center';
}

// ---- the gas -------------------------------------------------------------------------------------------------
const Q = 6; // the haze is painted this much smaller than the screen: it is soft, nobody can tell
const HAZE = '#aac636', PALE = '#e6f59a', DARK = '#66851f';

/** The belt of gas around the landing place, as far as it is in view: a yellow-green haze with banks of it drifting through, and a hole in the middle. */
export function drawGas(ctx, R, cam, l, time) {
  const d = Math.hypot(cam.x - l.x, cam.y - l.y), half = Math.hypot(cam.worldViewW, cam.worldViewH) / 2, edge = l.gas + 120;
  if (d - half > edge || d + half < l.clear) return;
  const w = Math.ceil(cam.viewW / Q) + 1, h = Math.ceil(cam.viewH / Q) + 1, c = (R._haze ??= document.createElement('canvas')), g = (R._hazeG ??= c.getContext('2d'));
  if (c.width !== w || c.height !== h) { c.width = w; c.height = h; }
  const k = cam.scale / Q, ox = (cam.viewW / 2 - cam.x * cam.scale) / Q, oy = (cam.viewH / 2 - cam.y * cam.scale) / Q;
  g.globalCompositeOperation = 'source-over'; g.globalAlpha = 1;
  g.clearRect(0, 0, w, h);
  g.globalAlpha = 0.46; g.fillStyle = HAZE; g.fillRect(0, 0, w, h);
  const W = cam.worldViewW + 760, H = cam.worldViewH + 420, wrap = (v, n) => ((v % n) + n) % n, n = R.quality === 'low' ? 5 : 15;
  for (let i = 0; i < n; i++) {
    const dark = i % 3 === 1, s = 0.5 + ((i * 7) % 5) * 0.16, x = cam.x + wrap(i * 613 + time * (13 + (i % 4) * 5) - cam.x, W) - W / 2, y = cam.y + wrap(i * 391 + Math.sin(time * 0.17 + i * 1.7) * 46 - cam.y, H) - H / 2;
    g.globalAlpha = (dark ? 0.8 : 0.84) + 0.16 * Math.sin(time * 0.5 + i * 2.1);
    g.drawImage(R.assets.tint('fog', dark ? DARK : PALE), (x - 340 * s) * k + ox, (y - 170 * s) * k + oy, 680 * s * k, 340 * s * k);
  }
  const cx = l.x * k + ox, cy = l.y * k + oy, gr = g.createRadialGradient(cx, cy, 0, cx, cy, edge * k);
  for (const [r, a] of [[l.clear - 30, 0], [l.clear + 60, 0.55], [l.clear + 190, 1], [l.gas - 170, 1], [l.gas + 10, 0.5], [edge, 0]]) gr.addColorStop(r / edge, `rgba(0,0,0,${a})`);
  g.globalAlpha = 1; g.globalCompositeOperation = 'destination-in';
  g.fillStyle = gr; g.fillRect(0, 0, w, h);
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.globalAlpha = 0.92;
  ctx.drawImage(c, 0, 0, w * Q * R.dpr, h * Q * R.dpr);
  ctx.globalAlpha = 1;
  R.pen.world(ctx);
}
