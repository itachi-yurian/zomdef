import { INK, darker, lighter } from './characters.js';

/**
 * World object art (trees, rocks, ore, bushes, chests, nests, houses, ruins), painted once into
 * sprites by the AssetManager. Trees come in two parts, trunk and canopy, so the canopy can sway
 * and fade out when the player walks behind it.
 */
const TAU = Math.PI * 2;

function seeded(seed) {
  let s = seed >>> 0;
  return () => { s = (s + 0x6d2b79f5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

/** Union of circles with a single clean outline around the whole shape (no inner lines). */
function puff(g, circles, fill, lw = 2.4) {
  g.fillStyle = INK;
  g.beginPath(); for (const [x, y, r] of circles) { g.moveTo(x + r + lw, y); g.arc(x, y, r + lw, 0, TAU); } g.fill();
  g.fillStyle = fill;
  g.beginPath(); for (const [x, y, r] of circles) { g.moveTo(x + r, y); g.arc(x, y, r, 0, TAU); } g.fill();
}

function softShadow(g, cx, cy, rx, ry, a = 0.24) {
  g.fillStyle = `rgba(0,0,0,${a})`;
  g.beginPath(); g.ellipse(cx, cy, rx, ry, 0, 0, TAU); g.fill();
}

// ---- trees ---------------------------------------------------------------------------------------
export const TREE_LOOKS = {
  // canopy colours: base, shade, light, highlight
  leafy: [['#46ad4f', '#2f8a3d', '#62c766', '#8fe08a'], ['#5bb84a', '#3d953a', '#7dd062', '#a8e985'], ['#3a9e62', '#287a4a', '#55bb7c', '#86d9a2']],
  autumn: [['#e08a3a', '#b8622a', '#f0a650', '#ffd07a'], ['#d9553a', '#a83a2a', '#ec7250', '#ffa07a']],
  pine: [['#2f8a52', '#1f6a3e', '#45a868', '#6fcb8c'], ['#3a8f4a', '#286c36', '#52aa60', '#7dc98a']],
};

/** Trunk, roots and the ground shadow. Anchored on the tree's position (the base of the trunk). */
export function paintTrunk(g, cx, cy) {
  softShadow(g, cx + 6, cy + 2, 30, 11, 0.22);
  g.fillStyle = '#7a4b2a'; g.strokeStyle = INK; g.lineWidth = 2.2;
  g.beginPath(); // trunk flaring into roots
  g.moveTo(cx - 6, cy - 24); g.lineTo(cx + 6, cy - 24); g.lineTo(cx + 7, cy - 4);
  g.quadraticCurveTo(cx + 9, cy + 1, cx + 13, cy + 3); g.lineTo(cx + 3, cy + 3); g.lineTo(cx, cy + 1); g.lineTo(cx - 3, cy + 3); g.lineTo(cx - 13, cy + 3);
  g.quadraticCurveTo(cx - 9, cy + 1, cx - 7, cy - 4); g.closePath(); g.fill(); g.stroke();
  g.fillStyle = '#5e381d'; g.fillRect(cx + 1.5, cy - 22, 3.5, 22); // shaded side
  g.strokeStyle = '#5e381d'; g.lineWidth = 1.1; g.beginPath(); g.moveTo(cx - 3, cy - 18); g.lineTo(cx - 3, cy - 10); g.stroke(); // bark
}

/** A canopy, centred on (cx, cy). */
export function paintCanopy(g, cx, cy, kind, look) {
  const [base, shade, light, hi] = TREE_LOOKS[kind][look % TREE_LOOKS[kind].length];
  if (kind === 'pine') { // stacked star layers, seen from above
    const layer = (r, n, rot, fill) => {
      g.beginPath();
      for (let i = 0; i <= n * 2; i++) { const a = rot + (i / (n * 2)) * TAU, d = i % 2 ? r * 0.72 : r; g.lineTo(cx + Math.cos(a) * d, cy + Math.sin(a) * d); }
      g.closePath(); g.fillStyle = fill; g.fill(); g.lineWidth = 2.2; g.strokeStyle = INK; g.stroke();
    };
    layer(27, 9, 0.1, shade);
    layer(21, 8, 0.4, base);
    layer(14, 7, 0.2, light);
    g.fillStyle = hi; g.beginPath(); g.arc(cx - 2, cy - 2, 4.5, 0, TAU); g.fill();
    return;
  }
  const rnd = seeded(look * 131 + (kind === 'autumn' ? 7 : 1));
  const blobs = [[0, 0, 20], [-14, 5, 14], [14, 5, 14], [-9, -10, 13], [10, -10, 13], [0, 12, 13]];
  puff(g, blobs.map(([x, y, r]) => [cx + x, cy + y, r]), shade);
  g.save();
  g.beginPath(); for (const [x, y, r] of blobs) { g.moveTo(cx + x + r, cy + y); g.arc(cx + x, cy + y, r, 0, TAU); } g.clip();
  g.fillStyle = base; // lit volume, offset up-left so the shade shows along the bottom-right
  g.beginPath(); for (const [x, y, r] of blobs) { g.moveTo(cx + x - 2 + r * 0.9, cy + y - 3); g.arc(cx + x - 2, cy + y - 3, r * 0.9, 0, TAU); } g.fill();
  g.fillStyle = light;
  g.beginPath(); for (const [x, y, r] of [[-6, -8, 10], [7, -9, 8], [-12, 0, 7], [2, -2, 8]]) { g.moveTo(cx + x + r, cy + y); g.arc(cx + x, cy + y, r, 0, TAU); } g.fill();
  g.fillStyle = hi;
  g.beginPath(); for (const [x, y, r] of [[-8, -11, 4.5], [5, -12, 3.2], [-14, -2, 2.6]]) { g.moveTo(cx + x + r, cy + y); g.arc(cx + x, cy + y, r, 0, TAU); } g.fill();
  g.strokeStyle = shade; g.lineWidth = 1.3; // a few leaf curls for texture
  for (let i = 0; i < 6; i++) {
    const a = rnd() * TAU, d = 6 + rnd() * 14, x = cx + Math.cos(a) * d, y = cy + Math.sin(a) * d;
    g.beginPath(); g.arc(x, y, 2.4, 0.2, Math.PI - 0.2); g.stroke();
  }
  if (kind === 'leafy' && look === 1) { // apples
    for (const [x, y] of [[-10, 6], [8, 3], [2, 14]]) { g.fillStyle = '#ff5a5f'; g.beginPath(); g.arc(cx + x, cy + y, 2.6, 0, TAU); g.fill(); g.strokeStyle = INK; g.lineWidth = 1; g.stroke(); }
  }
  g.restore();
}

// ---- rocks and ore -----------------------------------------------------------------------------
const ROCK_SHAPES = [
  [[-19, 9], [-16, -6], [-5, -15], [10, -14], [19, -3], [17, 10], [4, 15], [-12, 15]],
  [[-18, 6], [-12, -10], [2, -16], [15, -9], [20, 4], [11, 14], [-6, 15], [-16, 13]],
  [[-20, 4], [-14, -9], [-2, -13], [8, -16], [18, -6], [19, 8], [8, 15], [-10, 14]],
];

/** A faceted boulder centred on (cx, cy). `ore` adds glowing veins of iron. */
export function paintRock(g, cx, cy, look, ore) {
  const pts = ROCK_SHAPES[look % 3];
  const gold = ore === 'gold';
  const base = gold ? '#6e5f4c' : ore ? '#5d6b86' : ['#a3abb5', '#98a1ac', '#aeb4ba'][look % 3];
  softShadow(g, cx + 4, cy + 12, 22, 7, 0.24);
  const path = () => { g.beginPath(); pts.forEach(([x, y], i) => (i ? g.lineTo(cx + x, cy + y) : g.moveTo(cx + x, cy + y))); g.closePath(); };
  path(); g.fillStyle = darker(base, 0.28); g.fill(); // shaded body
  g.save(); path(); g.clip();
  g.fillStyle = base; g.beginPath(); g.ellipse(cx - 3, cy - 4, 20, 15, -0.2, 0, TAU); g.fill();
  g.fillStyle = lighter(base, 0.32); // top facet catching the light
  g.beginPath(); g.moveTo(cx - 12, cy - 7); g.lineTo(cx - 3, cy - 13); g.lineTo(cx + 9, cy - 11); g.lineTo(cx + 2, cy - 2); g.lineTo(cx - 9, cy - 1); g.closePath(); g.fill();
  if (!ore && look !== 1) { g.fillStyle = '#6fae4f'; g.beginPath(); g.ellipse(cx - 13, cy - 3, 5, 3.4, 0.6, 0, TAU); g.ellipse(cx - 10, cy - 6, 3, 2, 0.6, 0, TAU); g.fill(); } // moss
  g.restore();
  path(); g.lineWidth = 2.4; g.strokeStyle = INK; g.stroke();
  g.strokeStyle = darker(base, 0.45); g.lineWidth = 1.3; // crack
  g.beginPath(); g.moveTo(cx + 6, cy - 6); g.lineTo(cx + 9, cy + 1); g.lineTo(cx + 6, cy + 7); g.stroke();
  if (ore) {
    const [glow, nug, hi] = gold ? ['rgba(255,215,80,0.45)', '#ffd34d', '#fff6c4'] : ['rgba(255,140,60,0.35)', '#ff9d4d', '#ffe0b8'];
    for (const [x, y, r] of [[-7, -3, 4], [7, -6, 3], [4, 6, 4.5], [-9, 8, 2.6], [12, 4, 2.2]]) {
      g.fillStyle = glow; g.beginPath(); g.arc(cx + x, cy + y, r * 1.6, 0, TAU); g.fill();
      g.fillStyle = nug; g.strokeStyle = INK; g.lineWidth = 1.3; g.beginPath(); g.arc(cx + x, cy + y, r, 0, TAU); g.fill(); g.stroke();
      g.fillStyle = hi; g.beginPath(); g.arc(cx + x - r * 0.3, cy + y - r * 0.3, r * 0.35, 0, TAU); g.fill();
    }
  } else {
    g.fillStyle = darker(base, 0.15); g.strokeStyle = INK; g.lineWidth = 1.4; // a pebble at the foot
    g.beginPath(); g.ellipse(cx + 20, cy + 12, 3.4, 2.6, 0, 0, TAU); g.fill(); g.stroke();
  }
}

// ---- bushes, chests, nests -------------------------------------------------------------------
export function paintBush(g, cx, cy, look) {
  const col = ['#4aa84a', '#58b84a', '#3d9a52'][look % 3];
  softShadow(g, cx + 3, cy + 8, 17, 6, 0.2);
  const blobs = [[-8, 2, 9], [8, 2, 9], [0, -4, 11], [-3, 6, 8], [5, 6, 7]];
  puff(g, blobs.map(([x, y, r]) => [cx + x, cy + y, r]), darker(col, 0.25), 2.2);
  g.fillStyle = col; g.beginPath(); for (const [x, y, r] of blobs) { g.moveTo(cx + x - 1.5 + r * 0.85, cy + y - 2); g.arc(cx + x - 1.5, cy + y - 2, r * 0.85, 0, TAU); } g.fill();
  g.fillStyle = lighter(col, 0.35); g.beginPath(); g.arc(cx - 4, cy - 8, 3.6, 0, TAU); g.arc(cx - 11, cy - 1, 2.2, 0, TAU); g.arc(cx + 5, cy - 5, 2.4, 0, TAU); g.fill();
  if (look === 1) for (const [x, y] of [[4, -2], [-6, 4], [9, 5], [-2, -7]]) { g.fillStyle = '#ff4f6a'; g.beginPath(); g.arc(cx + x, cy + y, 2.1, 0, TAU); g.fill(); g.fillStyle = '#ffc2cc'; g.beginPath(); g.arc(cx + x - 0.6, cy + y - 0.6, 0.7, 0, TAU); g.fill(); }
  if (look === 2) for (const [x, y] of [[3, -3], [-7, 3], [8, 4]]) { g.fillStyle = '#ffffff'; for (let k = 0; k < 5; k++) { const a = (k / 5) * TAU; g.beginPath(); g.arc(cx + x + Math.cos(a) * 1.8, cy + y + Math.sin(a) * 1.8, 1.3, 0, TAU); g.fill(); } g.fillStyle = '#ffd34d'; g.beginPath(); g.arc(cx + x, cy + y, 1.2, 0, TAU); g.fill(); }
}

export function paintChest(g, cx, cy) {
  softShadow(g, cx + 2, cy + 9, 14, 4.5, 0.26);
  g.strokeStyle = INK; g.lineWidth = 2;
  g.fillStyle = '#9a6430'; g.beginPath(); g.roundRect(cx - 11, cy - 3, 22, 12, 2.5); g.fill(); g.stroke(); // front
  g.fillStyle = '#c98a3c'; g.beginPath(); g.roundRect(cx - 11, cy - 10, 22, 9, [4, 4, 1, 1]); g.fill(); g.stroke(); // lid
  g.fillStyle = 'rgba(255,255,255,0.28)'; g.fillRect(cx - 9, cy - 8.5, 18, 1.6);
  g.fillStyle = '#e0b84a'; // gold bands and corners
  g.fillRect(cx - 7.5, cy - 10, 2.6, 19); g.fillRect(cx + 4.9, cy - 10, 2.6, 19);
  g.strokeStyle = INK; g.lineWidth = 0.9; g.strokeRect(cx - 7.5, cy - 10, 2.6, 19); g.strokeRect(cx + 4.9, cy - 10, 2.6, 19);
  g.fillStyle = '#ffd34d'; g.strokeStyle = INK; g.lineWidth = 1.4; g.beginPath(); g.roundRect(cx - 2.6, cy - 3.5, 5.2, 6, 1.4); g.fill(); g.stroke(); // lock
  g.fillStyle = INK; g.fillRect(cx - 0.6, cy - 1.6, 1.2, 2.2);
}

export function paintNest(g, cx, cy) {
  softShadow(g, cx + 4, cy + 14, 42, 13, 0.3);
  const rim = [];
  for (let i = 0; i < 12; i++) { const a = (i / 12) * TAU; rim.push([cx + Math.cos(a) * 30, cy + Math.sin(a) * 26, 9 + (i % 3) * 2]); }
  puff(g, rim, '#4b3a63', 2.4); // lumpy rim of corrupted earth
  g.fillStyle = '#5c4878'; g.beginPath(); for (const [x, y, r] of rim) { g.moveTo(x - 1.5 + r * 0.8, y - 2); g.arc(x - 1.5, y - 2, r * 0.8, 0, TAU); } g.fill();
  g.fillStyle = '#34274a'; g.strokeStyle = INK; g.lineWidth = 2; g.beginPath(); g.ellipse(cx, cy, 25, 21, 0, 0, TAU); g.fill(); g.stroke();
  const pool = g.createRadialGradient(cx, cy, 2, cx, cy, 20);
  pool.addColorStop(0, '#d4ff8a'); pool.addColorStop(0.45, '#7bd44a'); pool.addColorStop(1, '#2b5a2a');
  g.fillStyle = pool; g.beginPath(); g.ellipse(cx, cy + 1, 18, 15, 0, 0, TAU); g.fill();
  g.strokeStyle = 'rgba(20,40,20,0.6)'; g.lineWidth = 1.2; g.beginPath(); g.ellipse(cx, cy + 1, 18, 15, 0, 0, TAU); g.stroke();
  g.strokeStyle = '#efe8d2'; g.lineWidth = 3.4; g.lineCap = 'round'; // bones
  for (const [x0, y0, x1, y1] of [[-34, 10, -24, 18], [28, -14, 38, -8], [20, 22, 30, 24]]) {
    g.beginPath(); g.moveTo(cx + x0, cy + y0); g.lineTo(cx + x1, cy + y1); g.stroke();
    g.fillStyle = '#efe8d2'; for (const [x, y] of [[x0, y0], [x1, y1]]) { g.beginPath(); g.arc(cx + x, cy + y, 2.4, 0, TAU); g.fill(); }
  }
  g.fillStyle = '#efe8d2'; g.strokeStyle = INK; g.lineWidth = 1.4; // a skull on the rim
  g.beginPath(); g.arc(cx - 22, cy - 18, 5, 0, TAU); g.fill(); g.stroke();
  g.fillStyle = INK; g.beginPath(); g.arc(cx - 24, cy - 18.5, 1.3, 0, TAU); g.arc(cx - 20, cy - 18.5, 1.3, 0, TAU); g.fill();
}

// ---- houses and ruins ----------------------------------------------------------------------------
const ROOFS = [['#c8553d', '#93392a', '#e0705a'], ['#4f7cc4', '#365a96', '#6f9be0'], ['#a8854f', '#7d6236', '#c8a46d']];

/** An abandoned house in 3/4 view: pitched roof over most of the footprint, front wall at the bottom. */
export function paintHouse(g, x, y, w, h, look) {
  const [roof, roofD, roofL] = ROOFS[look % 3];
  const wallH = 18, rh = h - wallH;
  g.fillStyle = 'rgba(0,0,0,0.22)'; g.beginPath(); g.roundRect(x + 5, y + 8, w, h, 6); g.fill();
  // front wall with a door and boarded windows
  g.fillStyle = '#e9dcc0'; g.strokeStyle = INK; g.lineWidth = 2.6;
  g.beginPath(); g.roundRect(x + 3, y + rh - 4, w - 6, wallH + 4, [0, 0, 4, 4]); g.fill(); g.stroke();
  g.fillStyle = 'rgba(0,0,0,0.1)'; g.fillRect(x + 3, y + h - 4, w - 6, 3);
  g.fillStyle = '#6a4428'; g.beginPath(); g.roundRect(x + w / 2 - 7, y + rh + 1, 14, wallH - 1, [3, 3, 0, 0]); g.fill(); g.stroke();
  g.fillStyle = '#ffd34d'; g.beginPath(); g.arc(x + w / 2 + 4, y + rh + 10, 1.3, 0, TAU); g.fill();
  for (const wx of [x + 12, x + w - 28]) {
    g.fillStyle = '#2b3340'; g.beginPath(); g.rect(wx, y + rh + 3, 16, 10); g.fill(); g.strokeStyle = INK; g.lineWidth = 2; g.stroke();
    g.strokeStyle = '#a8784a'; g.lineWidth = 2.6; g.beginPath(); g.moveTo(wx - 1, y + rh + 5); g.lineTo(wx + 17, y + rh + 11); g.stroke(); // boarded up
  }
  // roof: two slopes meeting at a ridge, with an overhang
  const ry = y - 2, half = rh / 2 + 1;
  g.fillStyle = roofL; g.strokeStyle = INK; g.lineWidth = 2.8;
  g.beginPath(); g.roundRect(x - 2, ry, w + 4, half + 1, [6, 6, 0, 0]); g.fill(); // sunny slope
  g.fillStyle = roof; g.beginPath(); g.rect(x - 2, ry + half, w + 4, rh - half + 2); g.fill(); // shady slope
  g.strokeStyle = roofD; g.lineWidth = 1.6; g.beginPath(); // shingle rows
  for (let i = 1; i < 4; i++) { const yy = ry + (half * i) / 4; g.moveTo(x + 1, yy); g.lineTo(x + w - 1, yy); }
  for (let i = 1; i < 4; i++) { const yy = ry + half + ((rh - half) * i) / 4; g.moveTo(x + 1, yy); g.lineTo(x + w - 1, yy); }
  g.stroke();
  g.strokeStyle = INK; g.lineWidth = 2.8; g.beginPath(); g.roundRect(x - 2, ry, w + 4, rh + 2, [6, 6, 2, 2]); g.stroke();
  g.fillStyle = roofD; g.fillRect(x - 2, ry + half - 1.5, w + 4, 4); // ridge
  g.strokeStyle = INK; g.lineWidth = 1.6; g.strokeRect(x - 2, ry + half - 1.5, w + 4, 4);
  // a hole in the roof (abandoned) showing rafters
  g.fillStyle = '#1f1712'; g.beginPath(); g.moveTo(x + w * 0.58, ry + half + 5); g.lineTo(x + w * 0.82, ry + half + 8); g.lineTo(x + w * 0.76, ry + rh - 6); g.lineTo(x + w * 0.56, ry + rh - 10); g.closePath(); g.fill();
  g.strokeStyle = '#6a4428'; g.lineWidth = 2; g.beginPath(); g.moveTo(x + w * 0.6, ry + half + 10); g.lineTo(x + w * 0.79, ry + half + 13); g.moveTo(x + w * 0.58, ry + rh - 14); g.lineTo(x + w * 0.77, ry + rh - 11); g.stroke();
  // chimney
  g.fillStyle = '#8a7a68'; g.strokeStyle = INK; g.lineWidth = 2; g.beginPath(); g.rect(x + 13, ry + 8, 14, 16); g.fill(); g.stroke();
  g.fillStyle = '#5e5246'; g.fillRect(x + 13, ry + 19, 14, 5); g.strokeRect(x + 13, ry + 8, 14, 16);
  g.fillStyle = '#2b2520'; g.fillRect(x + 16, ry + 11, 8, 5);
}

/** Broken concrete walls around a rubble-strewn floor. */
export function paintRuin(g, x, y, w, h, look) {
  const rnd = seeded(look * 31 + w);
  g.fillStyle = 'rgba(0,0,0,0.2)'; g.beginPath(); g.roundRect(x + 4, y + 7, w, h, 3); g.fill();
  g.fillStyle = '#8f8d86'; g.strokeStyle = INK; g.lineWidth = 2.6; g.beginPath(); g.roundRect(x, y, w, h, 3); g.fill(); g.stroke(); // floor slab
  g.strokeStyle = '#7a7871'; g.lineWidth = 1.2; g.beginPath(); // floor tiles
  for (let xx = x + 16; xx < x + w; xx += 16) { g.moveTo(xx, y + 2); g.lineTo(xx, y + h - 2); }
  for (let yy = y + 16; yy < y + h; yy += 16) { g.moveTo(x + 2, yy); g.lineTo(x + w - 2, yy); }
  g.stroke();
  const wall = (wx, wy, ww, wh, face = 7) => { // a broken wall chunk with a front face
    g.fillStyle = '#8a887f'; g.strokeStyle = INK; g.lineWidth = 2.2;
    g.beginPath(); g.rect(wx, wy + wh - 2, ww, face + 2); g.fill(); g.stroke();
    g.fillStyle = '#bdbab0'; g.beginPath(); g.rect(wx, wy, ww, wh); g.fill(); g.stroke();
    g.fillStyle = 'rgba(255,255,255,0.3)'; g.fillRect(wx + 1.5, wy + 1.5, ww - 3, 1.5);
  };
  wall(x, y, w * 0.62, 9); wall(x + w * 0.74, y, w * 0.26, 9); // north wall with a gap
  wall(x, y + 9, 9, h * 0.55); wall(x + w - 9, y + 9, 9, h * 0.32); // side walls, crumbled
  for (let i = 0; i < 6; i++) { // rubble
    const rx = x + 16 + rnd() * (w - 40), ry = y + 18 + rnd() * (h - 30), rs = 3 + rnd() * 4;
    g.fillStyle = i % 2 ? '#a5a39a' : '#7c7a72'; g.strokeStyle = INK; g.lineWidth = 1.3;
    g.beginPath(); g.moveTo(rx - rs, ry + rs * 0.6); g.lineTo(rx - rs * 0.3, ry - rs); g.lineTo(rx + rs, ry - rs * 0.2); g.lineTo(rx + rs * 0.6, ry + rs * 0.8); g.closePath(); g.fill(); g.stroke();
  }
  g.strokeStyle = '#4c4b46'; g.lineWidth = 1.8; g.beginPath(); g.moveTo(x + w * 0.38, y + 10); g.lineTo(x + w * 0.44, y + h * 0.5); g.lineTo(x + w * 0.36, y + h - 3); g.stroke(); // crack
  const bx = x + w - 18, by = y + h - 15; // rusty barrel
  g.fillStyle = 'rgba(0,0,0,0.25)'; g.beginPath(); g.ellipse(bx + 2, by + 4, 9, 5, 0, 0, TAU); g.fill();
  g.fillStyle = '#b4532f'; g.strokeStyle = INK; g.lineWidth = 2; g.beginPath(); g.arc(bx, by, 8, 0, TAU); g.fill(); g.stroke();
  g.strokeStyle = '#7d3720'; g.lineWidth = 1.4; g.beginPath(); g.arc(bx, by, 5, 0, TAU); g.stroke();
  g.fillStyle = '#e7b04a'; g.beginPath(); g.arc(bx - 2, by - 2, 1.8, 0, TAU); g.fill();
  g.save(); g.beginPath(); g.rect(x + 12, y + h - 14, 22, 7); g.clip(); // hazard sign on the floor
  g.fillStyle = '#ffd34d'; g.fillRect(x + 12, y + h - 14, 22, 7);
  g.fillStyle = '#2b3340'; for (let i = -7; i < 22; i += 6) { g.beginPath(); g.moveTo(x + 12 + i, y + h - 7); g.lineTo(x + 15 + i, y + h - 7); g.lineTo(x + 22 + i, y + h - 14); g.lineTo(x + 19 + i, y + h - 14); g.closePath(); g.fill(); }
  g.restore();
  g.strokeStyle = INK; g.lineWidth = 1.4; g.strokeRect(x + 12, y + h - 14, 22, 7);
}

// ---- searchable crates and furniture -----------------------------------------------------------------
/** look: 0 wooden crate, 1 cupboard, 2 fridge. Drawn centred on (cx, cy). */
export function paintCrate(g, cx, cy, look) {
  softShadow(g, cx + 2, cy + 9, 14, 4.5, 0.26);
  g.strokeStyle = INK; g.lineJoin = 'round';
  if (look === 1) { // cupboard: wooden doors with knobs
    g.fillStyle = '#8a5a34'; g.lineWidth = 2; g.beginPath(); g.roundRect(cx - 12, cy - 10, 24, 20, 2.5); g.fill(); g.stroke();
    g.fillStyle = '#a8703f'; g.lineWidth = 1.4; g.beginPath(); g.roundRect(cx - 10, cy - 8, 9.5, 16, 1.5); g.roundRect(cx + 0.5, cy - 8, 9.5, 16, 1.5); g.fill(); g.stroke();
    g.fillStyle = '#ffd34d'; g.beginPath(); g.arc(cx - 2.4, cy, 1.3, 0, TAU); g.arc(cx + 2.4, cy, 1.3, 0, TAU); g.fill();
    return;
  }
  if (look === 2) { // fridge: tall white box, door handle
    g.fillStyle = '#e6edf2'; g.lineWidth = 2; g.beginPath(); g.roundRect(cx - 10, cy - 12, 20, 24, 4); g.fill(); g.stroke();
    g.strokeStyle = '#9aa6b2'; g.lineWidth = 1.4; g.beginPath(); g.moveTo(cx - 9, cy - 3); g.lineTo(cx + 9, cy - 3); g.stroke();
    g.fillStyle = '#7a8694'; g.beginPath(); g.roundRect(cx + 4, cy - 10, 2.2, 5, 1); g.roundRect(cx + 4, cy, 2.2, 8, 1); g.fill();
    g.fillStyle = '#ff6fae'; g.beginPath(); g.arc(cx - 4, cy + 5, 1.8, 0, TAU); g.fill(); // a fridge magnet
    return;
  }
  // wooden crate with cross bracing
  g.fillStyle = '#b07a3e'; g.lineWidth = 2; g.beginPath(); g.roundRect(cx - 11, cy - 11, 22, 22, 2.5); g.fill(); g.stroke();
  g.strokeStyle = '#7d5226'; g.lineWidth = 2.2; g.beginPath(); g.moveTo(cx - 9, cy - 9); g.lineTo(cx + 9, cy + 9); g.moveTo(cx + 9, cy - 9); g.lineTo(cx - 9, cy + 9); g.stroke();
  g.strokeStyle = INK; g.lineWidth = 1.4; g.strokeRect(cx - 8, cy - 8, 16, 16);
  g.fillStyle = '#d9a35a'; g.fillRect(cx - 10, cy - 10, 20, 2.4);
}

// ---- walk-in houses -------------------------------------------------------------------------------
const FLOORS = ['#b98a58', '#a8865e', '#9c7a52'];
const HOUSE_WALLS = ['#e9dcc0', '#d8cfc0', '#e2d2b4'];
/**
 * Floor and walls of a house you can walk into, painted in the house's own space (0,0 = top-left).
 * Walls are one tile thick; door gaps come from `house.doors` ('s' front, 'w'/'e' side).
 */
export function paintHouseBase(g, house, T) {
  const W = house.tw * T, H = house.th * T, v = house.variant % 3;
  g.fillStyle = 'rgba(0,0,0,0.22)'; g.beginPath(); g.roundRect(5, 7, W, H, 6); g.fill();
  // floor planks
  g.fillStyle = FLOORS[v]; g.fillRect(T * 0.5, T * 0.5, W - T, H - T);
  g.strokeStyle = darker(FLOORS[v], 0.22); g.lineWidth = 1.2; g.beginPath();
  for (let y = T; y < H - T * 0.5; y += 10) { g.moveTo(T * 0.5, y); g.lineTo(W - T * 0.5, y); }
  g.stroke();
  g.fillStyle = 'rgba(120,40,40,0.35)'; g.beginPath(); g.ellipse(W / 2, H / 2 + 6, W * 0.2, H * 0.14, 0, 0, TAU); g.fill(); // a rug
  // walls: one tile thick, with a lighter top face
  const wall = HOUSE_WALLS[v], top = lighter(wall, 0.25), side = darker(wall, 0.25);
  const seg = (x, y, w, h) => {
    g.fillStyle = side; g.strokeStyle = INK; g.lineWidth = 2.2;
    g.beginPath(); g.rect(x, y + 6, w, h - 6); g.fill(); g.stroke(); // face
    g.fillStyle = top; g.beginPath(); g.rect(x, y, w, h - 6); g.fill(); g.stroke(); // top
    g.strokeStyle = darker(wall, 0.12); g.lineWidth = 1; g.beginPath(); // bricks on top
    for (let yy = y + 8; yy < y + h - 6; yy += 8) { g.moveTo(x + 2, yy); g.lineTo(x + w - 2, yy); }
    g.stroke();
  };
  const tx = house.tx, ty = house.ty, tw = house.tw, th = house.th;
  const door = Math.floor((tw - 2) / 2);
  const side2 = house.doors?.find((d) => d !== 's');
  seg(0, 0, W, T);
  seg(0, (th - 1) * T, door * T, T);
  seg((door + 2) * T, (th - 1) * T, (tw - door - 2) * T, T);
  for (const [sx, name] of [[0, 'w'], [(tw - 1) * T, 'e']]) {
    if (side2 !== name) seg(sx, T, T, (th - 2) * T);
    else {
      const gap = 1 + Math.floor((th - 2 - 2) / 2);
      if (gap > 1) seg(sx, T, T, (gap - 1) * T);
      const after = th - 1 - gap - 2;
      if (after > 0) seg(sx, (gap + 2) * T, T, after * T);
    }
  }
  // door mats in the gaps
  g.fillStyle = '#6a4428'; g.fillRect((door + 0.2) * T, (th - 1) * T + 10, T * 1.6, T - 14);
  void tx; void ty;
}

/** The roof over a house, in the same space as paintHouseBase. Hidden while you are inside. */
export function paintHouseRoof(g, house, T) {
  const W = house.tw * T, H = house.th * T, v = house.variant % 3;
  const [roof, roofD, roofL] = ROOFS[v];
  const ry = -6, half = H / 2;
  g.fillStyle = roofL; g.strokeStyle = INK; g.lineWidth = 2.8;
  g.beginPath(); g.roundRect(-4, ry, W + 8, half + 1, [6, 6, 0, 0]); g.fill();
  g.fillStyle = roof; g.beginPath(); g.rect(-4, ry + half, W + 8, H - half); g.fill();
  g.strokeStyle = roofD; g.lineWidth = 1.6; g.beginPath();
  for (let i = 1; i < 5; i++) { const yy = ry + (half * i) / 5; g.moveTo(-1, yy); g.lineTo(W + 1, yy); }
  for (let i = 1; i < 5; i++) { const yy = ry + half + ((H - half) * i) / 5; g.moveTo(-1, yy); g.lineTo(W + 1, yy); }
  g.stroke();
  g.strokeStyle = INK; g.lineWidth = 2.8; g.beginPath(); g.roundRect(-4, ry, W + 8, H, [6, 6, 2, 2]); g.stroke();
  g.fillStyle = roofD; g.fillRect(-4, ry + half - 2, W + 8, 4.5);
  g.strokeStyle = INK; g.lineWidth = 1.6; g.strokeRect(-4, ry + half - 2, W + 8, 4.5);
  g.fillStyle = '#8a7a68'; g.strokeStyle = INK; g.lineWidth = 2; g.beginPath(); g.rect(18, ry + 10, 16, 18); g.fill(); g.stroke(); // chimney
  g.fillStyle = '#2b2520'; g.fillRect(21, ry + 13, 10, 5);
}

// ---- car wrecks and arena fences ---------------------------------------------------------------------
const WRECK_PAINT = [['#c4553a', '#8f3a27'], ['#d9d4c4', '#a29c8a'], ['#3f7fb5', '#2b5a84']]; // car, van, pickup

/** An abandoned vehicle seen from above: rusty, flat tyres, smashed glass. Drawn in (x, y, w, h); tall when h > w. */
export function paintWreck(g, x, y, w, h, look) {
  const tall = h > w, L = tall ? h : w, W = tall ? w : h;
  const rnd = seeded(look * 17 + 5);
  g.save();
  g.translate(x + w / 2, y + h / 2);
  if (tall) g.rotate(Math.PI / 2);
  g.translate(-L / 2, -W / 2); // now draw horizontally in (0, 0, L, W), nose to the right
  g.fillStyle = 'rgba(0,0,0,0.25)'; g.beginPath(); g.roundRect(3, 6, L, W, 9); g.fill();
  // tyres (one is missing)
  g.fillStyle = '#2b2b30'; g.strokeStyle = INK; g.lineWidth = 1.6;
  for (const [tx, ty] of [[L * 0.2, -3], [L * 0.72, -3], [L * 0.2, W - 4]]) { g.beginPath(); g.roundRect(tx - 7, ty, 14, 7, 2); g.fill(); g.stroke(); }
  const [paint, shade] = WRECK_PAINT[look % 3];
  g.fillStyle = shade; g.strokeStyle = INK; g.lineWidth = 2.4;
  g.beginPath(); g.roundRect(0, 0, L, W, look === 1 ? 5 : 9); g.fill(); g.stroke();
  g.fillStyle = paint; g.beginPath(); g.roundRect(2, 2, L - 4, W - 6, look === 1 ? 4 : 8); g.fill();
  // rust patches
  for (let i = 0; i < 5; i++) {
    g.fillStyle = i % 2 ? 'rgba(122,72,38,0.75)' : 'rgba(160,96,50,0.6)';
    g.beginPath(); g.ellipse(6 + rnd() * (L - 12), 5 + rnd() * (W - 12), 3 + rnd() * 5, 2 + rnd() * 3, rnd() * 3, 0, TAU); g.fill();
  }
  if (look === 2) { // pickup: cab + open bed with junk
    g.fillStyle = shade; g.strokeStyle = INK; g.lineWidth = 1.6; g.beginPath(); g.roundRect(5, 5, L * 0.48, W - 12, 3); g.fill(); g.stroke();
    g.fillStyle = '#8a6a48'; g.fillRect(10, 9, 10, 8); g.fillStyle = '#6b6f78'; g.beginPath(); g.arc(L * 0.36, W / 2, 5, 0, TAU); g.fill(); g.stroke();
  }
  // windscreen and roof
  const roofX = look === 2 ? L * 0.56 : L * 0.28, roofW = look === 1 ? L * 0.6 : L * 0.36;
  g.fillStyle = '#7fa6b8'; g.strokeStyle = INK; g.lineWidth = 1.6;
  g.beginPath(); g.roundRect(roofX + roofW, 5, 8, W - 12, 2); g.fill(); g.stroke(); // windscreen
  g.fillStyle = lighter(paint, 0.12); g.beginPath(); g.roundRect(roofX, 4, roofW, W - 10, 4); g.fill(); g.stroke(); // roof
  g.strokeStyle = '#e8f3f8'; g.lineWidth = 1; g.beginPath(); // cracks in the glass
  const gx = roofX + roofW + 4; g.moveTo(gx, W / 2 - 2); g.lineTo(gx - 3, 8); g.moveTo(gx, W / 2 - 2); g.lineTo(gx + 2, W - 9); g.moveTo(gx, W / 2 - 2); g.lineTo(gx + 3, W / 2 - 7); g.stroke();
  // headlights, one smashed
  g.fillStyle = '#ffe9a8'; g.beginPath(); g.arc(L - 4, 7, 2.6, 0, TAU); g.fill();
  g.fillStyle = '#3a3a40'; g.beginPath(); g.arc(L - 4, W - 10, 2.6, 0, TAU); g.fill();
  // open bonnet gap
  g.strokeStyle = darker(paint, 0.3); g.lineWidth = 1.4; g.beginPath(); g.moveTo(L - 14, 4); g.lineTo(L - 14, W - 8); g.stroke();
  g.restore();
}

/** Arena wall: sandbags-and-plank fence along a thin rect. */
export function paintFence(g, x, y, w, h) {
  const tall = h > w;
  g.fillStyle = 'rgba(0,0,0,0.22)'; g.fillRect(x + 3, y + 5, w, h);
  g.fillStyle = '#9b7a52'; g.strokeStyle = INK; g.lineWidth = 2; g.beginPath(); g.rect(x, y, w, h); g.fill(); g.stroke();
  g.strokeStyle = '#6f5436'; g.lineWidth = 1.4; g.beginPath();
  const len = tall ? h : w;
  for (let d = 18; d < len; d += 18) { if (tall) { g.moveTo(x + 1, y + d); g.lineTo(x + w - 1, y + d); } else { g.moveTo(x + d, y + 1); g.lineTo(x + d, y + h - 1); } }
  g.stroke();
  g.fillStyle = 'rgba(255,255,255,0.18)'; if (tall) g.fillRect(x + 1.5, y + 1, 2, h - 2); else g.fillRect(x + 1, y + 1.5, w - 2, 2);
}
