import { TILE_SIZE, createRng } from '@zd/shared';

/**
 * PLACEHOLDER ART PIPELINE.
 * All sprites are generated at start-up with Canvas 2D into offscreen canvases (2x
 * resolution for crisp rendering). There are no image files, so there can be no broken
 * asset paths. Every sprite is requested through this class by name, so replacing a
 * generated sprite with a real PNG/SVG later only touches this file.
 */
const SS = 2; // supersampling factor

function make(w, h, draw) {
  const c = document.createElement('canvas');
  c.width = Math.ceil(w * SS);
  c.height = Math.ceil(h * SS);
  const g = c.getContext('2d');
  g.scale(SS, SS);
  g.lineJoin = 'round';
  g.lineCap = 'round';
  draw(g, w, h);
  return c;
}
const INK = '#1d2b3a';

function blob(g, cx, cy, r, fill, stroke = INK, lw = 2) {
  g.beginPath();
  g.arc(cx, cy, r, 0, Math.PI * 2);
  g.fillStyle = fill;
  g.fill();
  if (stroke) { g.lineWidth = lw; g.strokeStyle = stroke; g.stroke(); }
}
function shadow(g, cx, cy, rx, ry, a = 0.25) {
  g.fillStyle = `rgba(0,0,0,${a})`;
  g.beginPath();
  g.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
  g.fill();
}

export class AssetManager {
  constructor() {
    this.sprites = new Map();
    this.grass = [];
    this.dirt = []; // 16 edge-mask variants
    this._build();
  }

  /** @returns {{canvas:HTMLCanvasElement,w:number,h:number,ax:number,ay:number}} */
  get(key) { return this.sprites.get(key); }

  _add(key, w, h, ax, ay, draw) {
    const s = { canvas: make(w, h, draw), w, h, ax, ay };
    this.sprites.set(key, s);
    return s;
  }

  /** Player-built structures, cached per (type, level, size, open). Placeholder art, drawn with Canvas 2D. */
  getBuilding(type, level, w, h, open) {
    const key = `B_${type}_${level}_${w}x${h}_${open ? 1 : 0}`;
    let s = this.sprites.get(key);
    if (!s) {
      const W = w * TILE_SIZE, H = h * TILE_SIZE;
      s = this._add(key, W + 8, H + 10, (W + 8) / 2, (H + 8) / 2, (g) => { g.translate(4, 3); drawBuilding(g, type, level, W, H, open); });
    }
    return s;
  }

  /** Lazily creates sprites that depend on dimensions (buildings, ruins). */
  getSized(kind, variant, w, h) {
    const key = `${kind}${variant}_${w}x${h}`;
    let s = this.sprites.get(key);
    if (!s) {
      const draw = kind === 'house' ? drawHouse : drawRuin;
      s = this._add(key, w + 12, h + 16, (w + 12) / 2, (h + 16) / 2 - 2, (g, W, H) => draw(g, W, H, w, h, variant));
    }
    return s;
  }

