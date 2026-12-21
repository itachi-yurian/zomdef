import { INK, darker } from './characters.js';

/**
 * Building art, painted once per (type, level, size, open, join mask) into sprites by the AssetManager.
 * Buildings are drawn in a light 3/4 view: the top face covers the footprint and a darker front
 * (south) face hangs below it, which reads as height. Walls and gates join their neighbours:
 * `mask` has a bit for each side that touches another wall (1 N, 2 E, 4 S, 8 W), and joined sides
 * get no outline, so a row of walls looks like one wall.
 */
const TAU = Math.PI * 2;
export const MARGIN = 6; // sprite padding around the footprint (spikes, shadows)
export const BELOW = 18; // extra room under the footprint for the front face and its shadow

/** How tall each kind of building looks (depth of its front face). */
export function faceDepth(type) {
  if (type === 'spike_trap' || type === 'electric_trap' || type === 'landmine') return 0;
  if (type.endsWith('_wall') || type.endsWith('_gate')) return 9;
  if (type.endsWith('_turret')) return 7;
  return 10;
}
export const joins = (type) => type.endsWith('_wall') || type.endsWith('_gate');

// ---- shared pieces ---------------------------------------------------------------------------
function radii(mask, r) { // round a corner only where neither side joins anything
  const n = !(mask & 1), e = !(mask & 2), s = !(mask & 4), w = !(mask & 8);
  return [n && w ? r : 0, n && e ? r : 0, s && e ? r : 0, s && w ? r : 0];
}

/** Outline only the sides that do not join a neighbour. */
function edges(g, x, y, w, h, mask, rr, lw = 2.6) {
  const [tl, tr, br, bl] = rr;
  g.beginPath();
  if (!(mask & 1)) { g.moveTo(x + tl, y); g.lineTo(x + w - tr, y); }
  if (tr) { g.moveTo(x + w - tr, y); g.arcTo(x + w, y, x + w, y + tr, tr); }
  if (!(mask & 2)) { g.moveTo(x + w, y + tr); g.lineTo(x + w, y + h - br); }
  if (br) { g.moveTo(x + w, y + h - br); g.arcTo(x + w, y + h, x + w - br, y + h, br); }
  if (!(mask & 4)) { g.moveTo(x + w - br, y + h); g.lineTo(x + bl, y + h); }
  if (bl) { g.moveTo(x + bl, y + h); g.arcTo(x, y + h, x, y + h - bl, bl); }
  if (!(mask & 8)) { g.moveTo(x, y + h - bl); g.lineTo(x, y + tl); }
  if (tl) { g.moveTo(x, y + tl); g.arcTo(x, y, x + tl, y, tl); }
  g.lineWidth = lw; g.strokeStyle = INK; g.stroke();
}

/**
 * Drop shadow, front face and top face of a box on a W×H footprint. `top(g)` paints the top
 * texture and `front(g, y0, d)` the front texture; both are clipped to their face.
 */
function block(g, W, H, D, mask, c, top, front, r = 5) {
  const rr = radii(mask, r);
  g.fillStyle = 'rgba(0,0,0,0.2)'; // shadow falls south-east, never onto a joined neighbour
  if (!(mask & 4)) { const x0 = mask & 8 ? 0 : 3, x1 = mask & 2 ? W : W + 3.5; g.beginPath(); g.roundRect(x0, H + D - 2, x1 - x0, 6, [0, 0, mask & 2 ? 0 : 4, mask & 8 ? 0 : 4]); g.fill(); }
  if (!(mask & 2)) { const y1 = mask & 4 ? H : H + D + 1; g.beginPath(); g.roundRect(W - 1, 5, 4.5, y1 - 5, [0, 4, mask & 4 ? 0 : 4, 0]); g.fill(); }
  if (D && !(mask & 4)) {
    const fr = [0, 0, mask & 2 ? 0 : r, mask & 8 ? 0 : r];
    g.save();
    g.beginPath(); g.roundRect(0, H - 3, W, D + 3, fr); g.fillStyle = c.side; g.fill(); g.clip();
    front?.(g, H - 3, D + 3);
    g.fillStyle = 'rgba(0,0,0,0.18)'; g.fillRect(0, H + D - 2.4, W, 2.4);
    g.restore();
    edges(g, 0, H - 3, W, D + 3, mask | 1, fr);
  }
  g.save();
  g.beginPath(); g.roundRect(0, 0, W, H, rr); g.fillStyle = c.top; g.fill(); g.clip();
  top?.(g);
  g.strokeStyle = 'rgba(255,255,255,0.3)'; g.lineWidth = 2; // bevel catching the light on open north/west edges
  g.beginPath();
  if (!(mask & 1)) { g.moveTo(rr[0] + 2.4, 2.3); g.lineTo(W - rr[1] - 2.4, 2.3); }
  if (!(mask & 8)) { g.moveTo(2.3, rr[0] + 2.4); g.lineTo(2.3, H - rr[3] - 2.4); }
  g.stroke();
  g.restore();
  edges(g, 0, 0, W, H, mask, rr);
}

function bolt(g, x, y, r = 2.2, col = '#c9d3de') {
  g.fillStyle = col; g.beginPath(); g.arc(x, y, r, 0, TAU); g.fill();
  g.strokeStyle = INK; g.lineWidth = 1; g.stroke();
  g.fillStyle = 'rgba(255,255,255,0.6)'; g.beginPath(); g.arc(x - r * 0.3, y - r * 0.3, r * 0.4, 0, TAU); g.fill();
}

