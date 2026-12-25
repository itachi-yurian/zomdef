import { ByPlace, TERRAIN, TILE_SIZE as T } from '@zd/shared';
import { worldOf } from '../core/art/worlds.js';

const SQUARE = 1200; // units: so much land is painted at once
const KEEP = 20; // squares in memory (nine are in view at the most)
const K = 0.18; // the numbers below are pixels at this many pixels per unit
const REACH = 150; // what stands this close to a square may show on it
const TAU = Math.PI * 2;
const ROOFS = ['#6f97cf', '#d9694a', '#d9b063']; // the three houses, as their roofs look
const WRECKS = ['#d9d2bd', '#d86250', '#5b8fcb'];
const SHOWN = new Set(['tree', 'rock', 'iron', 'gold', 'house', 'wreck', 'ruin', 'fence', 'nest']);

/**
 * The land on the small map, as a little cartoon: roads, round trees, roofs, everything with a dark rim. It is painted
 * square by square, each when it comes into view for the first time.
 */
export class MiniGround {
  /** `scale`: pixels of the small map for one unit. */
  constructor(map, scale) {
    this.map = map;
    this.scale = scale;
    this.px = Math.round(SQUARE * scale);
    this.squares = new Map(); // key -> canvas, the one not used for the longest time first
    this.things = new ByPlace(400);
    for (const o of map.objects) if (SHOWN.has(o.kind)) this.things.add(o);
  }

  /** Draws `size` units of land on each side, with (ox, oy) in the upper left corner. */
  draw(g, ox, oy, size) {
    const left = Math.round(ox * this.scale), top = Math.round(oy * this.scale), last = Math.ceil(this.map.size / SQUARE) - 1;
    for (let y = Math.max(0, Math.floor(oy / SQUARE)); y <= Math.min(last, Math.floor((oy + size) / SQUARE)); y++)
      for (let x = Math.max(0, Math.floor(ox / SQUARE)); x <= Math.min(last, Math.floor((ox + size) / SQUARE)); x++) g.drawImage(this._square(x, y), x * this.px - left, y * this.px - top);
  }

  _square(x, y) {
    const key = y * 64 + x;
    let c = this.squares.get(key);
    if (c) this.squares.delete(key);
    else {
      if (this.squares.size >= KEEP) { const [k, old] = this.squares.entries().next().value; this.squares.delete(k); c = old; } else { c = document.createElement('canvas'); c.width = c.height = this.px; }
      this._paint(c.getContext('2d'), x, y);
    }
    this.squares.set(key, c);
    return c;
  }