  _build() {
    const rng = createRng(7);
    // ---- terrain ---------------------------------------------------------
    const grassBase = ['#6fc24d', '#69bb48', '#74c752', '#6cbf4b'];
    for (let v = 0; v < 4; v++) {
      this.grass.push(make(TILE_SIZE, TILE_SIZE, (g) => {
        g.fillStyle = grassBase[v];
        g.fillRect(0, 0, TILE_SIZE, TILE_SIZE);
        for (let i = 0; i < 9; i++) {
          const x = rng.range(2, 30), y = rng.range(3, 30);
          g.strokeStyle = i % 3 ? '#5aab3c' : '#86d663';
          g.lineWidth = 1.4;
          g.beginPath();
          g.moveTo(x, y);
          g.lineTo(x + rng.range(-2, 2), y - rng.range(3, 5));
          g.stroke();
        }
        if (v === 2) { blob(g, rng.range(6, 26), rng.range(6, 26), 1.6, '#fff3a8', null); }
      }));
    }
    // Dirt: mask bits = N(1) E(2) S(4) W(8) neighbour is grass -> draw a darker grass lip.
    for (let m = 0; m < 16; m++) {
      this.dirt.push(make(TILE_SIZE, TILE_SIZE, (g) => {
        g.fillStyle = '#cfa56c';
        g.fillRect(0, 0, TILE_SIZE, TILE_SIZE);
        const r2 = createRng(100 + m);
        for (let i = 0; i < 7; i++) blob(g, r2.range(3, 29), r2.range(3, 29), r2.range(1, 2.2), i % 2 ? '#b98e57' : '#dbb985', null);
        g.fillStyle = '#8fd06b';
        if (m & 1) g.fillRect(0, 0, TILE_SIZE, 3);
        if (m & 2) g.fillRect(TILE_SIZE - 3, 0, 3, TILE_SIZE);
        if (m & 4) g.fillRect(0, TILE_SIZE - 3, TILE_SIZE, 3);
        if (m & 8) g.fillRect(0, 0, 3, TILE_SIZE);
      }));
    }

    // ---- natural objects ---------------------------------------------------
    const leaf = [['#3fae4f', '#5fcf6b', '#2b8a3e'], ['#4cb852', '#7bdc78', '#33903f'], ['#3a9e58', '#58c27a', '#2a7d46']];
    for (let v = 0; v < 3; v++) {
      this._add(`tree${v}`, 76, 84, 38, 66, (g) => {
        shadow(g, 38, 66, 22, 8);
        g.fillStyle = '#7a4b2a'; g.strokeStyle = INK; g.lineWidth = 2;
        g.beginPath(); g.roundRect(32, 44, 12, 24, 3); g.fill(); g.stroke();
        const [c1, c2, c3] = leaf[v];
        blob(g, 24, 38, 17, c3);
        blob(g, 52, 38, 17, c3);
        blob(g, 38, 24, 22, c1);
        blob(g, 31, 17, 8, c2, null);
      });
      const rs = [['#9aa3ad', '#c3cbd3'], ['#8d97a2', '#b7c0c9'], ['#a5aab0', '#ced3d8']][v];
      this._add(`rock${v}`, 54, 48, 27, 30, (g) => {
        shadow(g, 27, 36, 22, 7);
        g.fillStyle = rs[0]; g.strokeStyle = INK; g.lineWidth = 2;
        g.beginPath(); g.moveTo(6, 34); g.lineTo(11, 15); g.lineTo(26, 6); g.lineTo(43, 12); g.lineTo(49, 30); g.lineTo(38, 40); g.lineTo(14, 41); g.closePath();
        g.fill(); g.stroke();
        g.fillStyle = rs[1];
        g.beginPath(); g.moveTo(14, 16); g.lineTo(26, 10); g.lineTo(37, 15); g.lineTo(26, 24); g.closePath(); g.fill();
      });
      this._add(`iron${v}`, 54, 48, 27, 30, (g) => {
        shadow(g, 27, 36, 22, 7);
        g.fillStyle = '#5d6b86'; g.strokeStyle = INK; g.lineWidth = 2;
        g.beginPath(); g.moveTo(7, 33); g.lineTo(10, 16); g.lineTo(25, 6); g.lineTo(42, 11); g.lineTo(48, 28); g.lineTo(37, 40); g.lineTo(14, 40); g.closePath();
        g.fill(); g.stroke();
        for (const [x, y, r] of [[20, 20, 4], [34, 17, 3], [30, 30, 4.5], [16, 31, 2.5]]) { blob(g, x, y, r, '#ff9d4d', INK, 1.4); blob(g, x - 1, y - 1, r * 0.35, '#ffe0b8', null); }
      });
      this._add(`bush${v}`, 40, 34, 20, 22, (g) => {
        shadow(g, 20, 26, 15, 5, 0.2);
        const col = ['#4aa84a', '#58b84a', '#3d9a52'][v];
        blob(g, 12, 18, 9, col); blob(g, 28, 18, 9, col); blob(g, 20, 12, 11, col);
        blob(g, 16, 9, 3, '#7bdc78', null);
        if (v === 1) { blob(g, 24, 14, 2, '#ff5a5f', null); blob(g, 14, 18, 2, '#ff5a5f', null); }
      });
    }
    this._add('loot', 30, 30, 15, 17, (g) => {
      shadow(g, 15, 24, 11, 4);
      g.fillStyle = '#c98a3c'; g.strokeStyle = INK; g.lineWidth = 2;
      g.beginPath(); g.roundRect(5, 7, 20, 17, 3); g.fill(); g.stroke();
      g.fillStyle = '#8a5a22'; g.fillRect(5, 13, 20, 3);
      g.fillStyle = '#ffd34d'; g.fillRect(13, 11, 4, 8);
      g.strokeStyle = '#fff3a8'; g.lineWidth = 1.5; g.beginPath(); g.moveTo(24, 3); g.lineTo(24, 8); g.moveTo(21.5, 5.5); g.lineTo(26.5, 5.5); g.stroke();
    });
    this._add('nest', 96, 80, 48, 44, (g) => {
      shadow(g, 48, 56, 40, 12, 0.3);
      blob(g, 48, 40, 34, '#4b3a63');
      blob(g, 48, 40, 26, '#34274a', null);
      blob(g, 48, 40, 13, '#10091c', INK, 2);
      for (const [x, y] of [[26, 28], [70, 30], [34, 58], [64, 56]]) blob(g, x, y, 4, '#8eff5a', null);
      g.strokeStyle = '#e8e2cf'; g.lineWidth = 3;
      g.beginPath(); g.moveTo(22, 46); g.lineTo(30, 52); g.moveTo(72, 44); g.lineTo(80, 50); g.stroke();
    });
  }
}