/** Level 3 walls bristle with spikes on their open sides. */
function spikes(g, W, H, mask) {
  g.fillStyle = '#e3e7ec'; g.strokeStyle = INK; g.lineWidth = 1.4;
  const tri = (bx, by, tx, ty, nx, ny) => { g.beginPath(); g.moveTo(bx + nx, by + ny); g.lineTo(tx, ty); g.lineTo(bx - nx, by - ny); g.closePath(); g.fill(); g.stroke(); };
  for (const t of [0.25, 0.5, 0.75]) {
    if (!(mask & 1)) tri(W * t, 1, W * t, -5, 2.6, 0);
    if (!(mask & 8)) tri(1, H * t, -5, H * t, 0, 2.6);
    if (!(mask & 2)) tri(W - 1, H * t, W + 5, H * t, 0, 2.6);
  }
}

/** Level chevrons on the front face of non-wall buildings: one silver, then two gold. */
function chevrons(g, W, H, D, lv) {
  if (lv < 2) return;
  const col = lv === 3 ? '#ffd34d' : '#dfe6ee', y = H + D / 2 + 0.5;
  for (let i = 0; i < lv - 1; i++) {
    const x = W - 9 - i * 7;
    g.beginPath(); g.moveTo(x - 3, y + 1.8); g.lineTo(x, y - 1.8); g.lineTo(x + 3, y + 1.8);
    g.strokeStyle = INK; g.lineWidth = 3.6; g.stroke();
    g.strokeStyle = col; g.lineWidth = 1.8; g.stroke();
  }
}

function hazard(g, x, y, w, h) {
  g.save(); g.beginPath(); g.rect(x, y, w, h); g.clip();
  g.fillStyle = '#ffd34d'; g.fillRect(x, y, w, h);
  g.fillStyle = '#2b3340';
  for (let i = -h; i < w; i += 8) { g.beginPath(); g.moveTo(x + i, y + h); g.lineTo(x + i + 4, y + h); g.lineTo(x + i + 4 + h, y); g.lineTo(x + i + h, y); g.closePath(); g.fill(); }
  g.restore();
}

// ---- walls -------------------------------------------------------------------------------------
const WOOD = { top: '#b98049', side: '#8a5a2e', seam: '#74471f', light: '#d6a066' };
function woodWall(g, W, H, D, lv, mask) {
  const horiz = (mask & 10) !== 0 || (mask & 5) === 0; // planks run along the wall
  block(g, W, H, D, mask, WOOD, (g) => {
    g.strokeStyle = WOOD.seam; g.lineWidth = 1.5; g.beginPath();
    for (let i = 1; i < 4; i++) { if (horiz) { g.moveTo(0, i * 8); g.lineTo(W, i * 8); } else { g.moveTo(i * 8, 0); g.lineTo(i * 8, H); } }
    for (let j = 0; j < 4; j++) { const o = j % 2 ? 11 : 23; if (horiz) { g.moveTo(o, j * 8); g.lineTo(o, j * 8 + 8); } else { g.moveTo(j * 8, o); g.lineTo(j * 8 + 8, o); } }
    g.stroke();
    g.strokeStyle = WOOD.light; g.lineWidth = 1.1; g.beginPath(); // grain
    for (let j = 0; j < 4; j++) { const a = j % 2 ? 14 : 3, b = j % 2 ? 28 : 19; if (horiz) { g.moveTo(a, j * 8 + 2.8); g.lineTo(b, j * 8 + 2.8); } else { g.moveTo(j * 8 + 2.8, a); g.lineTo(j * 8 + 2.8, b); } }
    g.stroke();
    g.fillStyle = '#5a3a1e'; // nail heads
    for (let j = 0; j < 4; j++) { const o = j % 2 ? 11 : 23; for (const d of [-2.4, 2.4]) { g.beginPath(); if (horiz) g.arc(o + d, j * 8 + 4, 0.9, 0, TAU); else g.arc(j * 8 + 4, o + d, 0.9, 0, TAU); g.fill(); } }
    if (lv >= 2) { // iron straps across the planks
      for (const o of [5, 23]) {
        g.fillStyle = '#8f98a3'; if (horiz) g.fillRect(o, 0, 4, H); else g.fillRect(0, o, W, 4);
        g.fillStyle = '#5e6670'; if (horiz) { g.fillRect(o, 0, 0.9, H); g.fillRect(o + 3.1, 0, 0.9, H); } else { g.fillRect(0, o, W, 0.9); g.fillRect(0, o + 3.1, W, 0.9); }
        for (const t of [8, 24]) bolt(g, horiz ? o + 2 : t, horiz ? t : o + 2, 1.2);
      }
    }
  }, (g, y0, d) => {
    g.strokeStyle = WOOD.seam; g.lineWidth = 1.3; g.beginPath();
    for (let x = 8; x < W; x += 8) { g.moveTo(x, y0); g.lineTo(x, y0 + d); }
    g.stroke();
    if (lv >= 2) { g.fillStyle = '#7a828c'; g.fillRect(0, y0 + d * 0.45, W, 2.6); }
  });
  if (lv >= 3) spikes(g, W, H, mask);
}

