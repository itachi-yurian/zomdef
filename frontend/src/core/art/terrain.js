import { TILE_SIZE, MAP_TILES, TERRAIN } from '@zd/shared';

/**
 * Ground painter. Each terrain chunk is painted once into an offscreen canvas (see Renderer._chunk),
 * so everything here is free at play time. Every random choice is a hash of world coordinates, which
 * keeps neighbouring chunks seamless: a chunk also paints the shapes of the tiles just outside it.
 *
 *  - grass: base colour + large soft colour patches + small details (tufts, flowers, clover, pebbles)
 *  - dirt : tiles become round blobs joined by thick round-capped strokes, so roads curve smoothly
 *           instead of stepping tile by tile; a soil edge and a darker grass rim outline the paths.
 */

const T = TILE_SIZE;
const GRASS = '#67b84a';
const PATCHES = ['#76c654', '#5aa93f', '#7fc95a', '#5fae45', '#86cf63'];
const DIRT = '#d6ab70';
const DIRT_EDGE = '#b5844e';
const GRASS_RIM = '#55a03c';
const ROAD_R = 18; // half-width of path strokes (world units)
const MARGIN = 2; // tiles painted outside the chunk so shapes crossing the border match

/** Deterministic hash of integer coordinates -> [0, 1). */
export function hash2(x, y, salt = 0) {
  let h = Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263) + Math.imul(salt | 0, 1442695041);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

/**
 * Paint the chunk whose top-left tile is (tx0, ty0) and which spans `n` tiles, into a context already
 * scaled so that 1 unit = 1 world unit and (0, 0) is the chunk's top-left corner.
 */
export function paintChunk(g, map, tx0, ty0, n, { detail = true } = {}) {
  const tiles = map.tiles;
  const isDirt = (x, y) => x >= 0 && y >= 0 && x < MAP_TILES && y < MAP_TILES && tiles[y * MAP_TILES + x] === TERRAIN.DIRT;
  const ox = tx0 * T, oy = ty0 * T, size = n * T;
  g.save();
  g.translate(-ox, -oy); // draw in world coordinates from here on

  // ---- grass base + soft colour patches ------------------------------------------------------------
  g.fillStyle = GRASS;
  g.fillRect(ox, oy, size, size);
  const CELL = 112, PR = 92;
  const c0x = Math.floor((ox - PR) / CELL), c1x = Math.floor((ox + size + PR) / CELL);
  const c0y = Math.floor((oy - PR) / CELL), c1y = Math.floor((oy + size + PR) / CELL);
  for (let cy = c0y; cy <= c1y; cy++)
    for (let cx = c0x; cx <= c1x; cx++) {
      const px = (cx + hash2(cx, cy, 1)) * CELL, py = (cy + hash2(cx, cy, 2)) * CELL;
      const r = 46 + hash2(cx, cy, 3) * (PR - 46);
      const col = PATCHES[Math.floor(hash2(cx, cy, 4) * PATCHES.length)];
      const grd = g.createRadialGradient(px, py, 0, px, py, r);
      grd.addColorStop(0, hexA(col, 0.55));
      grd.addColorStop(0.6, hexA(col, 0.3));
      grd.addColorStop(1, hexA(col, 0));
      g.fillStyle = grd;
      g.beginPath(); g.arc(px, py, r, 0, Math.PI * 2); g.fill();
    }

  // ---- dirt roads ------------------------------------------------------------------------------------
  const lo = -MARGIN, hi = n + MARGIN;
  const segs = []; // [x1, y1, x2, y2]
  const dots = []; // [x, y, r]
  for (let j = lo; j < hi; j++)
    for (let i = lo; i < hi; i++) {
      const x = tx0 + i, y = ty0 + j;
      if (!isDirt(x, y)) continue;
      const cx = (x + 0.5) * T, cy = (y + 0.5) * T;
      dots.push([cx, cy, ROAD_R + 1 + hash2(x, y, 5) * 6]);
      // connections to the right, down, and both downward diagonals (each pair once)
      if (isDirt(x + 1, y)) segs.push([cx, cy, cx + T, cy]);
      if (isDirt(x, y + 1)) segs.push([cx, cy, cx, cy + T]);
      if (isDirt(x + 1, y + 1)) segs.push([cx, cy, cx + T, cy + T]);
      if (isDirt(x - 1, y + 1)) segs.push([cx, cy, cx - T, cy + T]);
    }
  if (dots.length) {
    const pass = (grow, color) => {
      g.strokeStyle = color; g.fillStyle = color;
      g.lineCap = 'round'; g.lineWidth = (ROAD_R + grow) * 2;
      g.beginPath();
      for (const s of segs) { g.moveTo(s[0], s[1]); g.lineTo(s[2], s[3]); }
      g.stroke();
      g.beginPath();
      for (const d of dots) { g.moveTo(d[0] + d[2] + grow, d[1]); g.arc(d[0], d[1], d[2] + grow, 0, Math.PI * 2); }
      g.fill();
    };
    pass(5, GRASS_RIM); // darker grass hugging the path
    pass(2, DIRT_EDGE); // soil edge
    pass(0, DIRT);
    // texture: speckles, small pebbles and the odd crack, always near tile centres (inside the path)
    for (let j = lo; j < hi; j++)
      for (let i = lo; i < hi; i++) {
        const x = tx0 + i, y = ty0 + j;
        if (!isDirt(x, y)) continue;
        const cx = (x + 0.5) * T, cy = (y + 0.5) * T;
        for (let k = 0; k < 3; k++) {
          const a = hash2(x, y, 10 + k), b = hash2(x, y, 20 + k);
          g.fillStyle = k === 0 ? '#e3bf89' : '#c4955c';
          g.beginPath(); g.ellipse(cx + (a - 0.5) * 22, cy + (b - 0.5) * 22, 1.6 + a * 1.6, 1.1 + b, 0, 0, Math.PI * 2); g.fill();
        }
        if (detail && hash2(x, y, 30) < 0.28) pebble(g, cx + (hash2(x, y, 31) - 0.5) * 16, cy + (hash2(x, y, 32) - 0.5) * 16, 2 + hash2(x, y, 33) * 1.8, '#a89a86', '#cfc3ae');
        if (detail && hash2(x, y, 34) < 0.08) {
          g.strokeStyle = 'rgba(140,96,52,0.55)'; g.lineWidth = 1.2; g.lineCap = 'round';
          const a = hash2(x, y, 35) * Math.PI;
          g.beginPath(); g.moveTo(cx - Math.cos(a) * 7, cy - Math.sin(a) * 7); g.lineTo(cx, cy + 1.5); g.lineTo(cx + Math.cos(a) * 6, cy + Math.sin(a) * 7); g.stroke();
        }
      }
  }

  // ---- grass details (skipped next to paths so they never sit on the road edge) ---------------------
  if (detail) {
    for (let j = lo; j < hi; j++)
      for (let i = lo; i < hi; i++) {
        const x = tx0 + i, y = ty0 + j;
        if (x < 0 || y < 0 || x >= MAP_TILES || y >= MAP_TILES || isDirt(x, y)) continue;
        if (isDirt(x - 1, y) || isDirt(x + 1, y) || isDirt(x, y - 1) || isDirt(x, y + 1)) continue;
        const bx = x * T, by = y * T;
        const r1 = hash2(x, y, 40);
        // tiny texture dots
        for (let k = 0; k < 3; k++) {
          g.fillStyle = k ? 'rgba(40,110,30,0.22)' : 'rgba(255,255,220,0.14)';
          g.fillRect(bx + 3 + hash2(x, y, 41 + k) * 26, by + 3 + hash2(x, y, 44 + k) * 26, 1.5, 1.5);
        }
        if (r1 < 0.5) tuft(g, bx + 7 + hash2(x, y, 47) * 18, by + 10 + hash2(x, y, 48) * 16, hash2(x, y, 49));
        if (r1 > 0.82) tuft(g, bx + 6 + hash2(x, y, 50) * 20, by + 9 + hash2(x, y, 51) * 18, hash2(x, y, 52));
        const r2 = hash2(x, y, 53);
        if (r2 < 0.045) flower(g, bx + 8 + hash2(x, y, 54) * 16, by + 8 + hash2(x, y, 55) * 16, ['#ffffff', '#ffe066', '#ff9ec7', '#b9a6ff'][Math.floor(hash2(x, y, 56) * 4)]);
        else if (r2 < 0.075) clover(g, bx + 9 + hash2(x, y, 57) * 14, by + 9 + hash2(x, y, 58) * 14);
        else if (r2 < 0.09) pebble(g, bx + 8 + hash2(x, y, 59) * 16, by + 8 + hash2(x, y, 60) * 16, 1.8 + hash2(x, y, 61) * 1.4, '#9aa39a', '#c9d0c6');
      }
  }
  g.restore();
}