const roofs = [['#c8553d', '#e0705a', '#93392a'], ['#4f7cc4', '#6f9be0', '#365a96'], ['#a8854f', '#c8a46d', '#7d6236']];
function drawHouse(g, W, H, w, h, variant) {
  const x = (W - w) / 2, y = (H - h) / 2 - 2;
  g.fillStyle = 'rgba(0,0,0,0.22)'; g.beginPath(); g.roundRect(x + 4, y + 8, w, h, 6); g.fill();
  const [c, hi, lo] = roofs[variant % 3];
  g.strokeStyle = INK; g.lineWidth = 3;
  g.fillStyle = '#e9dcc0'; g.beginPath(); g.roundRect(x, y, w, h, 6); g.fill(); g.stroke(); // walls
  g.fillStyle = c; g.beginPath(); g.roundRect(x + 5, y + 5, w - 10, h - 14, 4); g.fill(); g.stroke(); // roof
  g.strokeStyle = lo; g.lineWidth = 2;
  for (let i = 1; i < 5; i++) { g.beginPath(); g.moveTo(x + 8, y + 5 + (i * (h - 14)) / 5); g.lineTo(x + w - 8, y + 5 + (i * (h - 14)) / 5); g.stroke(); }
  g.fillStyle = hi; g.fillRect(x + 8, y + 8, w - 16, 5);
  g.fillStyle = '#2a2019'; g.beginPath(); g.moveTo(x + w * 0.58, y + 18); g.lineTo(x + w * 0.82, y + 24); g.lineTo(x + w * 0.74, y + 44); g.lineTo(x + w * 0.56, y + 36); g.closePath(); g.fill(); // hole = abandoned
  g.fillStyle = '#7a6a58'; g.strokeStyle = INK; g.lineWidth = 2; g.fillRect(x + 12, y + 14, 14, 14); g.strokeRect(x + 12, y + 14, 14, 14); // chimney
  g.fillStyle = '#5a3a22'; g.fillRect(x + w / 2 - 8, y + h - 9, 16, 9); // door
}
function drawRuin(g, W, H, w, h, variant) {
  const x = (W - w) / 2, y = (H - h) / 2 - 2;
  g.fillStyle = 'rgba(0,0,0,0.22)'; g.beginPath(); g.roundRect(x + 4, y + 7, w, h, 3); g.fill();
  g.fillStyle = '#9b9a93'; g.strokeStyle = INK; g.lineWidth = 3;
  g.beginPath(); g.roundRect(x, y, w, h, 3); g.fill(); g.stroke();
  g.fillStyle = '#b8b6ad'; g.fillRect(x + 4, y + 4, w - 8, 10);
  g.fillStyle = '#74736c';
  const r = createRng(variant * 31 + w);
  for (let i = 0; i < 5; i++) g.fillRect(x + r.range(6, w - 22), y + r.range(14, h - 14), r.range(8, 18), r.range(5, 10));
  g.strokeStyle = '#4c4b46'; g.lineWidth = 2;
  g.beginPath(); g.moveTo(x + w * 0.3, y); g.lineTo(x + w * 0.38, y + h * 0.5); g.lineTo(x + w * 0.3, y + h); g.stroke();
  g.fillStyle = '#b4532f'; g.strokeStyle = INK; g.lineWidth = 2; // rusty barrel
  g.beginPath(); g.arc(x + w - 16, y + h - 14, 8, 0, 7); g.fill(); g.stroke();
  g.fillStyle = '#e7b04a'; g.fillRect(x + 8, y + h - 12, 10, 4); // hazard stripe
}

const LEVEL_TRIM = [null, '#cfd8e3', '#ffd34d'];
function plate(g, W, H, fill, edge, r = 5) {
  g.fillStyle = 'rgba(0,0,0,0.22)'; g.beginPath(); g.roundRect(2, 4, W, H, r); g.fill();
  g.fillStyle = fill; g.strokeStyle = INK; g.lineWidth = 3;
  g.beginPath(); g.roundRect(0, 0, W, H, r); g.fill(); g.stroke();
  if (edge) { g.strokeStyle = edge; g.lineWidth = 2; g.beginPath(); g.roundRect(3.5, 3.5, W - 7, H - 7, r - 1); g.stroke(); }
}
function studs(g, W, H, level, col) {
  g.fillStyle = col;
  for (let i = 0; i < level; i++) { g.beginPath(); g.arc(W - 7 - i * 7, 7, 2.6, 0, 7); g.fill(); g.strokeStyle = INK; g.lineWidth = 1; g.stroke(); }
}