const STONE = { top: '#80878f', side: '#737a82' };
const STONE_TINTS = ['#aab0b7', '#b6bcc3', '#a1a8b0', '#b0b6bd'];
function stoneWall(g, W, H, D, lv, mask) {
  block(g, W, H, D, mask, STONE, (g) => {
    for (let j = 0; j < 4; j++) { // bricks; the pattern repeats every 32 so neighbours line up
      for (let x = j % 2 ? -8 : 0; x < W; x += 16) {
        g.fillStyle = STONE_TINTS[(((x % 32) + 32) % 32 / 8 + j) % 4];
        g.fillRect(x + 0.7, j * 8 + 0.7, 14.6, 6.6);
        g.fillStyle = 'rgba(255,255,255,0.28)'; g.fillRect(x + 0.7, j * 8 + 0.7, 14.6, 1.3);
        g.fillStyle = 'rgba(0,0,0,0.12)'; g.fillRect(x + 0.7, j * 8 + 6, 14.6, 1.3);
      }
    }
    if (lv >= 2) { // steel corner brackets on open corners
      g.fillStyle = '#5d6672';
      const n = !(mask & 1), e = !(mask & 2), s = !(mask & 4), w = !(mask & 8);
      if (n && w) { g.fillRect(0, 0, 9, 3); g.fillRect(0, 0, 3, 9); }
      if (n && e) { g.fillRect(W - 9, 0, 9, 3); g.fillRect(W - 3, 0, 3, 9); }
      if (s && e) { g.fillRect(W - 9, H - 3, 9, 3); g.fillRect(W - 3, H - 9, 3, 9); }
      if (s && w) { g.fillRect(0, H - 3, 9, 3); g.fillRect(0, H - 9, 3, 9); }
      g.fillStyle = '#5d6672'; g.beginPath(); g.arc(W / 2, H / 2, 3.2, 0, TAU); g.fill();
      bolt(g, W / 2, H / 2, 1.6);
    }
  }, (g, y0, d) => {
    g.fillStyle = '#5c636b';
    g.fillRect(0, y0 + d * 0.52, W, 1.3);
    for (let x = 0; x < W; x += 16) { g.fillRect(x + 8, y0, 1.3, d * 0.52); g.fillRect(x, y0 + d * 0.52, 1.3, d); }
    g.fillStyle = 'rgba(255,255,255,0.12)'; g.fillRect(0, y0 + 3, W, 1.2);
  });
  if (lv >= 3) spikes(g, W, H, mask);
}

const METAL = { top: '#6f84a1', side: '#4d5f78' };
function metalWall(g, W, H, D, lv, mask) {
  block(g, W, H, D, mask, METAL, (g) => {
    const x0 = mask & 8 ? 0 : 4.5, y0 = mask & 1 ? 0 : 4.5, x1 = mask & 2 ? W : W - 4.5, y1 = mask & 4 ? H : H - 4.5;
    g.fillStyle = '#8aa0bd'; g.fillRect(x0, y0, x1 - x0, y1 - y0); // raised panel
    g.strokeStyle = '#566a86'; g.lineWidth = 1.2; g.strokeRect(x0, y0, x1 - x0, y1 - y0);
    g.strokeStyle = '#5c7090'; g.lineWidth = 3; g.lineCap = 'butt'; // brace
    g.beginPath(); g.moveTo(x0, y1); g.lineTo(x1, y0); if (lv >= 2) { g.moveTo(x0, y0); g.lineTo(x1, y1); } g.stroke();
    g.fillStyle = 'rgba(255,255,255,0.22)'; g.fillRect(x0, y0, x1 - x0, 1.6);
    for (const [x, y] of [[x0 + 3, y0 + 3], [x1 - 3, y0 + 3], [x0 + 3, y1 - 3], [x1 - 3, y1 - 3]]) bolt(g, x, y, 1.5);
  }, (g, y0, d) => {
    if (lv >= 3) { hazard(g, 0, y0 + 3, W, d - 5.4); return; }
    g.strokeStyle = '#3c4b61'; g.lineWidth = 1.2; g.beginPath();
    for (let x = 4; x < W; x += 6.4) { g.moveTo(x, y0); g.lineTo(x, y0 + d); }
    g.stroke();
  });
  if (lv >= 3) spikes(g, W, H, mask);
}

// ---- gates -------------------------------------------------------------------------------------
function gate(g, W, H, D, lv, mask, open, steel) {
  const horiz = W >= H, c = steel ? { top: '#6f84a1', side: '#4d5f78' } : WOOD;
  const seam = steel ? '#4a5b74' : WOOD.seam;
  if (open) { // two posts, doors swung open towards the viewer, an open passage between
    g.fillStyle = 'rgba(0,0,0,0.13)';
    if (horiz) g.fillRect(9, 2, W - 18, H - 4); else g.fillRect(2, 9, W - 4, H - 18);
    const post = (x, y, w, h, m) => { g.save(); g.translate(x, y); block(g, w, h, D, m, c, null, null, 3); g.restore(); };
    const leaf = (x0, y0, x1, y1) => {
      g.lineCap = 'round'; g.beginPath(); g.moveTo(x0, y0); g.lineTo(x1, y1);
      g.strokeStyle = INK; g.lineWidth = 6.5; g.stroke(); g.strokeStyle = steel ? '#8aa0bd' : '#c48a50'; g.lineWidth = 3.6; g.stroke();
    };
    if (horiz) {
      leaf(9, H * 0.5, 9 + 5, H * 0.5 + 15); leaf(W - 9, H * 0.5, W - 14, H * 0.5 + 15);
      post(0, 0, 9, H, mask & 8); post(W - 9, 0, 9, H, mask & 2);
    } else {
      leaf(W * 0.5, 9, W * 0.5 + 15, 14); leaf(W * 0.5, H - 9, W * 0.5 + 15, H - 14);
      post(0, 0, W, 9, mask & 1); post(0, H - 9, W, 9, (mask & 4) | 0);
    }
    return;
  }
  block(g, W, H, D, mask, c, (g) => {
    g.strokeStyle = seam; g.lineWidth = 1.4; g.beginPath(); // planks across the gate line
    if (horiz) for (let x = 8; x < W; x += 8) { g.moveTo(x, 0); g.lineTo(x, H); }
    else for (let y = 8; y < H; y += 8) { g.moveTo(0, y); g.lineTo(W, y); }
    g.stroke();
    g.fillStyle = steel ? '#4a5b74' : '#5e6670'; // hinge straps at both ends
    if (horiz) { g.fillRect(3, 5, 9, 4); g.fillRect(3, H - 9, 9, 4); g.fillRect(W - 12, 5, 9, 4); g.fillRect(W - 12, H - 9, 9, 4); }
    else { g.fillRect(5, 3, 4, 9); g.fillRect(W - 9, 3, 4, 9); g.fillRect(5, H - 12, 4, 9); g.fillRect(W - 9, H - 12, 4, 9); }
    g.strokeStyle = INK; g.lineWidth = 2.4; g.beginPath(); // the gap between the two doors
    if (horiz) { g.moveTo(W / 2, 1); g.lineTo(W / 2, H - 1); } else { g.moveTo(1, H / 2); g.lineTo(W - 1, H / 2); }
    g.stroke();
    const lx = W / 2, ly = H / 2; // brass lock
    g.fillStyle = '#ffd34d'; g.beginPath(); g.roundRect(lx - 4, ly - 4, 8, 8, 2); g.fill(); g.strokeStyle = INK; g.lineWidth = 1.4; g.stroke();
    g.fillStyle = INK; g.beginPath(); g.arc(lx, ly - 0.6, 1.2, 0, TAU); g.fill(); g.fillRect(lx - 0.5, ly, 1, 2.2);
    if (lv >= 2) for (const [x, y] of horiz ? [[W * 0.25, H / 2], [W * 0.75, H / 2]] : [[W / 2, H * 0.25], [W / 2, H * 0.75]]) bolt(g, x, y, 2);
  }, (g, y0, d) => {
    g.strokeStyle = seam; g.lineWidth = 1.2; g.beginPath();
    if (horiz) for (let x = 8; x < W; x += 8) { g.moveTo(x, y0); g.lineTo(x, y0 + d); }
    g.stroke();
    if (horiz) { g.strokeStyle = INK; g.lineWidth = 2; g.beginPath(); g.moveTo(W / 2, y0); g.lineTo(W / 2, y0 + d); g.stroke(); }
    if (lv >= 3) { g.fillStyle = '#ffd34d'; g.fillRect(0, y0 + d * 0.4, W, 2.2); }
  });
}

