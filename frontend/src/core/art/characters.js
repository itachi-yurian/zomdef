import { ZOMBIES, BOSS_VARIANTS } from '@zd/shared';

/**
 * Character art. Zombies are painted once per (type, look, walk frame) into small sprites by the
 * AssetManager, so the renderer draws each zombie with one drawImage instead of a dozen paths.
 * Every sprite faces +x (the renderer rotates it to the zombie's aim) and is centred on (0, 0).
 * Light comes from the front-left of the character, so shading reads as roundness at any angle.
 */
export const INK = '#1d2b3a';
const TAU = Math.PI * 2;

/** Walk cycle: which foot is forward in each of the 4 frames. */
export const STRIDE = [1, 0, -1, 0];

/** looks = how many outfits a type has (picked per zombie id); fps = walk-cycle speed. */
export const LOOKS = {
  walker: { looks: 4, fps: 6 },
  runner: { looks: 3, fps: 12 },
  brute: { looks: 2, fps: 5 },
  exploder: { looks: 2, fps: 8 },
  boss: { looks: BOSS_VARIANTS.length, fps: 4 },
  crawler: { looks: 2, fps: 14 },
  shielder: { looks: 2, fps: 5 },
  splitter: { looks: 2, fps: 6 },
  spitter: { looks: 2, fps: 7 },
  screamer: { looks: 2, fps: 8 },
  leaper: { looks: 2, fps: 11 },
  raider: { looks: 3, fps: 9 },
};

/** Half the side of a zombie sprite in world units: arms reach well past the body radius. */
export const zombieHalf = (r) => Math.ceil(r * 1.95 + 5);

/** Goo colour left behind when a zombie of this type (and boss variant) dies. */
export function gooColor(type, look) {
  if (type === 'boss') return darker(BOSS_VARIANTS[look]?.tint ?? '#b02a3c', 0.25);
  return { walker: '#5c9a36', runner: '#8f9a34', brute: '#6a3f8f', exploder: '#e0702a', crawler: '#7f9a3e', shielder: '#5c8a4a', splitter: '#9a4fa0', spitter: '#7fd44a', screamer: '#8a9a6a', leaper: '#8a6a34', raider: '#a3272f' }[type] ?? '#5c9a36';
}

