import { TILE_SIZE } from '../constants/index.js';
import { THEMES } from './themes.js';

/**
 * Ponds lie flat on the ground: you walk right through them. Ice and clean water do nothing to you. In the swamp
 * you get stuck in the mud, and in the Burning Lands they are lakes of lava (`pond` in THEMES). The server, the
 * prediction of your own steps and the picture on the screen all use the same outline.
 */
export const PONDS = {
  bog: { slow: 0.66 }, // so fast you are in it, and so are the zombies, except for those who live there
  lava: { every: 0.5, dmg: 8, zombies: 0.03 }, // every so many seconds: damage to you, and a share of its health to a zombie
};
/** On fire (a Cinder's hit, lava): this much damage every so often, for this long. A dash puts it out. */
export const BURN = Object.freeze({ seconds: 3.5, every: 0.5, dmg: 2.4 });

/** The same random number (0..1) for the same place, everywhere. */
export function hash2(x, y, salt = 0) {
  let h = Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263) + Math.imul(salt | 0, 1442695041);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

/** How far the shore of a pond is from its middle in the direction `t` (in a world 1.3 times as high as it looks). */
export function shoreAt(p, t) {
  const a = hash2(p.x, p.y, 70) * Math.PI * 2, b = hash2(p.x, p.y, 71) * Math.PI * 2;
  return p.r * (1 + 0.09 * Math.sin(2 * t + a) + 0.06 * Math.sin(3 * t + b) + 0.035 * Math.sin(5 * t + a * 2));
}

/** 0 in the middle of a pond, 1 on its shore, more outside. */
export function pondDepth(p, x, y) {
  const dx = x - p.x, dy = (y - p.y) * 1.3;
  return Math.hypot(dx, dy) / shoreAt(p, Math.atan2(dy, dx));
}

const CELL = 640, nearby = new WeakMap(); // a map's ponds -> which of them are in reach of every square of this size
function pondsBy(ponds, x, y) {
  let at = nearby.get(ponds);
  if (!at || at.n !== ponds.length) {
    nearby.set(ponds, (at = { n: ponds.length, cells: new Map() }));
    for (const p of ponds) {
      const r = p.r * 2; // (as far out as anybody asks for: `edge`)
      for (let cy = Math.floor((p.y - r) / CELL); cy <= Math.floor((p.y + r) / CELL); cy++)
        for (let cx = Math.floor((p.x - r) / CELL); cx <= Math.floor((p.x + r) / CELL); cx++) {
          const k = cy * 4096 + cx, l = at.cells.get(k);
          if (l) l.push(p); else at.cells.set(k, [p]);
        }
    }
  }
  return at.cells.get(Math.floor(y / CELL) * 4096 + Math.floor(x / CELL));
}

/** The pond of this map that x, y is in, or null (`edge`: more than 1 counts the ground around it, too, 1.6 at most). */
export function pondAt(map, x, y, edge = 1) {
  if (!map.ponds?.length) return null;
  for (const p of pondsBy(map.ponds, x, y) ?? []) {
    const r = p.r * 1.2 * edge;
    if (Math.abs(x - p.x) < r && Math.abs(y - p.y) < r && pondDepth(p, x, y) < edge) return p;
  }
  return null;
}

/** What the ponds of this map do ('bog', 'lava'), or null. */
export const pondKind = (map) => (map.ponds?.length ? THEMES[map.theme]?.pond ?? null : null);
/** How fast you walk on this map, by the place (for CollisionWorld), or null: everywhere the same. */
export const wadeOf = (map) => (pondKind(map) === 'bog' ? (x, y) => (pondAt(map, x, y) ? PONDS.bog.slow : 1) : null);

/** Does a pond reach into this piece of ground? (Its point closest to the middle of the pond tells.) */
const touches = (p, x0, y0, x1, y1) => pondDepth(p, Math.max(x0, Math.min(p.x, x1)), Math.max(y0, Math.min(p.y, y1))) < 1;
/** Would a building on this ground stand in lava? */
export const inLava = (map, x0, y0, x1, y1) => pondKind(map) === 'lava' && map.ponds.some((p) => touches(p, x0, y0, x1, y1));

/**
 * Which tiles of the map lie in a pond that does something, or null when there is none. By their middle, or, with `pad`,
 * every tile that comes as close to one as that.
 */
export function pondTiles(map, pad = null) {
  if (!pondKind(map)) return null;
  const N = map.n, T = TILE_SIZE, out = new Uint8Array(N * N), at = (v) => Math.max(0, Math.min(N - 1, Math.floor(v / T))), more = pad ?? 0;
  for (const p of map.ponds) {
    const w = p.r * 1.2 + more, h = p.r + more;
    for (let ty = at(p.y - h); ty <= at(p.y + h); ty++) {
      for (let tx = at(p.x - w); tx <= at(p.x + w); tx++) {
        const x = tx * T, y = ty * T;
        if (pad === null ? pondDepth(p, x + T / 2, y + T / 2) < 1 : touches(p, x - pad, y - pad, x + T + pad, y + T + pad)) out[ty * N + tx] = 1;
      }
    }
  }
  return out;
}