// ---- traps (flat on the ground) ---------------------------------------------------------------
function spikeTrap(g, W, H, lv) {
  g.fillStyle = 'rgba(0,0,0,0.18)'; g.beginPath(); g.roundRect(3, 4, W - 4, H - 4, 5); g.fill();
  g.fillStyle = '#7b6a55'; g.strokeStyle = INK; g.lineWidth = 2.4; g.beginPath(); g.roundRect(2, 2, W - 4, H - 4, 5); g.fill(); g.stroke();
  g.fillStyle = '#655644'; g.beginPath(); g.roundRect(5, 5, W - 10, H - 10, 3); g.fill();
  const tip = lv === 3 ? '#ffd34d' : lv === 2 ? '#e8eef5' : '#cdd3da';
  for (const [x, y] of [[10, 10], [22, 10], [10, 22], [22, 22], [16, 16]]) {
    g.fillStyle = 'rgba(0,0,0,0.3)'; g.beginPath(); g.ellipse(x + 1, y + 3.5, 4, 2, 0, 0, TAU); g.fill();
    g.fillStyle = tip; g.strokeStyle = INK; g.lineWidth = 1.4;
    g.beginPath(); g.moveTo(x, y - 6); g.lineTo(x + 4, y + 3.5); g.lineTo(x - 4, y + 3.5); g.closePath(); g.fill(); g.stroke();
    g.fillStyle = 'rgba(255,255,255,0.55)'; g.beginPath(); g.moveTo(x, y - 5); g.lineTo(x - 1.4, y + 2.5); g.lineTo(x - 2.8, y + 2.5); g.closePath(); g.fill();
  }
}

function electricTrap(g, W, H, lv) {
  g.fillStyle = 'rgba(0,0,0,0.18)'; g.beginPath(); g.roundRect(3, 4, W - 4, H - 4, 6); g.fill();
  g.fillStyle = '#39465c'; g.strokeStyle = INK; g.lineWidth = 2.4; g.beginPath(); g.roundRect(2, 2, W - 4, H - 4, 6); g.fill(); g.stroke();
  for (const [x, y] of [[6, 6], [W - 6, 6], [6, H - 6], [W - 6, H - 6]]) bolt(g, x, y, 1.4, '#8d99ab');
  g.strokeStyle = '#d08a4a'; g.lineWidth = 2; // copper coil
  for (const r of [10, 7]) { g.beginPath(); g.arc(W / 2, H / 2, r, 0, TAU); g.stroke(); }
  const glow = g.createRadialGradient(W / 2, H / 2, 0, W / 2, H / 2, 8);
  glow.addColorStop(0, '#fff8c4'); glow.addColorStop(0.5, lv === 3 ? '#7be8ff' : '#ffd34d'); glow.addColorStop(1, 'rgba(255,211,77,0)');
  g.fillStyle = glow; g.beginPath(); g.arc(W / 2, H / 2, 8, 0, TAU); g.fill();
  g.fillStyle = lv === 3 ? '#bff4ff' : '#ffe680'; g.strokeStyle = INK; g.lineWidth = 1.4; g.beginPath(); g.arc(W / 2, H / 2, 4, 0, TAU); g.fill(); g.stroke();
}