function tuft(g, x, y, v) {
  g.lineCap = 'round';
  g.lineWidth = 1.5;
  g.strokeStyle = v < 0.5 ? '#4e9a35' : '#58a83c';
  g.beginPath();
  g.moveTo(x, y); g.lineTo(x - 3, y - 5);
  g.moveTo(x, y); g.lineTo(x + 0.5, y - 6.5);
  g.moveTo(x, y); g.lineTo(x + 3.5, y - 4.5);
  g.stroke();
  g.strokeStyle = 'rgba(170,235,130,0.75)';
  g.lineWidth = 1;
  g.beginPath(); g.moveTo(x + 0.3, y - 1); g.lineTo(x + 0.6, y - 5.5); g.stroke();
}

function flower(g, x, y, col) {
  g.fillStyle = 'rgba(40,90,30,0.35)';
  g.beginPath(); g.ellipse(x + 0.5, y + 2.2, 3, 1.4, 0, 0, Math.PI * 2); g.fill();
  g.fillStyle = col;
  for (let k = 0; k < 4; k++) { const a = (k / 4) * Math.PI * 2 + 0.4; g.beginPath(); g.arc(x + Math.cos(a) * 2, y + Math.sin(a) * 2, 1.7, 0, Math.PI * 2); g.fill(); }
  g.fillStyle = '#ffb347';
  g.beginPath(); g.arc(x, y, 1.2, 0, Math.PI * 2); g.fill();
}

function clover(g, x, y) {
  g.fillStyle = '#7ccf5c';
  for (const [dx, dy] of [[0, 0], [3, 1], [1.5, 3], [-2.5, 2.2]]) { g.beginPath(); g.arc(x + dx, y + dy, 1.9, 0, Math.PI * 2); g.fill(); }
}

function pebble(g, x, y, r, dark, light) {
  g.fillStyle = 'rgba(0,0,0,0.18)';
  g.beginPath(); g.ellipse(x + 0.6, y + 0.9, r, r * 0.7, 0, 0, Math.PI * 2); g.fill();
  g.fillStyle = dark;
  g.beginPath(); g.ellipse(x, y, r, r * 0.75, 0, 0, Math.PI * 2); g.fill();
  g.fillStyle = light;
  g.beginPath(); g.ellipse(x - r * 0.3, y - r * 0.25, r * 0.45, r * 0.3, 0, 0, Math.PI * 2); g.fill();
}

function hexA(hex, a) {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${n >> 16},${(n >> 8) & 255},${n & 255},${a})`;
}