/** Placeholder building art. Level adds trim colour + studs so upgrades are visible at a glance. */
function drawBuilding(g, type, level, W, H, open) {
  const trim = LEVEL_TRIM[level - 1];
  switch (type) {
    case 'wood_wall': {
      plate(g, W, H, '#b27a43', trim);
      g.strokeStyle = '#7a4d26'; g.lineWidth = 1.6;
      for (let i = 1; i < 4; i++) { g.beginPath(); g.moveTo(0, (H / 4) * i); g.lineTo(W, (H / 4) * i); g.stroke(); }
      break;
    }
    case 'stone_wall': {
      plate(g, W, H, '#a3a9b0', trim);
      g.strokeStyle = '#6f757c'; g.lineWidth = 1.5;
      g.beginPath(); g.moveTo(0, H / 2); g.lineTo(W, H / 2); g.moveTo(W / 2, 0); g.lineTo(W / 2, H / 2); g.moveTo(W / 4, H / 2); g.lineTo(W / 4, H); g.moveTo((W * 3) / 4, H / 2); g.lineTo((W * 3) / 4, H); g.stroke();
      break;
    }
    case 'metal_wall': {
      plate(g, W, H, '#6f86a3', trim);
      g.fillStyle = '#b8c8dc';
      for (const [x, y] of [[6, 6], [W - 6, 6], [6, H - 6], [W - 6, H - 6]]) { g.beginPath(); g.arc(x, y, 2.4, 0, 7); g.fill(); }
      g.strokeStyle = '#4a5d78'; g.lineWidth = 2; g.beginPath(); g.moveTo(4, 4); g.lineTo(W - 4, H - 4); g.stroke();
      break;
    }
    case 'wood_gate':
    case 'reinforced_gate': {
      const steel = type === 'reinforced_gate';
      const horiz = W >= H;
      if (open) {
        g.fillStyle = steel ? '#6f86a3' : '#b27a43'; g.strokeStyle = INK; g.lineWidth = 3;
        if (horiz) { g.beginPath(); g.roundRect(0, 0, 9, H, 3); g.fill(); g.stroke(); g.beginPath(); g.roundRect(W - 9, 0, 9, H, 3); g.fill(); g.stroke(); }
        else { g.beginPath(); g.roundRect(0, 0, W, 9, 3); g.fill(); g.stroke(); g.beginPath(); g.roundRect(0, H - 9, W, 9, 3); g.fill(); g.stroke(); }
        g.fillStyle = 'rgba(0,0,0,0.12)'; g.fillRect(horiz ? 10 : 0, horiz ? 0 : 10, horiz ? W - 20 : W, horiz ? H : H - 20);
      } else {
        plate(g, W, H, steel ? '#6f86a3' : '#b27a43', trim);
        g.strokeStyle = steel ? '#4a5d78' : '#7a4d26'; g.lineWidth = 2;
        g.beginPath(); if (horiz) { g.moveTo(W / 2, 3); g.lineTo(W / 2, H - 3); } else { g.moveTo(3, H / 2); g.lineTo(W - 3, H / 2); } g.stroke();
        blob(g, W / 2 + (horiz ? -5 : 0), H / 2 + (horiz ? 0 : -5), 2.6, '#ffd34d', INK, 1.2);
        blob(g, W / 2 + (horiz ? 5 : 0), H / 2 + (horiz ? 0 : 5), 2.6, '#ffd34d', INK, 1.2);
      }
      break;
    }
    case 'spike_trap': {
      g.fillStyle = 'rgba(0,0,0,0.18)'; g.beginPath(); g.roundRect(3, 5, W - 4, H - 4, 4); g.fill();
      g.fillStyle = '#7b6a55'; g.strokeStyle = INK; g.lineWidth = 2.5; g.beginPath(); g.roundRect(2, 2, W - 4, H - 4, 4); g.fill(); g.stroke();
      g.fillStyle = trim ?? '#d9dde2';
      for (const [x, y] of [[9, 9], [23, 9], [9, 23], [23, 23], [16, 16]]) { g.beginPath(); g.moveTo(x, y - 6); g.lineTo(x + 4.5, y + 4); g.lineTo(x - 4.5, y + 4); g.closePath(); g.fill(); g.stroke(); }
      break;
    }
    case 'electric_trap': {
      g.fillStyle = '#39465c'; g.strokeStyle = INK; g.lineWidth = 2.5; g.beginPath(); g.roundRect(2, 2, W - 4, H - 4, 6); g.fill(); g.stroke();
      blob(g, W / 2, H / 2, 8, '#ffd34d', INK, 2);
      g.strokeStyle = trim ?? '#ffffff'; g.lineWidth = 2.4; g.beginPath(); g.moveTo(17, 8); g.lineTo(13, 17); g.lineTo(19, 17); g.lineTo(15, 25); g.stroke();
      break;
    }
    case 'basic_turret': case 'machine_gun_turret': case 'sniper_turret': case 'flame_turret': {
      const col = { basic_turret: '#6a8f6a', machine_gun_turret: '#8a8f96', sniper_turret: '#566a8f', flame_turret: '#a8553a' }[type];
      plate(g, W, H, '#7b8794', trim, 8);
      blob(g, W / 2, H / 2, W * 0.33, col);
      blob(g, W / 2, H / 2, W * 0.17, '#2b3340', INK, 2);
      break;
    }
    case 'generator': {
      plate(g, W, H, '#d6a93a', trim, 6);
      g.fillStyle = '#2b3340'; g.beginPath(); g.roundRect(10, 12, W - 20, H - 24, 5); g.fill();
      g.fillStyle = '#ffe56b'; g.beginPath(); g.moveTo(W / 2 + 4, 14); g.lineTo(W / 2 - 7, H / 2 + 2); g.lineTo(W / 2, H / 2 + 2); g.lineTo(W / 2 - 4, H - 14); g.lineTo(W / 2 + 8, H / 2 - 4); g.lineTo(W / 2 + 1, H / 2 - 4); g.closePath(); g.fill();
      break;
    }
    case 'storage': {
      plate(g, W, H, '#b9823f', trim, 5);
      g.strokeStyle = '#7a4d26'; g.lineWidth = 2.4;
      g.strokeRect(9, 9, W / 2 - 12, H / 2 - 12); g.strokeRect(W / 2 + 3, 9, W / 2 - 12, H / 2 - 12); g.strokeRect(9, H / 2 + 3, W / 2 - 12, H / 2 - 12); g.strokeRect(W / 2 + 3, H / 2 + 3, W / 2 - 12, H / 2 - 12);
      break;
    }
    case 'crafting_station': {
      plate(g, W, H, '#8d6b4a', trim, 5);
      g.fillStyle = '#4a5260'; g.strokeStyle = INK; g.lineWidth = 2;
      g.beginPath(); g.moveTo(14, 22); g.lineTo(W - 14, 22); g.lineTo(W - 20, 34); g.lineTo(W - 36, 34); g.lineTo(W - 36, 44); g.lineTo(20, 44); g.lineTo(20, 34); g.lineTo(26, 34); g.closePath(); g.fill(); g.stroke();
      break;
    }
    case 'repair_station': {
      plate(g, W, H, '#5fb27a', trim, 6);
      g.fillStyle = '#fff'; g.strokeStyle = INK; g.lineWidth = 2;
      g.beginPath(); g.roundRect(W / 2 - 5, 12, 10, H - 24, 3); g.fill(); g.stroke(); g.beginPath(); g.roundRect(12, H / 2 - 5, W - 24, 10, 3); g.fill(); g.stroke();
      break;
    }
    case 'core': {
      g.fillStyle = 'rgba(0,0,0,0.25)'; g.beginPath(); g.ellipse(W / 2 + 2, H / 2 + 6, W / 2, H / 2 - 2, 0, 0, 7); g.fill();
      blob(g, W / 2, H / 2, W / 2 - 1, '#c9c2ae');
      blob(g, W / 2, H / 2, W / 2 - 9, '#7b8794');
      blob(g, W / 2, H / 2, W / 2 - 17, '#3ea6ff', INK, 2);
      g.fillStyle = '#fff'; g.beginPath(); g.moveTo(W / 2, H / 2 - 12); g.lineTo(W / 2 + 10, H / 2 - 4); g.lineTo(W / 2 + 6, H / 2 + 10); g.lineTo(W / 2 - 6, H / 2 + 10); g.lineTo(W / 2 - 10, H / 2 - 4); g.closePath(); g.fill(); g.stroke();
      break;
    }
    default: plate(g, W, H, '#999', null);
  }
  if (level > 1 && type !== 'core') studs(g, W, H, level - 1, level === 3 ? '#ffd34d' : '#cfd8e3');
}