function landmine(g, W, H, lv) {
  const c = W / 2;
  g.fillStyle = 'rgba(0,0,0,0.12)'; g.beginPath(); g.ellipse(c + 1, c + 2.5, 12, 10, 0, 0, TAU); g.fill(); // dug-in dirt
  g.fillStyle = '#7b6a55'; g.beginPath(); g.ellipse(c, c + 1, 12, 10.5, 0, 0, TAU); g.fill();
  g.fillStyle = 'rgba(0,0,0,0.3)'; g.beginPath(); g.arc(c + 1, c + 2.5, 9, 0, TAU); g.fill();
  g.fillStyle = lv === 3 ? '#5a5f3a' : '#4f5a3a'; g.strokeStyle = INK; g.lineWidth = 2.2; g.beginPath(); g.arc(c, c, 9, 0, TAU); g.fill(); g.stroke();
  g.strokeStyle = 'rgba(255,255,255,0.18)'; g.lineWidth = 1.4; g.beginPath(); g.arc(c, c, 6.5, Math.PI * 1.1, Math.PI * 1.7); g.stroke();
  for (let i = 0; i < 6; i++) { const a = (i / 6) * TAU; bolt(g, c + Math.cos(a) * 6.6, c + Math.sin(a) * 6.6, 0.9, '#8d99ab'); }
  g.fillStyle = lv === 3 ? '#ffd34d' : lv === 2 ? '#dfe6ee' : '#9aa3ad'; g.strokeStyle = INK; g.lineWidth = 1.4;
  g.beginPath(); g.arc(c, c, 3.2, 0, TAU); g.fill(); g.stroke(); // trigger plate
}

function frostTower(g, W, H, D, lv) {
  block(g, W, H, D, 0, { top: '#c7dbe6', side: '#8aa9bb' }, (g) => {
    for (const [x, y] of [[7, 7], [W - 7, 7], [7, H - 7], [W - 7, H - 7]]) bolt(g, x, y, 2.2);
    g.fillStyle = '#a9c6d6'; g.strokeStyle = INK; g.lineWidth = 2.2; g.beginPath(); g.arc(W / 2, H / 2, 22, 0, TAU); g.fill(); g.stroke();
    g.strokeStyle = '#e8fbff'; g.lineWidth = 2; g.setLineDash([5, 4]); g.beginPath(); g.arc(W / 2, H / 2, 18, 0, TAU); g.stroke(); g.setLineDash([]);
    const glow = g.createRadialGradient(W / 2, H / 2, 0, W / 2, H / 2, 16);
    glow.addColorStop(0, '#ffffff'); glow.addColorStop(0.5, '#9fe6ff'); glow.addColorStop(1, 'rgba(159,230,255,0)');
    g.fillStyle = glow; g.beginPath(); g.arc(W / 2, H / 2, 16, 0, TAU); g.fill();
    const tall = 14 + lv * 3; // the ice crystal grows with each level
    g.fillStyle = '#bff0ff'; g.strokeStyle = INK; g.lineWidth = 2;
    for (const [dx, h, w] of [[-7, tall * 0.6, 4], [7, tall * 0.7, 4], [0, tall, 5.5]]) {
      g.beginPath(); g.moveTo(W / 2 + dx, H / 2 - h); g.lineTo(W / 2 + dx + w, H / 2 + 2); g.lineTo(W / 2 + dx, H / 2 + 6); g.lineTo(W / 2 + dx - w, H / 2 + 2); g.closePath(); g.fill(); g.stroke();
      g.fillStyle = 'rgba(255,255,255,0.7)'; g.beginPath(); g.moveTo(W / 2 + dx, H / 2 - h + 3); g.lineTo(W / 2 + dx - w + 1.5, H / 2 + 1); g.lineTo(W / 2 + dx - 0.5, H / 2 + 1); g.closePath(); g.fill();
      g.fillStyle = '#bff0ff';
    }
  }, (g, y0, d) => {
    g.fillStyle = '#6f8fa3'; for (let x = 8; x < W - 6; x += 10) g.fillRect(x, y0 + 4, 5, d - 7);
    g.fillStyle = '#e8fbff'; for (let x = 4; x < W; x += 7) g.fillRect(x, y0, 3, 2 + ((x * 7) % 4)); // icicles
  }, 6);
  chevrons(g, W, H, D, lv);
}

// ---- turrets -----------------------------------------------------------------------------------
const TURRET_ACCENT = { basic_turret: '#6a8f6a', machine_gun_turret: '#8a8f96', sniper_turret: '#566a8f', flame_turret: '#c4623d' };
function turretBase(g, type, W, H, D, lv) {
  const accent = TURRET_ACCENT[type];
  block(g, W, H, D, 0, { top: '#717d8c', side: '#4f5966' }, (g) => {
    g.strokeStyle = 'rgba(255,255,255,0.13)'; g.lineWidth = 1.4; g.beginPath(); // tread plate
    for (let y = 6; y < H; y += 8) for (let x = 6 + ((y / 8) % 2) * 4; x < W; x += 8) { g.moveTo(x - 1.6, y + 1.6); g.lineTo(x + 1.6, y - 1.6); }
    g.stroke();
    for (const [x, y] of [[7, 7], [W - 7, 7], [7, H - 7], [W - 7, H - 7]]) bolt(g, x, y, 2.2);
    g.fillStyle = 'rgba(0,0,0,0.2)'; g.beginPath(); g.arc(W / 2 + 1.5, H / 2 + 2.5, 22, 0, TAU); g.fill();
    g.fillStyle = '#58626f'; g.strokeStyle = INK; g.lineWidth = 2.4; g.beginPath(); g.arc(W / 2, H / 2, 22, 0, TAU); g.fill(); g.stroke();
    g.strokeStyle = accent; g.lineWidth = 3.4; g.beginPath(); g.arc(W / 2, H / 2, 18.6, 0, TAU); g.stroke();
    g.fillStyle = '#3c444f'; g.strokeStyle = INK; g.lineWidth = 1.6; g.beginPath(); g.arc(W / 2, H / 2, 15.5, 0, TAU); g.fill(); g.stroke();
  }, (g, y0, d) => {
    g.fillStyle = accent; g.fillRect(0, y0 + 3.5, W, 2.4);
    g.fillStyle = '#3c444f'; for (let x = 10; x < W; x += 14) g.fillRect(x, y0 + 6.5, 6, 2);
  }, 8);
  chevrons(g, W, H, D, lv);
}