// ---- colour helpers ------------------------------------------------------------------------
function rgb(hex) { const n = parseInt(hex.slice(1), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; }
function mix(hex, to, t) {
  const c = rgb(hex);
  return `rgb(${Math.round(c[0] + (to[0] - c[0]) * t)},${Math.round(c[1] + (to[1] - c[1]) * t)},${Math.round(c[2] + (to[2] - c[2]) * t)})`;
}
export const darker = (hex, t = 0.3) => mix(hex, [22, 28, 44], t);
export const lighter = (hex, t = 0.35) => mix(hex, [255, 252, 235], t);

// ---- shape helpers (also used for players, which are drawn live) ---------------------------
/** Outlined, shaded ellipse: a dark crescent on the far side and a soft highlight up front. */
export function ball(g, cx, cy, rx, ry, fill, shade, hi, lw = 2) {
  g.beginPath(); g.ellipse(cx, cy, rx, ry, 0, 0, TAU);
  g.fillStyle = shade; g.fill();
  g.save(); g.clip();
  g.beginPath(); g.ellipse(cx + rx * 0.14, cy - ry * 0.12, rx * 0.9, ry * 0.88, 0, 0, TAU);
  g.fillStyle = fill; g.fill();
  if (hi) { g.beginPath(); g.ellipse(cx + rx * 0.3, cy - ry * 0.38, rx * 0.36, ry * 0.24, -0.5, 0, TAU); g.fillStyle = hi; g.fill(); }
  g.restore();
  g.beginPath(); g.ellipse(cx, cy, rx, ry, 0, 0, TAU);
  g.lineWidth = lw; g.strokeStyle = INK; g.stroke();
}

/**
 * The same shaded ball without clip() or save()/restore(), which are slow on phones: for players,
 * drawn every frame. The inner ellipse is sized to stay inside the outline, so no clip is needed.
 */
function ballLive(g, cx, cy, rx, ry, fill, shade, hi, lw = 2) {
  g.beginPath(); g.ellipse(cx, cy, rx, ry, 0, 0, TAU);
  g.fillStyle = shade; g.fill();
  g.beginPath(); g.ellipse(cx + rx * 0.1, cy - ry * 0.1, rx * 0.86, ry * 0.86, 0, 0, TAU);
  g.fillStyle = fill; g.fill();
  if (hi) { g.beginPath(); g.ellipse(cx + rx * 0.3, cy - ry * 0.38, rx * 0.34, ry * 0.22, -0.5, 0, TAU); g.fillStyle = hi; g.fill(); }
  g.beginPath(); g.ellipse(cx, cy, rx, ry, 0, 0, TAU);
  g.lineWidth = lw; g.strokeStyle = INK; g.stroke();
}

/** Outlined capsule (an arm or a sleeve). */
export function limb(g, x0, y0, x1, y1, w, color, lw = 2) {
  g.lineCap = 'round';
  g.beginPath(); g.moveTo(x0, y0); g.lineTo(x1, y1);
  g.strokeStyle = INK; g.lineWidth = w + lw * 2; g.stroke();
  g.strokeStyle = color; g.lineWidth = w; g.stroke();
}

function foot(g, x, y, r, col = '#4a4458') {
  ball(g, x, y, r * 0.27, r * 0.21, col, darker(col, 0.4), null, 1.6);
}

function eyes(g, x, dy, er, col = '#ff3b2f') {
  g.fillStyle = 'rgba(255,70,40,0.32)';
  g.beginPath(); g.arc(x, -dy, er * 2.1, 0, TAU); g.arc(x, dy, er * 2.1, 0, TAU); g.fill();
  g.fillStyle = col;
  g.beginPath(); g.arc(x, -dy, er, 0, TAU); g.arc(x, dy, er, 0, TAU); g.fill();
  g.fillStyle = '#fff0d8';
  g.beginPath(); g.arc(x + er * 0.25, -dy - er * 0.25, er * 0.38, 0, TAU); g.arc(x + er * 0.25, dy - er * 0.25, er * 0.38, 0, TAU); g.fill();
}

/** Messy hair on the back half of a round head. */
function hair(g, hx, hr, color) {
  g.save();
  g.beginPath(); g.arc(hx, 0, hr, 0, TAU); g.clip();
  g.fillStyle = color;
  g.beginPath();
  g.moveTo(hx + hr * 0.1, -hr);
  for (let i = 0; i <= 6; i++) { const y = -hr + (i * hr * 2) / 6; g.lineTo(hx - hr * (i % 2 ? 0.05 : 0.28), y); }
  g.lineTo(hx - hr * 1.2, hr); g.lineTo(hx - hr * 1.2, -hr); g.closePath(); g.fill();
  g.restore();
  g.beginPath(); g.arc(hx, 0, hr, 0, TAU); g.lineWidth = 2; g.strokeStyle = INK; g.stroke();
}

function glowDot(g, x, y, r, core = '#ffd34d', glow = 'rgba(255,220,80,0.45)') {
  g.fillStyle = glow; g.beginPath(); g.arc(x, y, r * 1.7, 0, TAU); g.fill();
  g.fillStyle = core; g.beginPath(); g.arc(x, y, r, 0, TAU); g.fill();
  g.strokeStyle = INK; g.lineWidth = 1.2; g.stroke();
  g.fillStyle = '#fff8d6'; g.beginPath(); g.arc(x + r * 0.25, y - r * 0.25, r * 0.38, 0, TAU); g.fill();
}

function spike(g, bx, by, tx, ty, w, fill = '#efe8d2') {
  const dx = tx - bx, dy = ty - by, l = Math.hypot(dx, dy) || 1, nx = (-dy / l) * w, ny = (dx / l) * w;
  g.beginPath(); g.moveTo(bx + nx, by + ny); g.lineTo(tx, ty); g.lineTo(bx - nx, by - ny); g.closePath();
  g.fillStyle = fill; g.fill(); g.lineWidth = 1.6; g.strokeStyle = INK; g.stroke();
}

// ---- zombies -----------------------------------------------------------------------------------
export function paintZombie(g, type, look, frame) {
  const r = ZOMBIES[type].radius;
  g.lineJoin = 'round'; g.lineCap = 'round';
  switch (type) {
    case 'runner': return runner(g, r, look, frame);
    case 'brute': return brute(g, r, look, frame);
    case 'exploder': return exploder(g, r, look, frame);
    case 'boss': return boss(g, r, look, frame);
    case 'crawler': return crawler(g, r, look, frame);
    case 'shielder': return shielder(g, r, look, frame);
    case 'splitter': return splitter(g, r, look, frame);
    case 'spitter': return spitter(g, r, look, frame);
    case 'screamer': return screamer(g, r, look, frame);
    case 'leaper': return leaper(g, r, look, frame);
    case 'raider': return raider(g, r, look, frame);
    default: return walker(g, r, look, frame);
  }
}

/** Spitter: hunched, with a bloated acid throat sac and green drool. */
function spitter(g, r, look, f) {
  const skin = look ? '#7cc45a' : '#6fb85a', skinD = darker(skin, 0.36), skinL = lighter(skin, 0.3);
  const rag = look ? '#5a6a7a' : '#6a5a48';
  const s = STRIDE[f];
  foot(g, s * r * 0.5, -r * 0.42, r); foot(g, -s * r * 0.5, r * 0.42, r);
  for (const side of [-1, 1]) {
    const hx = r * 0.7 + side * s * r * 0.1, hy = side * r * 0.85;
    limb(g, 0, side * r * 0.6, hx, hy, r * 0.32, skin);
    ball(g, hx, hy, r * 0.2, r * 0.2, skin, skinD, null, 1.4);
  }
  ball(g, -r * 0.15, 0, r * 0.6, r * 0.88, rag, darker(rag, 0.36), lighter(rag, 0.2));
  const hx = r * 0.25, hr = r * 0.5;
  ball(g, hx + hr * 0.6, 0, hr * 0.75, hr * 0.9, '#b8f06a', '#5aa83a', '#e8ffb0', 1.8); // acid sac under the chin
  g.fillStyle = 'rgba(40,90,20,0.45)'; for (const [x, y] of [[0.5, -0.3], [0.75, 0.25], [0.4, 0.35]]) { g.beginPath(); g.arc(hx + hr * x, y * hr, hr * 0.12, 0, TAU); g.fill(); }
  ball(g, hx, 0, hr, hr, skin, skinD, skinL);
  g.fillStyle = '#9be84a'; g.strokeStyle = INK; g.lineWidth = 1.2; // drool
  g.beginPath(); g.ellipse(hx + hr * 1.35, 0, hr * 0.3, hr * 0.16, 0, 0, TAU); g.fill(); g.stroke();
  eyes(g, hx + hr * 0.55, r * 0.18, r * 0.09, '#d8ff3a');
}

/** Screamer: thin and pale, mouth stretched wide open, long hair. */
function screamer(g, r, look, f) {
  const skin = look ? '#d9d2c4' : '#cfc8b8', skinD = darker(skin, 0.34), skinL = lighter(skin, 0.3);
  const dress = look ? '#7a3a4a' : '#4a4a6a';
  const s = STRIDE[f];
  foot(g, s * r * 0.5, -r * 0.36, r, '#3a3440'); foot(g, -s * r * 0.5, r * 0.36, r, '#3a3440');
  for (const side of [-1, 1]) { // arms flung back while screaming
    const hx = -r * 0.5 + side * s * r * 0.1, hy = side * r * 1.15;
    limb(g, 0, side * r * 0.55, hx, hy, r * 0.26, skin);
    ball(g, hx, hy, r * 0.18, r * 0.18, skin, skinD, null, 1.3);
  }
  ball(g, -r * 0.12, 0, r * 0.52, r * 0.8, dress, darker(dress, 0.36), lighter(dress, 0.2));
  const hx = r * 0.18, hr = r * 0.54;
  hair(g, hx, hr * 1.15, look ? '#2a2420' : '#f0ead8');
  ball(g, hx + hr * 0.08, 0, hr, hr * 0.92, skin, skinD, skinL);
  g.fillStyle = '#2a0f14'; g.strokeStyle = INK; g.lineWidth = 1.4; // the scream
  g.beginPath(); g.ellipse(hx + hr * 0.6, 0, hr * 0.38, hr * 0.42, 0, 0, TAU); g.fill(); g.stroke();
  g.fillStyle = '#ff6a6a'; g.beginPath(); g.ellipse(hx + hr * 0.55, 0, hr * 0.14, hr * 0.18, 0, 0, TAU); g.fill();
  eyes(g, hx + hr * 0.3, r * 0.32, r * 0.08, '#ffffff');
}

/** Leaper: crouched on long legs, ready to pounce, with claws out. */
function leaper(g, r, look, f) {
  const skin = look ? '#c9773a' : '#b8703a', skinD = darker(skin, 0.36), skinL = lighter(skin, 0.3);
  const s = STRIDE[f];
  for (const side of [-1, 1]) { // folded back legs
    const kx = -r * 0.9 - side * s * r * 0.15, ky = side * r * 0.95;
    limb(g, -r * 0.3, side * r * 0.45, kx, ky, r * 0.34, skinD, 1.6);
    foot(g, kx + r * 0.5, ky * 1.05, r, '#3a2a20');
  }
  for (const side of [-1, 1]) { // claws forward
    const hx = r * 1.15 + side * s * r * 0.12, hy = side * r * 0.62;
    limb(g, r * 0.1, side * r * 0.5, hx, hy, r * 0.28, skin);
    for (const c of [-1, 0, 1]) spike(g, hx + r * 0.1, hy + c * r * 0.1, hx + r * 0.45, hy + c * r * 0.18, r * 0.05);
  }
  ball(g, -r * 0.1, 0, r * 0.72, r * 0.7, skin, skinD, skinL); // hunched back
  g.strokeStyle = skinD; g.lineWidth = 1.4; g.beginPath(); for (let i = 0; i < 4; i++) { const x = -r * 0.55 + i * r * 0.28; g.moveTo(x, -r * 0.18); g.lineTo(x + r * 0.08, r * 0.18); } g.stroke(); // spine
  const hx = r * 0.58, hr = r * 0.44;
  ball(g, hx, 0, hr, hr * 0.85, skin, skinD, skinL);
  eyes(g, hx + hr * 0.5, r * 0.16, r * 0.09, '#ffd34d');
}

/** Raider: a hostile human in a bandana and vest, holding a rifle. Not a zombie! */
const RAIDER_VESTS = ['#5a4a3a', '#3a4a3a', '#4a3a4a'];
function raider(g, r, look, f) {
  const skin = ['#e8b68a', '#c98f5f', '#a8714a'][look % 3], skinD = darker(skin, 0.3), skinL = lighter(skin, 0.3);
  const vest = RAIDER_VESTS[look % 3], vestD = darker(vest, 0.38), vestL = lighter(vest, 0.25);
  const s = STRIDE[f];
  foot(g, s * r * 0.5, -r * 0.4, r, '#2a2a30'); foot(g, -s * r * 0.5, r * 0.4, r, '#2a2a30');
  // rifle held forward in both hands
  g.fillStyle = '#2b2b30'; g.strokeStyle = INK; g.lineWidth = 1.6;
  g.beginPath(); g.roundRect(r * 0.3, -r * 0.2, r * 1.5, r * 0.32, 2); g.fill(); g.stroke();
  g.fillStyle = '#6a4a2a'; g.beginPath(); g.roundRect(r * 0.05, -r * 0.24, r * 0.5, r * 0.4, 2); g.fill(); g.stroke(); // stock
  limb(g, 0, -r * 0.6, r * 0.9, -r * 0.12, r * 0.3, vest, 1.6);
  limb(g, 0, r * 0.6, r * 0.5, r * 0.05, r * 0.3, vest, 1.6);
  ball(g, r * 0.9, -r * 0.1, r * 0.18, r * 0.18, skin, skinD, null, 1.3);
  ball(g, r * 0.5, r * 0.05, r * 0.18, r * 0.18, skin, skinD, null, 1.3);
  ball(g, -r * 0.12, 0, r * 0.58, r * 0.9, vest, vestD, vestL);
  g.strokeStyle = '#c9a050'; g.lineWidth = 1.6; g.beginPath(); g.moveTo(-r * 0.5, -r * 0.7); g.lineTo(r * 0.2, r * 0.7); g.stroke(); // ammo belt
  const hx = r * 0.06, hr = r * 0.55;
  ball(g, hx, 0, hr, hr, skin, skinD, skinL);
  ball(g, hx - hr * 0.1, 0, hr * 0.95, hr * 0.98, '#c0392b', '#7a1f1a', '#e06050', 1.8); // red bandana over the head
  g.fillStyle = '#c0392b'; g.strokeStyle = INK; g.lineWidth = 1.2; g.beginPath(); g.moveTo(hx - hr * 0.9, -hr * 0.2); g.lineTo(hx - hr * 1.5, -hr * 0.45); g.lineTo(hx - hr * 1.4, hr * 0.05); g.closePath(); g.fill(); g.stroke(); // knot tails
  g.fillStyle = INK; g.beginPath(); g.arc(hx + hr * 0.62, -r * 0.16, r * 0.07, 0, TAU); g.arc(hx + hr * 0.62, r * 0.16, r * 0.07, 0, TAU); g.fill(); // human eyes
}

/** Crawler: a legless torso dragging itself along on its arms, low and fast. */
function crawler(g, r, look, f) {
  const skin = look ? '#a3b86a' : '#98b060', skinD = darker(skin, 0.34), skinL = lighter(skin, 0.3);
  const rag = look ? '#6b5f4a' : '#58607a';
  const s = STRIDE[f];
  // torn-off trailing rags where the legs used to be
  g.fillStyle = darker(rag, 0.1); g.strokeStyle = INK; g.lineWidth = 1.4;
  g.beginPath(); g.moveTo(-r * 0.7, -r * 0.45); g.lineTo(-r * 1.55, -r * 0.35 + s * r * 0.1); g.lineTo(-r * 1.25, 0); g.lineTo(-r * 1.6, r * 0.35 - s * r * 0.1); g.lineTo(-r * 0.7, r * 0.45); g.closePath(); g.fill(); g.stroke();
  for (const side of [-1, 1]) { // long arms clawing forward, alternating
    const k = side * s, sy = side * r * 0.55, hx = r * (1.1 + 0.55 * k), hy = side * r * 1.05;
    limb(g, r * 0.1, sy, hx, hy, r * 0.34, skin, 1.8);
    for (const c of [-1, 0, 1]) spike(g, hx + r * 0.12, hy + c * r * 0.12, hx + r * 0.42, hy + c * r * 0.2, r * 0.05);
    ball(g, hx, hy, r * 0.24, r * 0.22, skin, skinD, null, 1.4);
  }
  ball(g, -r * 0.2, 0, r * 0.82, r * 0.62, rag, darker(rag, 0.38), lighter(rag, 0.2), 1.8); // flat torso
  g.strokeStyle = skinD; g.lineWidth = 1.2; // ribs through the torn shirt
  g.beginPath(); for (let i = 0; i < 3; i++) { const x = -r * 0.55 + i * r * 0.28; g.moveTo(x, -r * 0.3); g.lineTo(x + r * 0.08, r * 0.3); } g.stroke();
  const hx = r * 0.62, hr = r * 0.5;
  ball(g, hx, 0, hr, hr * 0.92, skin, skinD, skinL, 1.8);
  g.fillStyle = INK; g.beginPath(); g.ellipse(hx + hr * 0.72, 0, hr * 0.14, hr * 0.3, 0, 0, TAU); g.fill(); // open jaw
  eyes(g, hx + hr * 0.45, r * 0.2, r * 0.11);
}

/** Shielder: a riot cop zombie behind a big metal shield. The shield is in front, so shots from the front bounce off. */
function shielder(g, r, look, f) {
  const skin = '#86b066', skinD = darker(skin, 0.34), skinL = lighter(skin, 0.3);
  const suit = look ? '#3f4f63' : '#4a5a46', suitD = darker(suit, 0.38), suitL = lighter(suit, 0.22);
  const s = STRIDE[f];
  foot(g, s * r * 0.4, -r * 0.42, r, '#2e3240'); foot(g, -s * r * 0.4, r * 0.42, r, '#2e3240');
  limb(g, 0, r * 0.7, r * 0.75, r * 0.45, r * 0.38, suit, 1.8); // arms holding the shield
  limb(g, 0, -r * 0.7, r * 0.75, -r * 0.45, r * 0.38, suit, 1.8);
  ball(g, -r * 0.12, 0, r * 0.66, r * 0.95, suit, suitD, suitL, 2.2);
  g.fillStyle = suitD; g.beginPath(); g.roundRect(-r * 0.6, -r * 0.5, r * 0.36, r, r * 0.12); g.fill(); // armour plate on the back
  const hx = r * 0.08, hr = r * 0.5;
  ball(g, hx, 0, hr, hr, skin, skinD, skinL, 2);
  ball(g, hx - hr * 0.15, 0, hr * 0.92, hr * 0.98, look ? '#2a3442' : '#38452f', '#1c232c', lighter(suit, 0.3), 2); // helmet
  eyes(g, hx + hr * 0.72, r * 0.16, r * 0.08);
  // the shield: a curved slab of riveted metal (a car door on the second look)
  const sx = r * 1.02, sh = r * 1.25, sw = r * 0.34;
  const plate = look ? '#9aa6b2' : '#8a7a5a', plateD = darker(plate, 0.4), plateL = lighter(plate, 0.4);
  g.beginPath(); g.moveTo(sx, -sh); g.quadraticCurveTo(sx + sw * 1.6, 0, sx, sh); g.lineTo(sx - sw, sh * 0.92); g.quadraticCurveTo(sx + sw * 0.5, 0, sx - sw, -sh * 0.92); g.closePath();
  g.fillStyle = plate; g.fill(); g.lineWidth = 2.2; g.strokeStyle = INK; g.stroke();
  g.strokeStyle = plateL; g.lineWidth = 1.4; g.beginPath(); g.moveTo(sx - sw * 0.2, -sh * 0.75); g.quadraticCurveTo(sx + sw * 0.9, 0, sx - sw * 0.2, sh * 0.75); g.stroke();
  g.fillStyle = plateD; for (const k of [-0.6, 0, 0.6]) { g.beginPath(); g.arc(sx + (k ? sw * 0.1 : sw * 0.45), k * sh, 1.5, 0, TAU); g.fill(); }
  if (look) { g.fillStyle = 'rgba(160,210,240,0.75)'; g.beginPath(); g.roundRect(sx - sw * 0.35, -sh * 0.45, sw * 0.5, sh * 0.5, 2); g.fill(); } // car-door window
}

/** Splitter: a swollen sack of a zombie with little crawlers wriggling under the skin. */
const LUMPS = [[[-0.35, -0.4, 0.3], [0.05, 0.45, 0.27], [-0.5, 0.25, 0.22]], [[-0.25, 0.42, 0.3], [-0.45, -0.3, 0.26], [0.08, -0.48, 0.22]]];
function splitter(g, r, look, f) {
  const skin = look ? '#b56fb8' : '#a865b5', skinD = darker(skin, 0.38), skinL = lighter(skin, 0.3);
  const s = STRIDE[f];
  foot(g, s * r * 0.45, -r * 0.5, r); foot(g, -s * r * 0.45, r * 0.5, r);
  for (const side of [-1, 1]) {
    const hx = r * 0.95 + side * s * r * 0.12, hy = side * r * 0.82;
    limb(g, r * 0.1, side * r * 0.75, hx, hy, r * 0.32, skin);
    ball(g, hx, hy, r * 0.22, r * 0.22, skin, skinD, null, 1.5);
  }
  ball(g, -r * 0.1, 0, r * 0.95, r * 1.0, skin, skinD, skinL, 2.4); // the swollen body
  const wob = [0, 0.06, 0, -0.06][f];
  for (const [x, y, lr] of LUMPS[look % 2]) { // crawlers pushing against the skin
    ball(g, x * r, (y + wob) * r, lr * r, lr * r * 0.8, lighter(skin, 0.18), skinD, lighter(skin, 0.5), 1.4);
    g.fillStyle = '#ff3b2f'; g.beginPath(); g.arc(x * r + lr * r * 0.45, (y + wob) * r - 1.2, 1.1, 0, TAU); g.arc(x * r + lr * r * 0.45, (y + wob) * r + 1.2, 1.1, 0, TAU); g.fill();
  }
  g.strokeStyle = INK; g.lineWidth = 1.2; // stretch cracks
  g.beginPath(); g.moveTo(-r * 0.8, -r * 0.1); g.lineTo(-r * 0.6, r * 0.05); g.lineTo(-r * 0.7, r * 0.2); g.moveTo(-r * 0.1, -r * 0.85); g.lineTo(r * 0.05, -r * 0.65); g.stroke();
  const hx = r * 0.55, hr = r * 0.38;
  ball(g, hx, 0, hr, hr, skin, skinD, skinL, 2);
  eyes(g, hx + hr * 0.55, r * 0.14, r * 0.08);
}

const WALKER_SHIRTS = ['#4f74b8', '#a5504a', '#7e62b0', '#8a6a44'];
function walker(g, r, look, f) {
  const skin = '#8fbf6a', skinD = darker(skin, 0.34), skinL = lighter(skin, 0.32);
  const shirt = WALKER_SHIRTS[look % 4], shirtD = darker(shirt, 0.36), shirtL = lighter(shirt, 0.2);
  const s = STRIDE[f];
  foot(g, s * r * 0.55, -r * 0.4, r); foot(g, -s * r * 0.55, r * 0.4, r);
  for (const side of [-1, 1]) { // the classic arms-out shamble
    const sway = side * s * r * 0.14, sy = side * r * 0.7, hx = r * 1.32 + sway, hy = side * r * 0.5;
    limb(g, 0, sy, hx, hy, r * 0.4, skin);
    limb(g, 0, sy, hx * 0.42, sy + (hy - sy) * 0.42, r * 0.52, shirt);
    ball(g, hx, hy, r * 0.25, r * 0.25, skin, skinD, null, 1.6);
  }
  ball(g, -r * 0.08, 0, r * 0.62, r * 0.96, shirt, shirtD, shirtL);
  if (look !== 2) { // a rip in the shirt
    g.fillStyle = skinD;
    g.beginPath(); g.moveTo(-r * 0.46, r * 0.12); g.lineTo(-r * 0.2, r * 0.3); g.lineTo(-r * 0.36, r * 0.58); g.lineTo(-r * 0.56, r * 0.4); g.closePath(); g.fill();
  }
  const hx = r * 0.14, hr = r * 0.56;
  ball(g, hx, 0, hr, hr, skin, skinD, skinL);
  if (look === 1 || look === 3) hair(g, hx, hr, look === 1 ? '#3b2f2a' : '#6a5038');
  if (look === 2) { // bald with an exposed brain
    g.fillStyle = '#f29bb0'; g.strokeStyle = INK; g.lineWidth = 1.4;
    g.beginPath(); g.ellipse(hx - hr * 0.25, -hr * 0.2, hr * 0.42, hr * 0.34, 0.4, 0, TAU); g.fill(); g.stroke();
    g.strokeStyle = '#c96a82'; g.lineWidth = 1;
    g.beginPath(); g.moveTo(hx - hr * 0.5, -hr * 0.25); g.quadraticCurveTo(hx - hr * 0.3, -hr * 0.05, hx - hr * 0.1, -hr * 0.3); g.stroke();
  }
  if (look === 0) { // a stitched scar
    g.strokeStyle = INK; g.lineWidth = 1;
    g.beginPath(); g.moveTo(hx - hr * 0.5, hr * 0.15); g.lineTo(hx + hr * 0.05, hr * 0.5);
    for (let i = 0; i < 3; i++) { const t = (i + 0.5) / 3, x = hx - hr * 0.5 + t * hr * 0.55, y = hr * 0.15 + t * hr * 0.35; g.moveTo(x - 1.2, y + 1.2); g.lineTo(x + 1.2, y - 1.2); }
    g.stroke();
  }
  eyes(g, hx + hr * 0.6, r * 0.2, r * 0.1);
}

const RUNNER_HOODS = ['#d8a24a', '#e07b39', '#c2924a'];
function runner(g, r, look, f) {
  const hood = RUNNER_HOODS[look % 3], hoodD = darker(hood, 0.36), hoodL = lighter(hood, 0.25);
  const skin = '#b5cf86', skinD = darker(skin, 0.3);
  const s = STRIDE[f];
  foot(g, s * r * 0.72, -r * 0.36, r); foot(g, -s * r * 0.72, r * 0.36, r);
  for (const side of [-1, 1]) { // sprinting: arms pump front to back
    const k = side * s, sy = side * r * 0.6, hx = r * (0.25 + 0.85 * k), hy = side * r * 0.9;
    limb(g, 0, sy, hx, hy, r * 0.36, hood);
    ball(g, hx, hy, r * 0.23, r * 0.23, skin, skinD, null, 1.5);
  }
  ball(g, -r * 0.14, 0, r * 0.5, r * 0.84, hood, hoodD, hoodL);
  const hx = r * 0.06, hr = r * 0.6;
  ball(g, hx, 0, hr, hr, darker(hood, 0.12), darker(hood, 0.44), lighter(hood, 0.15)); // hood
  ball(g, hx + hr * 0.4, 0, hr * 0.56, hr * 0.64, skin, skinD, null, 1.5); // face in the opening
  g.strokeStyle = '#f4ead2'; g.lineWidth = 1.1; // hood strings
  g.beginPath(); g.moveTo(hx + hr * 0.2, -hr * 0.7); g.lineTo(hx + hr * 0.55, -hr * 0.95); g.moveTo(hx + hr * 0.2, hr * 0.7); g.lineTo(hx + hr * 0.55, hr * 0.95); g.stroke();
  eyes(g, hx + hr * 0.68, r * 0.17, r * 0.095);
}

function brute(g, r, look, f) {
  const skin = look ? '#7d58a8' : '#8a5fb0', skinD = darker(skin, 0.36), skinL = lighter(skin, 0.26);
  const s = STRIDE[f];
  foot(g, s * r * 0.42, -r * 0.46, r * 1.1); foot(g, -s * r * 0.42, r * 0.46, r * 1.1);
  for (const side of [-1, 1]) {
    const sway = side * s * r * 0.1, sy = side * r * 0.76, hx = r * 1.18 + sway, hy = side * r * 0.74;
    limb(g, -r * 0.05, sy, hx, hy, r * 0.5, skin, 2.2);
    ball(g, hx, hy, r * 0.34, r * 0.32, skin, skinD, skinL, 2); // fist
    g.strokeStyle = INK; g.lineWidth = 1.1; // knuckles
    g.beginPath(); g.moveTo(hx + r * 0.12, hy - r * 0.16); g.lineTo(hx + r * 0.2, hy - r * 0.06); g.moveTo(hx + r * 0.14, hy + r * 0.04); g.lineTo(hx + r * 0.22, hy + r * 0.14); g.stroke();
  }
  ball(g, -r * 0.06, 0, r * 0.72, r * 1.02, skin, skinD, skinL, 2.4);
  g.save(); // ragged vest over the back
  g.beginPath(); g.ellipse(-r * 0.06, 0, r * 0.72, r * 1.02, 0, 0, TAU); g.clip();
  g.fillStyle = look ? '#4a3626' : '#3e3150';
  g.beginPath(); g.moveTo(-r, -r * 1.1);
  for (let i = 0; i <= 8; i++) g.lineTo(-r * (i % 2 ? 0.2 : 0.38), -r * 1.1 + (i * r * 2.2) / 8);
  g.lineTo(-r, r * 1.1); g.closePath(); g.fill();
  g.restore();
  g.beginPath(); g.ellipse(-r * 0.06, 0, r * 0.72, r * 1.02, 0, 0, TAU); g.lineWidth = 2.4; g.strokeStyle = INK; g.stroke();
  for (const side of [-1, 1]) {
    if (look === 0) { // riveted metal shoulder pads
      ball(g, -r * 0.1, side * r * 0.78, r * 0.36, r * 0.3, '#9aa3ad', '#646d78', '#d6dce2', 2);
      g.fillStyle = INK; g.beginPath(); g.arc(-r * 0.1, side * r * 0.78, 1.3, 0, TAU); g.fill();
    } else { // bone spikes
      spike(g, -r * 0.2, side * r * 0.8, -r * 0.42, side * r * 1.22, 3.2);
      spike(g, r * 0.05, side * r * 0.86, r * 0.02, side * r * 1.3, 3.2);
    }
  }
  const hx = r * 0.32, hr = r * 0.42;
  ball(g, hx, 0, hr, hr, skin, skinD, skinL, 2.2);
  g.strokeStyle = INK; g.lineWidth = 1.8; // angry brow
  g.beginPath(); g.moveTo(hx + hr * 0.25, -hr * 0.62); g.lineTo(hx + hr * 0.5, -hr * 0.1); g.moveTo(hx + hr * 0.25, hr * 0.62); g.lineTo(hx + hr * 0.5, hr * 0.1); g.stroke();
  eyes(g, hx + hr * 0.62, r * 0.16, r * 0.085);
}

const PUSTULES = [[[-0.35, -0.45, 0.16], [0.1, 0.55, 0.13], [-0.55, 0.2, 0.11], [0.3, -0.62, 0.1]], [[-0.2, 0.5, 0.15], [-0.5, -0.3, 0.14], [0.25, -0.55, 0.11], [0.05, 0.2, 0.09]]];
function exploder(g, r, look, f) {
  const skin = '#e5603a', skinD = darker(skin, 0.36), skinL = lighter(skin, 0.3);
  const s = STRIDE[f];
  foot(g, s * r * 0.5, -r * 0.45, r); foot(g, -s * r * 0.5, r * 0.45, r);
  for (const side of [-1, 1]) { // stubby arms
    const hx = r * 0.98 + side * s * r * 0.1, hy = side * r * 0.8;
    limb(g, r * 0.2, side * r * 0.72, hx, hy, r * 0.3, skin);
    ball(g, hx, hy, r * 0.2, r * 0.2, skin, skinD, null, 1.4);
  }
  // fuse and its spark (it flickers through the walk frames)
  g.strokeStyle = INK; g.lineWidth = 1.6;
  g.beginPath(); g.moveTo(-r * 1.1, 0); g.quadraticCurveTo(-r * 1.35, (f % 2 ? 1 : -1) * r * 0.25, -r * 1.5, (f % 2 ? 1 : -1) * r * 0.12); g.stroke();
  const sx = -r * 1.5, sy = (f % 2 ? 1 : -1) * r * 0.12, sp = [1, 0.65, 1.15, 0.75][f] * r * 0.28;
  g.fillStyle = '#ffb03a';
  g.beginPath();
  for (let i = 0; i < 8; i++) { const a = (i / 8) * TAU + f * 0.4, d = i % 2 ? sp * 0.45 : sp; g.lineTo(sx + Math.cos(a) * d, sy + Math.sin(a) * d); }
  g.closePath(); g.fill();
  g.fillStyle = '#fff3a8'; g.beginPath(); g.arc(sx, sy, sp * 0.35, 0, TAU); g.fill();
  ball(g, -r * 0.05, 0, r * 0.95, r * 0.95, skin, skinD, skinL, 2.2); // bloated body
  for (const [x, y, pr] of PUSTULES[look % 2]) glowDot(g, x * r, y * r, pr * r);
  for (let i = -1; i <= 1; i++) { // dynamite strapped to the back
    g.fillStyle = '#d23b2e'; g.strokeStyle = INK; g.lineWidth = 1.5;
    g.beginPath(); g.roundRect(-r * 1.15, i * r * 0.32 - r * 0.14, r * 0.7, r * 0.28, r * 0.1); g.fill(); g.stroke();
  }
  g.fillStyle = '#e8c48a'; g.beginPath(); g.rect(-r * 0.88, -r * 0.5, r * 0.14, r); g.fill(); g.stroke();
  const hx = r * 0.48, hr = r * 0.4;
  ball(g, hx, 0, hr, hr, '#f0a070', darker('#f0a070', 0.3), lighter('#f0a070', 0.3), 2);
  g.fillStyle = INK; g.beginPath(); g.ellipse(hx + hr * 0.78, 0, hr * 0.16, hr * 0.26, 0, 0, TAU); g.fill(); // gaping mouth
  eyes(g, hx + hr * 0.5, r * 0.16, r * 0.085);
}

function boss(g, r, look, f) {
  const tint = BOSS_VARIANTS[look]?.tint ?? '#b02a3c', skinD = darker(tint, 0.4), skinL = lighter(tint, 0.26);
  const s = STRIDE[f];
  foot(g, s * r * 0.4, -r * 0.48, r * 1.05, '#3a3146'); foot(g, -s * r * 0.4, r * 0.48, r * 1.05, '#3a3146');
  // bone spikes along the back
  for (let k = -2; k <= 2; k++) {
    const a = Math.PI + k * 0.36, bx = -r * 0.08 + Math.cos(a) * r * 0.66, by = Math.sin(a) * r * 0.92;
    spike(g, bx, by, -r * 0.08 + Math.cos(a) * r * 1.08, Math.sin(a) * r * 1.3, r * 0.1);
  }
  for (const side of [-1, 1]) {
    const sway = side * s * r * 0.09, sy = side * r * 0.72, hx = r * 1.22 + sway, hy = side * r * 0.7;
    limb(g, -r * 0.05, sy, hx, hy, r * 0.42, tint, 2.6);
    for (const c of [-1, 0, 1]) spike(g, hx + r * 0.18, hy + c * r * 0.13, hx + r * 0.46, hy + c * r * 0.2, r * 0.06); // claws
    ball(g, hx, hy, r * 0.3, r * 0.28, tint, skinD, skinL, 2.4);
  }
  ball(g, -r * 0.08, 0, r * 0.74, r, tint, skinD, skinL, 3);
  if (look === 0) { // Plaguelord: glowing boils
    for (const [x, y, pr] of [[-0.4, -0.5, 0.12], [-0.15, 0.55, 0.1], [-0.55, 0.15, 0.09], [0.05, -0.2, 0.07]]) glowDot(g, x * r, y * r, pr * r, '#9cff5a', 'rgba(140,255,90,0.4)');
  } else if (look === 1) { // Juggernaut: armour plates
    for (const side of [-1, 1]) {
      ball(g, -r * 0.12, side * r * 0.72, r * 0.36, r * 0.3, '#5a6270', '#363c47', '#8d96a4', 2.4);
      for (const k of [-1, 1]) { g.fillStyle = '#d6dce2'; g.beginPath(); g.arc(-r * 0.12 + k * r * 0.16, side * r * 0.72, 1.6, 0, TAU); g.fill(); }
    }
    g.fillStyle = '#5a6270'; g.strokeStyle = INK; g.lineWidth = 2;
    g.beginPath(); g.roundRect(-r * 0.62, -r * 0.36, r * 0.3, r * 0.72, 4); g.fill(); g.stroke();
  } else if (look === 2) { // Spitter Queen: acid sacs
    for (const [x, y, pr] of [[-0.5, -0.35, 0.17], [-0.58, 0.3, 0.15], [-0.25, 0.02, 0.13]]) glowDot(g, x * r, y * r, pr * r, '#b6ff4a', 'rgba(180,255,80,0.42)');
  } else if (look === 3) { // Gravedigger: caked in dirt, a shovel strapped to its back
    g.strokeStyle = INK; g.lineWidth = 2;
    g.fillStyle = '#9b7a52'; g.beginPath(); g.roundRect(-r * 0.95, -r * 0.08, r * 0.95, r * 0.16, 3); g.fill(); g.stroke(); // handle
    g.fillStyle = '#a9b2bc'; g.beginPath(); g.moveTo(-r * 0.95, -r * 0.3); g.lineTo(-r * 1.3, -r * 0.24); g.lineTo(-r * 1.42, 0); g.lineTo(-r * 1.3, r * 0.24); g.lineTo(-r * 0.95, r * 0.3); g.closePath(); g.fill(); g.stroke();
    g.fillStyle = '#5a3f26';
    for (const [x, y, pr] of [[-0.35, -0.55, 0.16], [-0.1, 0.6, 0.13], [-0.6, 0.42, 0.12], [0.05, -0.3, 0.09]]) { g.beginPath(); g.arc(x * r, y * r, pr * r, 0, TAU); g.fill(); }
  } else if (look === 4) { // Inferno Titan: glowing lava cracks
    g.lineCap = 'round';
    for (const [w, c] of [[r * 0.2, 'rgba(255,120,30,0.45)'], [r * 0.08, '#ffd36a']]) {
      g.strokeStyle = c; g.lineWidth = w;
      g.beginPath(); g.moveTo(-r * 0.7, -r * 0.6); g.lineTo(-r * 0.35, -r * 0.2); g.lineTo(-r * 0.55, r * 0.15); g.lineTo(-r * 0.2, r * 0.6); g.stroke();
      g.beginPath(); g.moveTo(-r * 0.1, -r * 0.75); g.lineTo(-r * 0.05, -r * 0.35); g.lineTo(r * 0.15, -r * 0.1); g.stroke();
    }
    glowDot(g, -r * 0.35, -r * 0.2, r * 0.12, '#ffe08a', 'rgba(255,150,40,0.5)');
  } else if (look === 5) { // Bone Colossus: a cage of ribs over its back
    g.strokeStyle = '#f4efe2'; g.lineCap = 'round';
    for (let k = -2; k <= 2; k++) {
      g.lineWidth = r * 0.13;
      g.beginPath(); g.arc(-r * 0.15 + k * r * 0.16, 0, r * 0.72, Math.PI * 0.62, Math.PI * 1.38); g.stroke();
    }
    g.lineWidth = r * 0.16; g.beginPath(); g.moveTo(-r * 0.8, 0); g.lineTo(r * 0.1, 0); g.stroke(); // spine
  } else if (look === 6) { // Storm Howler: crackling with lightning
    g.lineCap = 'round'; g.lineJoin = 'round';
    for (const [w, c] of [[r * 0.18, 'rgba(120,200,255,0.45)'], [r * 0.07, '#e8f8ff']]) {
      g.strokeStyle = c; g.lineWidth = w;
      g.beginPath(); g.moveTo(-r * 0.75, -r * 0.5); g.lineTo(-r * 0.4, -r * 0.15); g.lineTo(-r * 0.6, 0); g.lineTo(-r * 0.2, r * 0.45); g.stroke();
    }
    for (const [x, y, pr] of [[-0.3, -0.6, 0.1], [-0.55, 0.45, 0.09], [0.0, 0.55, 0.08]]) glowDot(g, x * r, y * r, pr * r, '#bff3ff', 'rgba(120,200,255,0.5)');
  }
  const hx = r * 0.3, hr = r * 0.4;
  for (const side of [-1, 1]) { // curved horns
    g.beginPath();
    g.moveTo(hx - hr * 0.15, side * hr * 0.72);
    g.quadraticCurveTo(hx - hr * 0.8, side * hr * 1.7, hx - hr * 1.6, side * hr * 1.35);
    g.quadraticCurveTo(hx - hr * 0.9, side * hr * 1.15, hx - hr * 0.55, side * hr * 0.4);
    g.closePath(); g.fillStyle = '#efe8d2'; g.fill(); g.lineWidth = 2; g.strokeStyle = INK; g.stroke();
  }
  ball(g, hx, 0, hr, hr, tint, skinD, skinL, 2.6);
  if (look === 1) { // helmet plate
    g.save(); g.beginPath(); g.arc(hx, 0, hr, 0, TAU); g.clip();
    g.fillStyle = '#5a6270'; g.fillRect(hx - hr, -hr, hr * 0.95, hr * 2);
    g.restore();
    g.beginPath(); g.arc(hx, 0, hr, 0, TAU); g.lineWidth = 2.6; g.strokeStyle = INK; g.stroke();
  }
  g.fillStyle = '#efe8d2'; g.strokeStyle = INK; g.lineWidth = 1.2; // fangs
  for (const side of [-1, 1]) { g.beginPath(); g.moveTo(hx + hr * 0.8, side * hr * 0.32); g.lineTo(hx + hr * 1.16, side * hr * 0.2); g.lineTo(hx + hr * 0.86, side * hr * 0.08); g.closePath(); g.fill(); g.stroke(); }
  eyes(g, hx + hr * 0.55, hr * 0.38, r * 0.07);
}

// ---- remains --------------------------------------------------------------------------------
/** A goo splat decal (no outline, so it sits flat on the ground). */
export function paintSplat(g, color, shape, size) {
  const c = size / 2, rnd = seeded(shape * 977 + 13);
  g.fillStyle = color;
  g.beginPath(); // lumpy central puddle
  const n = 9;
  for (let i = 0; i <= n; i++) {
    const a = (i / n) * TAU, rr = c * (0.38 + rnd() * 0.16);
    if (i === 0) g.moveTo(c + Math.cos(a) * rr, c + Math.sin(a) * rr); else g.lineTo(c + Math.cos(a) * rr, c + Math.sin(a) * rr);
  }
  g.closePath(); g.fill();
  for (let i = 0; i < 7; i++) { // droplets thrown outwards
    const a = rnd() * TAU, d = c * (0.5 + rnd() * 0.42), dr = c * (0.05 + rnd() * 0.08);
    g.beginPath(); g.arc(c + Math.cos(a) * d, c + Math.sin(a) * d, dr, 0, TAU); g.fill();
  }
  g.fillStyle = 'rgba(255,255,255,0.22)'; // wet shine
  g.beginPath(); g.ellipse(c - c * 0.12, c - c * 0.14, c * 0.16, c * 0.09, -0.6, 0, TAU); g.fill();
}

function seeded(seed) {
  let s = seed >>> 0;
  return () => { s = (s + 0x6d2b79f5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

// ---- players (drawn live: there are at most a handful, and they animate a lot) -------------------
const HEAD = 7.4; // player head radius
const WEAPON_GEOM = { // gun length and where it starts, in player space (+x = forward)
  pistol: { len: 11, x0: 10.5 },
  shotgun: { len: 25, x0: 1 },
  assault_rifle: { len: 27, x0: 0 },
  sniper_rifle: { len: 35, x0: 0 },
  crossbow: { len: 22, x0: 2 },
  grenade: { len: 4, x0: 9 },
  smg: { len: 17, x0: 5 },
  flamethrower: { len: 28, x0: 0 },
  rocket_launcher: { len: 34, x0: -6 },
};
/** Weapon skins (unlockable): colours for the metal, wood/handle and blade parts. */
const WSKINS = {
  camo: { metal: '#4f6b3a', wood: '#6b5a3a', blade: '#8fa06a', dot: '#2f3f24' },
  neon: { metal: '#1fd8ff', wood: '#ff3fd2', blade: '#b6ff3a', dot: '#ffffff' },
  gold: { metal: '#f2c14e', wood: '#c9962c', blade: '#ffe08a', dot: '#fff4c2' },
  bone: { metal: '#e8e0cc', wood: '#8a7a5e', blade: '#f6f1e4', dot: '#5a4a3a' },
  inferno: { metal: '#3a2420', wood: '#c2410c', blade: '#ff8a2a', dot: '#ffd36a' },
  tiger: { metal: '#f08a24', wood: '#3a2a1a', blade: '#ffb347', dot: '#1a1410' },
  frost_skin: { metal: '#bfefff', wood: '#5aa9e6', blade: '#e8fbff', dot: '#ffffff' },
};
/** Distance from a player's centre to the muzzle of a gun (for muzzle flashes). */
export const muzzleDistance = (id) => { const w = WEAPON_GEOM[id]; return w ? w.x0 + w.len + 1 : 20; };

function palette(p) {
  if (p._pal?.color === p.color && p._pal.skin === p.skin) return p._pal;
  p._pal = {
    color: p.color, skin: p.skin, bodyD: darker(p.color, 0.28), bodyL: lighter(p.color, 0.3),
    skinD: darker(p.skin, 0.28), hairL: lighter(p.hair, 0.18), hat: darker(p.color, 0.2), hatBand: darker(p.color, 0.42),
  };
  return p._pal;
}

/**
 * One player in its own space (already translated to its position and rotated to its aim).
 * `flash` paints it white for the hit blink; `downed` drops the weapon and spreads the arms.
 */
export function drawPlayer(g, p, weaponId, flash, downed, time) {
  const pal = palette(p);
  const body = flash ? '#ffffff' : p.color, bodyD = flash ? '#f0f0f0' : pal.bodyD, bodyL = flash ? '#ffffff' : pal.bodyL;
  const skin = flash ? '#ffffff' : p.skin, skinD = flash ? '#f0f0f0' : pal.skinD;
  g.lineJoin = 'round';
  const step = p.moving && !downed ? Math.sin(p.phase) : 0;
  // boots
  for (const side of [-1, 1]) ballLive(g, -1 + step * 5.5 * side, side * 5.6, 4, 3.1, '#3b3f58', '#262838', null, 1.6);
  ballLive(g, -1, 0, 9.6, 12.6, body, bodyD, bodyL);
  // backpack
  g.fillStyle = flash ? '#ffffff' : '#8a6a44'; g.strokeStyle = INK; g.lineWidth = 1.8;
  g.beginPath(); g.roundRect(-14, -5.6, 7.6, 11.2, 3); g.fill(); g.stroke();
  g.fillStyle = flash ? '#ffffff' : '#a5845a'; g.beginPath(); g.roundRect(-13.1, -4.4, 2.8, 8.8, 1.4); g.fill();

  const kick = (p.kick ?? 0) * 3.5;
  if (downed) { // arms flung out
    for (const side of [-1, 1]) { limb(g, 0, side * 8.5, 3, side * 15, 4.6, body, 1.6); ballLive(g, 3.5, side * 15.5, 3.3, 3.3, skin, skinD, null, 1.5); }
  } else if (weaponId === 'claws') { // a turned player: both arms reaching forward, bare clawed hands
    const reach = (p.swing ?? 0) * 5;
    for (const side of [-1, 1]) {
      limb(g, 1, side * 8.5, 13 + reach, side * 5.5, 4.6, body, 1.6);
      ballLive(g, 14 + reach, side * 5.5, 3.4, 3.4, skin, skinD, null, 1.5);
      g.strokeStyle = flash ? '#ffffff' : '#f4f0e6'; g.lineWidth = 1.1; g.beginPath();
      for (const k of [-1.6, 0, 1.6]) { g.moveTo(16.5 + reach, side * 5.5 + k); g.lineTo(19.5 + reach, side * 5.5 + k * 1.3); }
      g.stroke();
    }
  } else if (WEAPON_GEOM[weaponId]) gunPose(g, weaponId, kick, body, skin, skinD, flash, WSKINS[p.wskin]);
  else meleePose(g, weaponId, p.swing ?? 0, body, skin, skinD, flash, WSKINS[p.wskin]);

  // head
  const hx = 1;
  if (p.style === 2 && !flash) ballLive(g, hx - 9.6, 0, 3.3, 2.9, p.hair, darker(p.hair, 0.3), null, 1.6); // ponytail
  ballLive(g, hx, 0, HEAD, HEAD, skin, skinD, flash ? null : lighter(p.skin, 0.25));
  if (!flash && !FULL_HATS.has(p.hat)) hairdo(g, p, hx, pal);
  if (!flash && p.hat && p.hat !== 'none') drawHat(g, p.hat, hx, pal);
  if (!flash && p.hat && p.hat !== 'none' && p.hat !== 'halo') return; // headgear covers the face from above: no eyes (a halo floats over it)
  if (downed) { // dizzy X eyes
    g.strokeStyle = INK; g.lineWidth = 1.4;
    g.beginPath();
    for (const side of [-1, 1]) { const ex = hx + 4.4, ey = side * 2.8; g.moveTo(ex - 1.3, ey - 1.3); g.lineTo(ex + 1.3, ey + 1.3); g.moveTo(ex + 1.3, ey - 1.3); g.lineTo(ex - 1.3, ey + 1.3); }
    g.stroke();
  } else if (weaponId === 'claws') { // glowing red zombie eyes
    g.fillStyle = '#ff3b3b';
    g.beginPath(); g.arc(hx + 4.6, -2.8, 1.6, 0, TAU); g.arc(hx + 4.6, 2.8, 1.6, 0, TAU); g.fill();
  } else {
    g.fillStyle = INK;
    g.beginPath(); g.arc(hx + 4.6, -2.8, 1.4, 0, TAU); g.arc(hx + 4.6, 2.8, 1.4, 0, TAU); g.fill();
    g.fillStyle = '#ffffff';
    g.beginPath(); g.arc(hx + 5, -3.2, 0.5, 0, TAU); g.arc(hx + 5, 2.4, 0.5, 0, TAU); g.fill();
  }
}

function gunPose(g, id, kick, body, skin, skinD, flash, ws) {
  const w = WEAPON_GEOM[id], x0 = w.x0 - kick, len = w.len;
  let rh, lh; // right (y > 0) and left hand
  if (id === 'pistol') { rh = [x0 + 2.5, 2.4]; lh = [x0 + 1.5, -2.2]; }
  else if (id === 'grenade') { rh = [x0 + 2, 5]; lh = [3, -10]; }
  else { rh = [x0 + len * 0.3, 4]; lh = [x0 + len * 0.62, 0.6]; }
  limb(g, 1, 8.5, rh[0], rh[1], 4.6, body, 1.6);
  limb(g, 1, -8.5, lh[0], lh[1], 4.6, body, 1.6);
  const metal = flash ? '#ffffff' : ws?.metal ?? '#2b3340', wood = flash ? '#ffffff' : ws?.wood ?? '#9a6a3a';
  g.strokeStyle = INK; g.lineWidth = 1.5;
  if (id === 'grenade') { // a pineapple grenade held up in the right hand
    const gx = rh[0] + 3, gy = rh[1];
    ballLive(g, gx, gy, 4.2, 4.6, flash ? '#ffffff' : ws?.metal ?? '#4e7a3a', flash ? '#f0f0f0' : darker(ws?.metal ?? '#4e7a3a', 0.35), null, 1.5);
    g.strokeStyle = INK; g.lineWidth = 0.9; g.beginPath(); g.moveTo(gx - 3.6, gy); g.lineTo(gx + 3.6, gy); g.moveTo(gx, gy - 4); g.lineTo(gx, gy + 4); g.stroke();
    g.fillStyle = flash ? '#ffffff' : '#c9d2dc'; g.strokeStyle = INK; g.lineWidth = 1.2;
    g.beginPath(); g.roundRect(gx - 5.6, gy - 1.4, 2.4, 2.8, 0.8); g.fill(); g.stroke(); // lever
    g.beginPath(); g.arc(gx - 6.6, gy - 2.6, 1.6, 0, TAU); g.stroke(); // pin ring
  } else if (id === 'crossbow') {
    const y = 1.2;
    g.fillStyle = wood; g.beginPath(); g.roundRect(x0, y - 2.4, len * 0.85, 4.8, 1.8); g.fill(); g.stroke(); // stock
    const bx = x0 + len * 0.78; // bow limbs across the front, with the string pulled back
    g.strokeStyle = INK; g.lineWidth = 4.4; g.beginPath(); g.moveTo(bx - 4, y - 11); g.quadraticCurveTo(bx + 3, y, bx - 4, y + 11); g.stroke();
    g.strokeStyle = metal; g.lineWidth = 2.2; g.beginPath(); g.moveTo(bx - 4, y - 11); g.quadraticCurveTo(bx + 3, y, bx - 4, y + 11); g.stroke();
    g.strokeStyle = flash ? '#ffffff' : '#efe6cf'; g.lineWidth = 0.9; g.beginPath(); g.moveTo(bx - 4, y - 11); g.lineTo(x0 + len * 0.32, y); g.lineTo(bx - 4, y + 11); g.stroke();
    if (kick < 1) { // the loaded bolt
      g.strokeStyle = flash ? '#ffffff' : '#7a5232'; g.lineWidth = 1.6; g.beginPath(); g.moveTo(x0 + len * 0.32, y); g.lineTo(x0 + len + 3, y); g.stroke();
      g.fillStyle = flash ? '#ffffff' : '#c9d2dc'; g.strokeStyle = INK; g.lineWidth = 1;
      g.beginPath(); g.moveTo(x0 + len + 6, y); g.lineTo(x0 + len + 2, y - 2); g.lineTo(x0 + len + 2, y + 2); g.closePath(); g.fill(); g.stroke();
    }
  } else if (id === 'pistol') {
    g.fillStyle = metal; g.beginPath(); g.roundRect(x0, -2.2, len, 4.4, 1.6); g.fill(); g.stroke();
  } else if (id === 'smg') {
    const y = 1.4;
    g.fillStyle = metal; g.beginPath(); g.roundRect(x0, y - 2.6, len * 0.7, 5.2, 1.6); g.fill(); g.stroke();
    g.beginPath(); g.roundRect(x0 + len * 0.65, y - 1.3, len * 0.35, 2.6, 1); g.fill(); g.stroke();
    g.beginPath(); g.roundRect(x0 + len * 0.3, y + 1.8, 3, 7, 1); g.fill(); g.stroke(); // long magazine
  } else if (id === 'flamethrower') {
    const y = 1.6;
    g.fillStyle = flash ? '#ffffff' : '#c0392b'; g.beginPath(); g.roundRect(x0 - 2, y - 4.2, len * 0.42, 8.4, 3); g.fill(); g.stroke(); // fuel tank
    g.fillStyle = metal; g.beginPath(); g.roundRect(x0 + len * 0.38, y - 1.8, len * 0.62, 3.6, 1.4); g.fill(); g.stroke(); // nozzle
    g.fillStyle = flash ? '#ffffff' : '#ffb03a'; g.beginPath(); g.arc(x0 + len + 1, y, 1.8, 0, TAU); g.fill(); // pilot light
  } else if (id === 'rocket_launcher') {
    const y = 1.2;
    g.fillStyle = flash ? '#ffffff' : ws?.metal ?? '#4e6a3a'; g.beginPath(); g.roundRect(x0, y - 3.6, len, 7.2, 3); g.fill(); g.stroke(); // tube
    g.fillStyle = metal; g.beginPath(); g.roundRect(x0 + len * 0.4, y + 3, 3.2, 5, 1); g.fill(); g.stroke(); // grip
    g.fillStyle = flash ? '#ffffff' : '#2b3340'; g.beginPath(); g.ellipse(x0 + len, y, 1.6, 3.4, 0, 0, TAU); g.fill();
    if (kick < 1) { g.fillStyle = flash ? '#ffffff' : '#d23b2e'; g.beginPath(); g.moveTo(x0 + len + 6, y); g.lineTo(x0 + len, y - 3); g.lineTo(x0 + len, y + 3); g.closePath(); g.fill(); g.stroke(); } // loaded rocket
  } else {
    const y = 1.6;
    g.fillStyle = id === 'assault_rifle' ? metal : wood; // stock
    g.beginPath(); g.roundRect(x0, y - 2.8, len * 0.36, 5.6, 2); g.fill(); g.stroke();
    g.fillStyle = metal; // body + barrel
    g.beginPath(); g.roundRect(x0 + len * 0.3, y - 2.5, len * 0.4, 5, 1.6); g.fill(); g.stroke();
    g.beginPath(); g.roundRect(x0 + len * 0.66, y - (id === 'shotgun' ? 2 : 1.4), len * 0.34, id === 'shotgun' ? 4 : 2.8, 1.2); g.fill(); g.stroke();
    if (id === 'sniper_rifle') { g.fillStyle = flash ? '#ffffff' : '#46505e'; g.beginPath(); g.roundRect(x0 + len * 0.36, y - 4.6, len * 0.26, 3, 1.4); g.fill(); g.stroke(); } // scope
    if (id === 'assault_rifle') { g.fillStyle = metal; g.beginPath(); g.roundRect(x0 + len * 0.42, y + 1.5, 3.4, 5, 1); g.fill(); g.stroke(); } // magazine
  }
  ballLive(g, rh[0], rh[1], 3.3, 3.3, skin, skinD, null, 1.5);
  ballLive(g, lh[0], lh[1], 3.3, 3.3, skin, skinD, null, 1.5);
}

function meleePose(g, id, swing, body, skin, skinD, flash, ws) {
  // rest: held across the front; a swing sweeps it from the left to the right
  const a = swing > 0 ? -1.35 + (1 - swing) * 2.5 : -0.4;
  const hx = 9, hy = 6, ca = Math.cos(a), sa = Math.sin(a);
  const lhx = hx - ca * 4.5, lhy = hy - sa * 4.5;
  limb(g, 1, 8.5, hx, hy, 4.6, body, 1.6);
  limb(g, 1, -8.5, lhx, lhy, 4.6, body, 1.6);
  g.translate(hx, hy); g.rotate(a); // undone below (no save(): it is slow)
  g.strokeStyle = INK; g.lineWidth = 1.5;
  const handle = flash ? '#ffffff' : ws ? (id === 'crowbar' ? ws.metal : ws.wood) : id === 'crowbar' ? '#8a929c' : '#b07a3e';
  const blade = flash ? '#ffffff' : ws?.blade ?? '#c9d2dc';
  if (id === 'bat') {
    g.fillStyle = flash ? '#ffffff' : ws?.wood ?? '#c89a5a';
    g.beginPath(); g.moveTo(-6, -1.6); g.lineTo(20, -3.2); g.quadraticCurveTo(23, 0, 20, 3.2); g.lineTo(-6, 1.6); g.closePath(); g.fill(); g.stroke();
  } else if (id === 'machete') {
    g.fillStyle = handle; g.beginPath(); g.roundRect(-6, -1.6, 9, 3.2, 1.2); g.fill(); g.stroke();
    g.fillStyle = blade; g.beginPath(); g.moveTo(3, -2); g.lineTo(22, -3.6); g.quadraticCurveTo(26, -1, 22, 2.6); g.lineTo(3, 2); g.closePath(); g.fill(); g.stroke();
  } else if (id === 'crowbar') {
    g.fillStyle = handle; g.beginPath(); g.roundRect(-6, -1.5, 25, 3, 1.4); g.fill(); g.stroke();
    g.beginPath(); g.moveTo(19, -1.5); g.quadraticCurveTo(24, -2, 23, -6); g.lineTo(21, -6); g.quadraticCurveTo(21.5, -3, 19, 1.5); g.closePath(); g.fill(); g.stroke();
    g.fillStyle = flash ? '#ffffff' : '#d9603a'; g.fillRect(-6, -1.5, 6, 3);
  } else { // axe / pickaxe
    g.fillStyle = handle; g.beginPath(); g.roundRect(-6, -1.6, 26, 3.2, 1.4); g.fill(); g.stroke();
    g.fillStyle = blade;
    g.beginPath();
    if (id === 'axe') { g.moveTo(14, -1.5); g.quadraticCurveTo(22, -9, 25, -2.5); g.lineTo(25, 2.5); g.quadraticCurveTo(22, 9, 14, 1.5); }
    else { g.moveTo(19, -1); g.quadraticCurveTo(14, -11, 6, -12); g.quadraticCurveTo(17, -10, 23, 0); g.quadraticCurveTo(17, 10, 6, 12); g.quadraticCurveTo(14, 11, 19, 1); }
    g.closePath(); g.fill(); g.stroke();
  }
  g.rotate(-a); g.translate(-hx, -hy);
  ballLive(g, hx, hy, 3.3, 3.3, skin, skinD, null, 1.5);
  ballLive(g, lhx, lhy, 3.3, 3.3, skin, skinD, null, 1.5);
}

// ---- hats (unlockable looks), drawn over the head in player space (+x = facing) ------------------
const FULL_HATS = new Set(['cap', 'helmet', 'cowboy', 'viking', 'miner', 'chef_hat', 'pirate_hat', 'wizard_hat']); // these cover the hair completely
function drawHat(g, hat, hx, pal) {
  g.strokeStyle = INK; g.lineJoin = 'round';
  switch (hat) {
    case 'cap': {
      g.fillStyle = pal.hatBand; g.lineWidth = 1.6; // brim pointing forward
      g.beginPath(); g.ellipse(hx + 6.2, 0, 4.4, 6.2, 0, -Math.PI / 2, Math.PI / 2); g.closePath(); g.fill(); g.stroke();
      ballLive(g, hx - 0.4, 0, 7.6, 7.6, pal.hat, pal.hatBand, pal.bodyL, 2);
      g.fillStyle = pal.hatBand; g.beginPath(); g.arc(hx - 0.4, 0, 1.4, 0, TAU); g.fill(); // button
      return;
    }
    case 'bandana': {
      g.fillStyle = '#d6333a'; g.lineWidth = 1.6;
      g.beginPath(); g.arc(hx, 0, HEAD + 0.4, -2.1, 2.1, true); g.arc(hx, 0, HEAD - 2.6, 2.1, -2.1); g.closePath(); g.fill(); g.stroke(); // band round the back of the head
      for (const side of [-1, 1]) { g.beginPath(); g.moveTo(hx - 6.6, side * 1.2); g.lineTo(hx - 12.5, side * 4.2); g.lineTo(hx - 11, side * 0.6); g.closePath(); g.fill(); g.stroke(); } // knot tails
      g.fillStyle = '#ffffff'; for (const a of [2.5, 3.14, 3.8]) { g.beginPath(); g.arc(hx + Math.cos(a) * (HEAD - 1.1), Math.sin(a) * (HEAD - 1.1), 0.8, 0, TAU); g.fill(); }
      return;
    }
    case 'headphones': {
      g.lineWidth = 2.6; g.beginPath(); g.moveTo(hx - 1, -HEAD - 0.6); g.quadraticCurveTo(hx - 4, 0, hx - 1, HEAD + 0.6); g.strokeStyle = INK; g.stroke();
      g.lineWidth = 1.4; g.strokeStyle = '#3a3f4b'; g.stroke();
      for (const side of [-1, 1]) ballLive(g, hx - 0.5, side * (HEAD + 0.4), 3, 2.4, '#ff5a5f', '#b8383c', '#ffb0b0', 1.5);
      return;
    }
    case 'helmet': {
      ballLive(g, hx - 0.6, 0, 8.8, 8.8, '#6b7a45', '#4a5530', '#94a466', 2);
      g.strokeStyle = '#4a5530'; g.lineWidth = 1.2; g.beginPath(); g.arc(hx - 0.6, 0, 6.4, 0, TAU); g.stroke();
      g.fillStyle = '#3a3f2a'; g.beginPath(); g.roundRect(hx - 5, -1.2, 6, 2.4, 1); g.fill(); // strap clip
      return;
    }
    case 'cowboy': {
      ballLive(g, hx - 0.5, 0, 12.2, 11.4, '#b07a3e', '#7a5228', '#d0a26a', 1.8); // wide brim
      ballLive(g, hx - 1, 0, 6.6, 5.6, '#c48a4a', '#8a5f30', '#e0b47c', 1.8); // crown
      g.strokeStyle = '#5a3a1e'; g.lineWidth = 1.4; g.beginPath(); g.ellipse(hx - 1, 0, 5.2, 4.2, 0, 0, TAU); g.stroke(); // band
      return;
    }
    case 'viking': {
      for (const side of [-1, 1]) { // horns out to the sides
        g.beginPath(); g.moveTo(hx - 1.5, side * 6.4); g.quadraticCurveTo(hx + 1, side * 13, hx + 6, side * 13.4); g.quadraticCurveTo(hx + 1.5, side * 10, hx + 2, side * 5.6); g.closePath();
        g.fillStyle = '#efe8d2'; g.fill(); g.lineWidth = 1.6; g.stroke();
      }
      ballLive(g, hx - 0.4, 0, 8.4, 8.4, '#9aa3ad', '#646d78', '#d6dce2', 2);
      g.fillStyle = '#c9a15a'; g.beginPath(); g.roundRect(hx - 1.6, -8.2, 3.2, 16.4, 1.4); g.fill(); g.lineWidth = 1.2; g.stroke(); // centre band
      return;
    }
    case 'crown': {
      g.fillStyle = '#ffd34d'; g.lineWidth = 1.5;
      g.beginPath();
      for (let i = 0; i < 10; i++) { const a = (i / 10) * TAU, d = i % 2 ? 4.2 : 7.4; g.lineTo(hx - 1 + Math.cos(a) * d, Math.sin(a) * d); }
      g.closePath(); g.fill(); g.stroke();
      g.beginPath(); g.arc(hx - 1, 0, 3.6, 0, TAU); g.fillStyle = '#e6a91f'; g.fill(); g.stroke();
      g.fillStyle = '#ff5a8a'; g.beginPath(); g.arc(hx - 1, 0, 1.6, 0, TAU); g.fill(); // jewel
      return;
    }
    case 'miner': { // yellow hard hat with a lamp facing forward
      ballLive(g, hx - 0.6, 0, 8.8, 8.8, '#f2c14e', '#b8891f', '#ffe08a', 2);
      g.strokeStyle = '#b8891f'; g.lineWidth = 1.4; g.beginPath(); g.moveTo(hx - 8, 0); g.lineTo(hx + 6, 0); g.stroke(); // ridge
      g.fillStyle = 'rgba(255,240,170,0.35)'; g.beginPath(); g.moveTo(hx + 8, -2.4); g.lineTo(hx + 22, -6); g.lineTo(hx + 22, 6); g.lineTo(hx + 8, 2.4); g.closePath(); g.fill(); // beam
      g.strokeStyle = INK; g.lineWidth = 1.4; g.fillStyle = '#fff6c9';
      g.beginPath(); g.arc(hx + 7, 0, 2.6, 0, TAU); g.fill(); g.stroke();
      return;
    }
    case 'horns': { // the boss's curved horns
      for (const side of [-1, 1]) {
        g.beginPath(); g.moveTo(hx - 1, side * 4.4); g.quadraticCurveTo(hx - 6, side * 12.5, hx - 13, side * 10.5); g.quadraticCurveTo(hx - 6, side * 9, hx - 3.6, side * 2.4); g.closePath();
        g.fillStyle = '#efe8d2'; g.fill(); g.lineWidth = 1.6; g.stroke();
        g.strokeStyle = '#b8ad92'; g.lineWidth = 1; g.beginPath(); g.moveTo(hx - 6, side * 8.4); g.lineTo(hx - 5, side * 6.2); g.stroke(); g.strokeStyle = INK;
      }
      return;
    }
    case 'halo': { // a glowing golden ring hovering over the head
      g.strokeStyle = 'rgba(255,220,90,0.45)'; g.lineWidth = 5; g.beginPath(); g.ellipse(hx - 1, 0, 9.4, 9.4, 0, 0, TAU); g.stroke();
      g.strokeStyle = '#ffd34d'; g.lineWidth = 2.2; g.stroke();
      g.strokeStyle = '#fff4c2'; g.lineWidth = 0.9; g.stroke();
      return;
    }
    case 'party_hat': { // a striped cone seen from above, with a pompom on top
      ballLive(g, hx - 1, 0, 6.8, 6.8, '#ff6fae', '#c2477e', '#ffb3d4', 1.8);
      g.strokeStyle = '#ffe14d'; g.lineWidth = 1.6;
      for (let i = 0; i < 5; i++) { const a = (i / 5) * TAU + 0.3; g.beginPath(); g.moveTo(hx - 1 + Math.cos(a) * 1.5, Math.sin(a) * 1.5); g.lineTo(hx - 1 + Math.cos(a + 0.5) * 6.2, Math.sin(a + 0.5) * 6.2); g.stroke(); }
      g.strokeStyle = INK; g.fillStyle = '#7be8ff'; g.lineWidth = 1.3; g.beginPath(); g.arc(hx - 1, 0, 2.4, 0, TAU); g.fill(); g.stroke();
      return;
    }
    case 'chef_hat': { // a puffy white toque
      for (const [dx, dy, r] of [[-4, -3.4, 5], [-4, 3.4, 5], [1, 0, 5.6]]) ballLive(g, hx + dx, dy, r, r, '#ffffff', '#cfd6de', '#ffffff', 1.6);
      g.strokeStyle = '#cfd6de'; g.lineWidth = 1.1; g.beginPath(); g.arc(hx - 1.5, 0, 3, 0, TAU); g.stroke();
      return;
    }
    case 'pirate_hat': { // black tricorn with gold trim and a tiny skull
      g.fillStyle = '#2a2730'; g.lineWidth = 1.8;
      g.beginPath(); g.moveTo(hx + 8.5, 0); g.quadraticCurveTo(hx + 1, -5, hx - 7.5, -9.5); g.quadraticCurveTo(hx - 4, 0, hx - 7.5, 9.5); g.quadraticCurveTo(hx + 1, 5, hx + 8.5, 0); g.closePath(); g.fill(); g.stroke();
      g.strokeStyle = '#e0b84a'; g.lineWidth = 1.2; g.stroke();
      g.fillStyle = '#f1ece0'; g.strokeStyle = INK; g.lineWidth = 0.9; g.beginPath(); g.arc(hx + 1, 0, 2, 0, TAU); g.fill(); g.stroke();
      g.fillStyle = INK; g.beginPath(); g.arc(hx + 1.6, -0.7, 0.45, 0, TAU); g.arc(hx + 1.6, 0.7, 0.45, 0, TAU); g.fill();
      return;
    }
    case 'wizard_hat': { // wide purple brim, a pointy crown and stars
      ballLive(g, hx - 0.5, 0, 11.6, 11, '#5b3aa8', '#3d2478', '#7d5cd0', 1.8);
      ballLive(g, hx - 1.5, 0, 5.8, 5.8, '#6c46c4', '#45288a', '#9a7ae6', 1.6);
      g.fillStyle = '#ffe14d';
      for (const [dx, dy, r] of [[-7, -6, 1.4], [3.5, 7.5, 1.1], [5.5, -6, 1], [-1.5, 0, 1.6]]) {
        g.beginPath(); for (let i = 0; i < 8; i++) { const a = (i / 8) * TAU, d = i % 2 ? r * 0.45 : r; g.lineTo(hx + dx + Math.cos(a) * d, dy + Math.sin(a) * d); } g.closePath(); g.fill();
      }
      return;
    }
    default:
  }
}

// Where the hair ellipse (or the beanie circle) crosses the head outline, so hair can be drawn as one
// closed path inside the head: no clip() needed. Angles are found once by bisection.
const HAIR = { cx: -3.2, rx: 6.6, ry: 8.4 }, BEANIE = { cx: -2.8, r: 8.7 };
function crossing(inside) { // head angle in (0, π) where `inside(x, y)` turns true, walking from 0 towards π
  let lo = 0, hi = Math.PI;
  for (let i = 0; i < 40; i++) { const m = (lo + hi) / 2; if (inside(HEAD * Math.cos(m), HEAD * Math.sin(m))) hi = m; else lo = m; }
  return hi;
}
const HAIR_T = crossing((x, y) => ((x - HAIR.cx) / HAIR.rx) ** 2 + (y / HAIR.ry) ** 2 <= 1);
const HAIR_P = Math.atan2(HEAD * Math.sin(HAIR_T) / HAIR.ry, (HEAD * Math.cos(HAIR_T) - HAIR.cx) / HAIR.rx);
const BEANIE_T = crossing((x, y) => (x - BEANIE.cx) ** 2 + y * y <= BEANIE.r * BEANIE.r);
const BEANIE_P = Math.atan2(HEAD * Math.sin(BEANIE_T), HEAD * Math.cos(BEANIE_T) - BEANIE.cx);

function hairdo(g, p, hx, pal) {
  const style = p.style ?? 0;
  if (style === 3) { // beanie with a pompom
    g.fillStyle = pal.hat;
    g.beginPath(); g.arc(hx, 0, HEAD, BEANIE_T, TAU - BEANIE_T); g.arc(hx + BEANIE.cx, 0, BEANIE.r, -BEANIE_P, BEANIE_P); g.closePath(); g.fill();
    const e = BEANIE_P - 0.02; // the band, kept just inside the head
    g.fillStyle = pal.hatBand; g.beginPath(); g.arc(hx + BEANIE.cx, 0, BEANIE.r, -e, e); g.arc(hx + BEANIE.cx, 0, 6.8, e, -e, true); g.closePath(); g.fill();
    g.beginPath(); g.arc(hx, 0, HEAD, 0, TAU); g.lineWidth = 2; g.strokeStyle = INK; g.stroke();
    ballLive(g, hx - 3.8, 0, 2.5, 2.5, '#ffffff', '#d8dde4', null, 1.4);
    return;
  }
  g.fillStyle = p.hair;
  g.beginPath(); g.arc(hx, 0, HEAD, HAIR_T, TAU - HAIR_T); g.ellipse(hx + HAIR.cx, 0, HAIR.rx, HAIR.ry, 0, -HAIR_P, HAIR_P); g.closePath(); g.fill();
  g.fillStyle = pal.hairL; g.beginPath(); g.ellipse(hx - 2, -2.8, 2.4, 1.5, -0.4, 0, TAU); g.fill();
  if (style === 1) { // spikes poking out at the back
    g.fillStyle = p.hair; g.strokeStyle = INK; g.lineWidth = 1.5;
    g.beginPath();
    for (let i = 0; i <= 6; i++) { const a = Math.PI * 0.62 + (i / 6) * Math.PI * 0.76, d = i % 2 ? 6.8 : 9.2; g.lineTo(hx + Math.cos(a) * d, Math.sin(a) * d); }
    g.closePath(); g.fill(); g.stroke();
  }
  g.beginPath(); g.arc(hx, 0, HEAD, 0, TAU); g.lineWidth = 2; g.strokeStyle = INK; g.stroke();
}

// ---- vehicles (drawn under the rider, in the rider's space: +x = facing) -------------------------
/** kind: 1 motorcycle, 2 car (VEHICLE_ORDER index + 1). */
export function drawVehicle(g, kind, flash, moving, time) {
  g.lineJoin = 'round';
  const wob = moving ? Math.sin(time * 40) * 0.4 : 0;
  if (kind === 1) {
    g.fillStyle = 'rgba(0,0,0,0.25)'; g.beginPath(); g.ellipse(2, 3, 24, 9, 0, 0, TAU); g.fill();
    for (const x of [-15, 17]) ballLive(g, x, wob, 6.5, 4, '#2b2b30', '#18181c', '#55555c', 1.8); // wheels
    g.fillStyle = flash ? '#ffffff' : '#d23b2e'; g.strokeStyle = INK; g.lineWidth = 2;
    g.beginPath(); g.roundRect(-12, -5, 26, 10, 4); g.fill(); g.stroke(); // body
    g.fillStyle = flash ? '#ffffff' : '#2b3340'; g.beginPath(); g.roundRect(-10, -3.5, 12, 7, 3); g.fill(); g.stroke(); // seat
    g.strokeStyle = INK; g.lineWidth = 2.6; g.beginPath(); g.moveTo(14, -9); g.lineTo(14, 9); g.stroke(); // handlebar
    g.strokeStyle = '#c9d2dc'; g.lineWidth = 1.4; g.beginPath(); g.moveTo(14, -9); g.lineTo(14, 9); g.stroke();
    g.fillStyle = '#ffe9a0'; g.beginPath(); g.arc(20, 0, 2.2, 0, TAU); g.fill(); // headlight
    return;
  }
  g.fillStyle = 'rgba(0,0,0,0.25)'; g.beginPath(); g.roundRect(-24, -15, 54, 34, 8); g.fill();
  for (const [x, y] of [[-14, -15], [-14, 15], [16, -15], [16, 15]]) ballLive(g, x, y + wob * 0.5, 6, 3.4, '#2b2b30', '#18181c', null, 1.6);
  g.fillStyle = flash ? '#ffffff' : '#3e7fd1'; g.strokeStyle = INK; g.lineWidth = 2.4;
  g.beginPath(); g.roundRect(-26, -15, 54, 30, 8); g.fill(); g.stroke(); // body
  g.fillStyle = flash ? '#ffffff' : '#2f63a8'; g.beginPath(); g.roundRect(12, -13, 14, 26, 5); g.fill(); // hood
  g.fillStyle = flash ? '#ffffff' : 'rgba(170,220,255,0.85)'; g.strokeStyle = INK; g.lineWidth = 1.6;
  g.beginPath(); g.roundRect(4, -11, 7, 22, 3); g.fill(); g.stroke(); // windscreen
  g.beginPath(); g.roundRect(-22, -10, 5, 20, 2); g.fill(); g.stroke(); // rear window
  g.fillStyle = '#ffe9a0'; for (const y of [-9, 9]) { g.beginPath(); g.arc(27, y, 2.3, 0, TAU); g.fill(); }
  g.fillStyle = '#ff5a5f'; for (const y of [-10, 10]) { g.beginPath(); g.arc(-26, y, 1.8, 0, TAU); g.fill(); }
}