  _paint(g, cx, cy) {
    const { map, scale } = this, k = K, M = worldOf(map.theme).map, INK = M.ink, x0 = cx * SQUARE, y0 = cy * SQUARE;
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.fillStyle = M.ground; g.fillRect(0, 0, this.px, this.px);
    g.setTransform(scale / K, 0, 0, scale / K, -cx * this.px, -cy * this.px);
    const dots = (list, r, color, dy = 0) => { g.fillStyle = color; g.beginPath(); for (const o of list) { g.moveTo(o.x * k + r, o.y * k + dy); g.arc(o.x * k, o.y * k + dy, r, 0, TAU); } g.fill(); };
    const roads = [], by = {}, to = (v) => Math.min(map.n - 1, Math.floor(v / T) + 2), from = (v) => Math.max(0, Math.floor(v / T) - 2);
    for (let y = from(y0); y <= to(y0 + SQUARE); y++) for (let x = from(x0); x <= to(x0 + SQUARE); x++) if (map.tiles[y * map.n + x] === TERRAIN.DIRT) roads.push({ x: (x + 0.5) * T, y: (y + 0.5) * T });
    for (const o of this.things.within(x0 - REACH, y0 - REACH, x0 + SQUARE + REACH, y0 + SQUARE + REACH)) (by[o.kind] ??= []).push(o);
    if (map.streets) for (const [grow, color] of [[1.4, M.rim], [0, M.road]]) { g.fillStyle = color; for (const o of roads) g.fillRect((o.x - T / 2) * k - grow, (o.y - T / 2) * k - grow, T * k + grow * 2 + 0.2, T * k + grow * 2 + 0.2); }
    else { dots(roads, 24 * k + 0.9, M.rim); dots(roads, 24 * k, M.road); }
    const l = map.heli && Math.hypot(map.landing.x - x0 - SQUARE / 2, map.landing.y - y0 - SQUARE / 2) < map.landing.gas + SQUARE ? map.landing : null; // where the helicopter lands
    const ponds = (map.ponds ?? []).filter((p) => p.x + p.r + 20 > x0 && p.x - p.r - 20 < x0 + SQUARE && p.y + p.r + 20 > y0 && p.y - p.r - 20 < y0 + SQUARE);
    for (const p of ponds) for (const [grow, color] of [[1.3, M.shore], [0, M.pond]]) { g.fillStyle = color; g.beginPath(); g.ellipse(p.x * k, p.y * k, p.r * k + grow, (p.r * k) / 1.3 + grow, 0, 0, TAU); g.fill(); }
    const box = (o, w, h, fill, rim = INK) => { g.fillStyle = rim; g.fillRect((o.x - w / 2) * k - 1, (o.y - h / 2) * k - 1, w * k + 2, h * k + 2); g.fillStyle = fill; g.fillRect((o.x - w / 2) * k, (o.y - h / 2) * k, w * k, h * k); };
    for (const o of by.ruin ?? []) box(o, o.w, o.h, '#b9b5a6', '#55564f');
    for (const o of by.fence ?? []) { g.fillStyle = '#7a5a3a'; g.fillRect((o.x - (o.w ?? 32) / 2) * k, (o.y - (o.h ?? 32) / 2) * k, Math.max(1.5, (o.w ?? 32) * k), Math.max(1.5, (o.h ?? 32) * k)); }
    for (const [kind, color] of [['rock', '#b3bcc6'], ['iron', '#ff9d4d'], ['gold', '#ffd34d']]) { dots(by[kind] ?? [], 3.3, '#3c4a4a'); dots(by[kind] ?? [], 2.3, color); }
    for (const o of by.wreck ?? []) box(o, o.w ?? 60, o.h ?? 34, WRECKS[o.variant ?? 0]);
    for (const o of by.house ?? []) {
      box(o, o.w, o.h, (M.roofs ?? ROOFS)[o.variant ?? 0]);
      g.fillStyle = 'rgba(255,255,255,0.28)'; g.fillRect((o.x - o.w / 2) * k, (o.y - o.h / 2) * k, o.w * k, (o.h * k) / 2.6); // the lit half of the roof
    }
    dots(by.nest ?? [], 6.2, '#2a1c40'); dots(by.nest ?? [], 5, '#8d5fc4'); dots(by.nest ?? [], 2.4, '#b8f04c');
    const trees = by.tree ?? [];
    dots(trees, 4.4, INK, 0.5); dots(trees, 3.5, M.tree); dots(trees, 1.6, M.top, -1.1);
    if (!l) return;
    const at = (r, color, w = 0) => { g.beginPath(); g.arc(l.x * k, l.y * k, r * k, 0, TAU); if (w) { g.lineWidth = w; g.strokeStyle = color; g.stroke(); } else { g.fillStyle = color; g.fill(); } };
    g.fillStyle = 'rgba(190,220,50,0.42)'; g.beginPath(); g.arc(l.x * k, l.y * k, l.gas * k, 0, TAU); g.arc(l.x * k, l.y * k, l.clear * k, 0, TAU, true); g.fill(); // the gas
    at(l.gas, 'rgba(74,92,16,0.75)', 1.6); at(l.clear, 'rgba(74,92,16,0.6)', 1.2);
    at(l.pad + 9, INK); at(l.pad, '#a4adb8'); at(l.pad * 0.62, '#ffffff', 1.6);
  }
}