/** Rotating turret head, centred on (0, 0) and facing +x. */
export function paintTurretHead(g, type, lv) {
  g.lineJoin = 'round'; g.lineCap = 'round';
  const accent = TURRET_ACCENT[type], dark = '#2b3340', ring = lv === 3 ? '#ffd34d' : lv === 2 ? '#dfe6ee' : null;
  const part = (x, y, w, h, r, fill) => { g.fillStyle = fill; g.beginPath(); g.roundRect(x, y, w, h, r); g.fill(); g.strokeStyle = INK; g.lineWidth = 1.8; g.stroke(); };
  g.fillStyle = 'rgba(0,0,0,0.25)'; g.beginPath(); g.arc(2, 3, 13, 0, TAU); g.fill(); // contact shadow on the base
  switch (type) {
    case 'machine_gun_turret':
      part(4, -8, 10, 16, 3, '#6d737b'); // barrel shroud
      for (const y of [-3.6, 3.6]) { part(12, y - 2, 18, 4, 1.5, dark); part(28, y - 2.6, 4, 5.2, 1.2, '#4a525e'); }
      part(-7, 9, 11, 7, 1.5, '#6b5a3a'); // ammo box + belt
      g.strokeStyle = '#d8b25a'; g.lineWidth = 1.6; g.beginPath(); g.moveTo(-1, 9); g.quadraticCurveTo(3, 5, 6, 4); g.stroke();
      part(-12, -12, 21, 24, 6, accent);
      break;
    case 'sniper_turret':
      part(6, -2.4, 32, 4.8, 1.6, dark);
      part(35, -3.8, 7, 7.6, 1.5, '#4a525e'); // muzzle brake
      part(-11, -11, 20, 22, 9, accent);
      part(-3, -12.5, 14, 5.4, 2, '#3e4756'); // scope
      g.fillStyle = '#7be8ff'; g.beginPath(); g.arc(11, -9.8, 1.8, 0, TAU); g.fill();
      break;
    case 'flame_turret':
      g.fillStyle = '#3a3f4a'; g.beginPath(); g.moveTo(7, -5); g.lineTo(24, -7.6); g.lineTo(24, 7.6); g.lineTo(7, 5); g.closePath(); g.fill(); g.strokeStyle = INK; g.lineWidth = 1.8; g.stroke();
      part(22, -8.6, 4, 17.2, 1.5, '#555c68');
      part(-21, -7, 12, 14, 6, '#d9603a'); // fuel tank
      g.fillStyle = '#ffd34d'; g.fillRect(-17, -7, 3, 14);
      part(-11, -11, 20, 22, 8, accent);
      g.fillStyle = '#7bd4ff'; g.beginPath(); g.arc(25.5, 0, 1.8, 0, TAU); g.fill(); // pilot light
      break;
    default: // basic
      part(6, -3.6, 22, 7.2, 2, dark);
      part(26, -4.6, 5, 9.2, 1.5, '#4a525e');
      part(-12, -11, 22, 22, 7, accent);
  }
  // hatch with a highlight, and the level band
  g.fillStyle = darker(accent, 0.3); g.strokeStyle = INK; g.lineWidth = 1.4; g.beginPath(); g.arc(-2, 0, 5, 0, TAU); g.fill(); g.stroke();
  g.fillStyle = 'rgba(255,255,255,0.35)'; g.beginPath(); g.ellipse(-3.4, -6.5, 4.5, 2, 0, 0, TAU); g.fill();
  if (ring) { g.strokeStyle = ring; g.lineWidth = 2.2; g.beginPath(); g.arc(-2, 0, 8, 0, TAU); g.stroke(); }
}

// ---- utility buildings ---------------------------------------------------------------------
function generator(g, W, H, D, lv) {
  block(g, W, H, D, 0, { top: '#d9ac3e', side: '#a07c26' }, (g) => {
    g.fillStyle = '#c29634'; g.fillRect(0, H - 10, W, 10);
    hazard(g, 0, H - 7, W, 5);
    g.fillStyle = '#2b3340'; g.strokeStyle = INK; g.lineWidth = 2.2; // fan housing (the fan spins: drawn live)
    g.beginPath(); g.arc(23, 24, 15, 0, TAU); g.fill(); g.stroke();
    g.strokeStyle = '#4a5466'; g.lineWidth = 1.2; g.beginPath(); g.arc(23, 24, 11.5, 0, TAU); g.stroke();
    g.fillStyle = '#5a6270'; g.strokeStyle = INK; g.lineWidth = 2; g.beginPath(); g.arc(50, 12, 6, 0, TAU); g.fill(); g.stroke(); // exhaust
    g.fillStyle = '#1f252e'; g.beginPath(); g.arc(50, 12, 3.2, 0, TAU); g.fill();
    g.fillStyle = '#2b3340'; g.beginPath(); g.roundRect(41, 23, 16, 21, 3); g.fill(); g.stroke(); // power panel
    g.fillStyle = '#ffe56b'; g.beginPath(); g.moveTo(51, 26); g.lineTo(45, 34.5); g.lineTo(49, 34.5); g.lineTo(46.5, 41.5); g.lineTo(53, 32); g.lineTo(49, 32); g.closePath(); g.fill();
  }, (g, y0, d) => {
    g.fillStyle = '#7d5f1c'; for (let x = 6; x < W - 6; x += 7) g.fillRect(x, y0 + 4, 4, d - 7);
  }, 6);
  chevrons(g, W, H, D, lv);
}

function storage(g, W, H, D, lv) {
  block(g, W, H, D, 0, { top: '#8a6a48', side: '#6a4e32' }, (g) => {
    g.strokeStyle = '#6e5236'; g.lineWidth = 1.2; g.beginPath(); // pallet slats
    for (let y = 6; y < H; y += 8) { g.moveTo(0, y); g.lineTo(W, y); }
    g.stroke();
    const crate = (x, y, s) => {
      g.fillStyle = 'rgba(0,0,0,0.22)'; g.fillRect(x + 2, y + 3, s, s);
      g.fillStyle = '#c48a4a'; g.strokeStyle = INK; g.lineWidth = 2; g.beginPath(); g.roundRect(x, y, s, s, 2.5); g.fill(); g.stroke();
      g.strokeStyle = '#8a5a2e'; g.lineWidth = 2.2; g.beginPath(); g.moveTo(x + 3, y + 3); g.lineTo(x + s - 3, y + s - 3); g.moveTo(x + s - 3, y + 3); g.lineTo(x + 3, y + s - 3); g.stroke();
      g.strokeStyle = '#8a5a2e'; g.lineWidth = 1.4; g.strokeRect(x + 2.5, y + 2.5, s - 5, s - 5);
      g.fillStyle = 'rgba(255,255,255,0.25)'; g.fillRect(x + 2, y + 1.5, s - 4, 1.6);
    };
    crate(4, 4, 25); crate(34, 6, 24); crate(5, 34, 23);
    g.fillStyle = '#4f7cc4'; g.strokeStyle = INK; g.lineWidth = 2; // a tarp-covered stack
    g.beginPath(); g.roundRect(33, 34, 26, 25, 5); g.fill(); g.stroke();
    g.strokeStyle = '#365a96'; g.lineWidth = 1.6; g.beginPath(); g.moveTo(36, 46); g.quadraticCurveTo(46, 42, 56, 47); g.stroke();
    g.strokeStyle = '#e8c48a'; g.lineWidth = 2.2; g.beginPath(); g.moveTo(46, 34); g.lineTo(46, 59); g.stroke();
  }, (g, y0, d) => {
    g.fillStyle = '#4e3824'; for (let x = 4; x < W; x += 20) g.fillRect(x, y0 + 4, 10, d - 6);
  }, 5);
  chevrons(g, W, H, D, lv);
}

function crafting(g, W, H, D, lv) {
  block(g, W, H, D, 0, { top: '#a77c52', side: '#7a5634' }, (g) => {
    g.strokeStyle = '#86603c'; g.lineWidth = 1.3; g.beginPath(); // table top planks
    for (let y = 12; y < H; y += 12) { g.moveTo(0, y); g.lineTo(W, y); }
    g.stroke();
    g.fillStyle = '#cfe6ff'; g.strokeStyle = INK; g.lineWidth = 1.4; // blueprint
    g.save(); g.translate(46, 18); g.rotate(0.18); g.beginPath(); g.rect(-9, -7, 18, 14); g.fill(); g.stroke();
    g.strokeStyle = '#4f7cc4'; g.lineWidth = 1; g.beginPath(); g.moveTo(-6, -3); g.lineTo(5, -3); g.moveTo(-6, 0.5); g.lineTo(3, 0.5); g.moveTo(-6, 4); g.lineTo(6, 4); g.stroke(); g.restore();
    // anvil
    g.fillStyle = '#4a5260'; g.strokeStyle = INK; g.lineWidth = 2;
    g.beginPath(); g.moveTo(8, 30); g.lineTo(34, 30); g.quadraticCurveTo(33, 36, 27, 37); g.lineTo(27, 41); g.lineTo(31, 46); g.lineTo(12, 46); g.lineTo(16, 41); g.lineTo(16, 37); g.quadraticCurveTo(9, 36, 8, 30); g.closePath(); g.fill(); g.stroke();
    g.fillStyle = 'rgba(255,255,255,0.3)'; g.fillRect(12, 31, 18, 1.6);
    // hammer
    g.save(); g.translate(46, 44); g.rotate(-0.6);
    g.fillStyle = '#b07a3e'; g.strokeStyle = INK; g.lineWidth = 1.5; g.beginPath(); g.roundRect(-11, -1.6, 18, 3.2, 1.4); g.fill(); g.stroke();
    g.fillStyle = '#8a929c'; g.beginPath(); g.roundRect(5, -5, 6, 10, 1.5); g.fill(); g.stroke(); g.restore();
  }, (g, y0, d) => {
    g.fillStyle = '#5e4128'; g.strokeStyle = INK; g.lineWidth = 1.2;
    for (const x of [8, 36]) { g.beginPath(); g.roundRect(x, y0 + 4, 20, d - 7, 1.5); g.fill(); g.stroke(); g.fillStyle = '#d8b25a'; g.fillRect(x + 8, y0 + 5.5, 4, 1.6); g.fillStyle = '#5e4128'; }
  }, 5);
  chevrons(g, W, H, D, lv);
}

function repair(g, W, H, D, lv) {
  block(g, W, H, D, 0, { top: '#5fb27a', side: '#3f8a58' }, (g) => {
    g.fillStyle = '#4f9e69'; g.beginPath(); g.arc(W / 2, H / 2, 22, 0, TAU); g.fill();
    g.strokeStyle = '#8fe0a8'; g.lineWidth = 1.6; g.setLineDash([4, 3]); g.beginPath(); g.arc(W / 2, H / 2, 25, 0, TAU); g.stroke(); g.setLineDash([]);
    g.fillStyle = '#ffffff'; g.strokeStyle = INK; g.lineWidth = 2; // cross
    g.beginPath(); g.roundRect(W / 2 - 5.5, H / 2 - 15, 11, 30, 3); g.fill(); g.stroke();
    g.beginPath(); g.roundRect(W / 2 - 15, H / 2 - 5.5, 30, 11, 3); g.fill(); g.stroke();
    g.fillStyle = '#ffffff'; g.fillRect(W / 2 - 4.4, H / 2 - 4.4, 8.8, 8.8);
    for (const [x, y] of [[7, 7], [W - 7, 7], [7, H - 7], [W - 7, H - 7]]) { g.fillStyle = '#ffd34d'; g.beginPath(); g.arc(x, y, 2.6, 0, TAU); g.fill(); g.strokeStyle = INK; g.lineWidth = 1.2; g.stroke(); }
  }, (g, y0, d) => {
    g.fillStyle = '#2f6e45'; for (let x = 8; x < W - 6; x += 8) g.fillRect(x, y0 + 4, 4, d - 7);
  }, 6);
  chevrons(g, W, H, D, lv);
}

function core(g, W, H, D) {
  const oct = (inset, y0 = 0, h = H) => {
    const c = 14 - inset * 0.4;
    g.beginPath();
    g.moveTo(inset + c, y0 + inset); g.lineTo(W - inset - c, y0 + inset); g.lineTo(W - inset, y0 + inset + c); g.lineTo(W - inset, y0 + h - inset - c);
    g.lineTo(W - inset - c, y0 + h - inset); g.lineTo(inset + c, y0 + h - inset); g.lineTo(inset, y0 + h - inset - c); g.lineTo(inset, y0 + inset + c); g.closePath();
  };
  g.fillStyle = 'rgba(0,0,0,0.22)'; g.save(); g.translate(3, 5); oct(0, 0, H + D); g.fill(); g.restore();
  g.fillStyle = '#a39a82'; oct(0, D, H); g.fill(); g.strokeStyle = INK; g.lineWidth = 2.8; g.stroke(); // front face
  g.fillStyle = 'rgba(0,0,0,0.15)'; g.fillRect(14, H + D - 3, W - 28, 2);
  g.fillStyle = '#d2cab3'; oct(0); g.fill(); g.stroke(); // top
  g.strokeStyle = 'rgba(255,255,255,0.35)'; g.lineWidth = 2; oct(3); g.stroke();
  g.fillStyle = '#7b8794'; g.strokeStyle = INK; g.lineWidth = 2.4; g.beginPath(); g.arc(W / 2, H / 2, 22, 0, TAU); g.fill(); g.stroke();
  for (let i = 0; i < 8; i++) { const a = (i / 8) * TAU + 0.39; bolt(g, W / 2 + Math.cos(a) * 18.5, H / 2 + Math.sin(a) * 18.5, 1.6); }
  g.fillStyle = '#1f2630'; g.beginPath(); g.arc(W / 2, H / 2, 14, 0, TAU); g.fill(); g.stroke(); // crystal socket
}

/** The core's crystal (drawn live so it can glow and bob). Centred on (0, 0). */
export function paintCrystal(g) {
  g.lineJoin = 'round';
  g.fillStyle = '#3ea6ff'; g.strokeStyle = INK; g.lineWidth = 2;
  g.beginPath(); g.moveTo(0, -14); g.lineTo(9, -5); g.lineTo(6, 11); g.lineTo(-6, 11); g.lineTo(-9, -5); g.closePath(); g.fill(); g.stroke();
  g.fillStyle = '#a8dcff'; g.beginPath(); g.moveTo(0, -14); g.lineTo(-9, -5); g.lineTo(-2, -2); g.closePath(); g.fill();
  g.fillStyle = '#1f6fb8'; g.beginPath(); g.moveTo(0, -14); g.lineTo(9, -5); g.lineTo(6, 11); g.lineTo(2, -1); g.closePath(); g.fill();
  g.strokeStyle = INK; g.lineWidth = 2;
  g.beginPath(); g.moveTo(0, -14); g.lineTo(9, -5); g.lineTo(6, 11); g.lineTo(-6, 11); g.lineTo(-9, -5); g.closePath(); g.stroke();
  g.fillStyle = 'rgba(255,255,255,0.85)'; g.beginPath(); g.ellipse(-3.5, -6, 1.6, 3.2, 0.5, 0, TAU); g.fill();
}

/** Paint a building onto its footprint (0, 0)–(W, H) in world units. */
export function paintBuilding(g, type, level, W, H, open, mask = 0) {
  g.lineJoin = 'round'; g.lineCap = 'round';
  const D = faceDepth(type);
  switch (type) {
    case 'wood_wall': return woodWall(g, W, H, D, level, mask);
    case 'stone_wall': return stoneWall(g, W, H, D, level, mask);
    case 'metal_wall': return metalWall(g, W, H, D, level, mask);
    case 'wood_gate': return gate(g, W, H, D, level, mask, open, false);
    case 'reinforced_gate': return gate(g, W, H, D, level, mask, open, true);
    case 'spike_trap': return spikeTrap(g, W, H, level);
    case 'electric_trap': return electricTrap(g, W, H, level);
    case 'landmine': return landmine(g, W, H, level);
    case 'frost_tower': return frostTower(g, W, H, D, level);
    case 'basic_turret': case 'machine_gun_turret': case 'sniper_turret': case 'flame_turret': return turretBase(g, type, W, H, D, level);
    case 'generator': return generator(g, W, H, D, level);
    case 'storage': return storage(g, W, H, D, level);
    case 'crafting_station': return crafting(g, W, H, D, level);
    case 'repair_station': return repair(g, W, H, D, level);
    case 'core': return core(g, W, H, D);
    default: return block(g, W, H, D, 0, { top: '#999999', side: '#777777' });
  }
}
