import { TILE_SIZE, MAP_TILES, WORLD_SIZE } from '../constants/index.js';
import { createRng } from './rng.js';

/**
 * Deterministic world generator. Given a seed it always produces the same terrain and
 * the same set of static objects, so the server only needs to send the seed.
 *
 * Object kinds:
 *   solid circles : tree, rock, iron, gold, nest
 *   solid rects   : ruin, hwall           (x,y = centre, w,h)
 *   walk-through  : house (floor + roof art; its walls are separate `hwall` rects with door gaps),
 *                   bush (decor), crate   (crates and cupboards you can search for loot)
 *
 * Layout intent:
 *   - Centre of the map is an open, dirt-ringed building area (cooperative base).
 *   - Six open "spawn zones" sit on a ring around the centre (competitive bases).
 *   - Dirt roads connect the centre to every spawn zone and to every zombie nest.
 *   - Forests/rock fields cluster between the zones; houses/ruins/nests live in the
 *     outer, dangerous band. Roads and zones are always kept free of solid obstacles.
 */

export const TERRAIN = { GRASS: 0, DIRT: 1 };

export const OBJECT_RADIUS = { tree: 14, rock: 16, iron: 16, gold: 16, nest: 30, bush: 14, crate: 12 };
export const OBJECT_SIZE = { ruin: [128, 64] };
/** True when (x, y) is inside a house's walls (houses carry their tile rect). */
export function insideHouse(h, x, y) {
  if (!h) return false;
  const T = TILE_SIZE;
  return x > h.tx * T && x < (h.tx + h.tw) * T && y > h.ty * T && y < (h.ty + h.th) * T;
}

export const SOLID_KINDS = new Set(['tree', 'rock', 'iron', 'gold', 'nest', 'ruin', 'hwall']);
/** Objects you walk over (they never block movement); crates can still be searched. */
export const DECOR_KINDS = new Set(['bush', 'crate']);
/** Crate looks: 0 wooden crate (outdoors), 1 cupboard, 2 fridge (indoors). */
export const CRATE_LOOKS = ['Crate', 'Cupboard', 'Fridge'];

const CENTER = WORLD_SIZE / 2;
const S = WORLD_SIZE / 2560; // the layout was designed for a 2560 map; distances scale with the map
const BASE_ZONE_RADIUS = 220; // free area around the map centre
const SPAWN_RING_RADIUS = Math.round(880 * S);
const SPAWN_ZONE_RADIUS = 170;
const EDGE_MARGIN = 48;
const OUTER = Math.round(1200 * S); // outer edge of the playable band

function rectCircleOverlap(rx, ry, rw, rh, cx, cy, cr) {
  const nx = Math.max(rx - rw / 2, Math.min(cx, rx + rw / 2));
  const ny = Math.max(ry - rh / 2, Math.min(cy, ry + rh / 2));
  const dx = cx - nx, dy = cy - ny;
  return dx * dx + dy * dy < cr * cr;
}

export function generateMap(seed) {
  const rng = createRng(seed);
  const tiles = new Uint8Array(MAP_TILES * MAP_TILES); // TERRAIN values

  // ---- zones ------------------------------------------------------------
  const spawnZones = [];
  const ringPhase = rng.next() * Math.PI * 2;
  for (let i = 0; i < 6; i++) {
    const a = ringPhase + (i * Math.PI * 2) / 6;
    const x = Math.round(CENTER + Math.cos(a) * SPAWN_RING_RADIUS);
    const y = Math.round(CENTER + Math.sin(a) * SPAWN_RING_RADIUS);
    spawnZones.push({ index: i, x, y, radius: SPAWN_ZONE_RADIUS });
  }
  const baseZone = { x: CENTER, y: CENTER, radius: BASE_ZONE_RADIUS };

  const nests = [];
  const nestCount = 6;
  const nestPhase = ringPhase + Math.PI / 6 + rng.next() * 0.2; // between spawn zones
  for (let i = 0; i < nestCount; i++) {
    const a = nestPhase + (i * Math.PI * 2) / nestCount + Math.PI / 4;
    const r = 1050 * S + rng.next() * 80;
    nests.push({ x: Math.round(CENTER + Math.cos(a) * r), y: Math.round(CENTER + Math.sin(a) * r) });
  }

  // ---- dirt roads ------------------------------------------------------
  const paintDisc = (cx, cy, r) => {
    const t0x = Math.max(0, Math.floor((cx - r) / TILE_SIZE));
    const t1x = Math.min(MAP_TILES - 1, Math.floor((cx + r) / TILE_SIZE));
    const t0y = Math.max(0, Math.floor((cy - r) / TILE_SIZE));
    const t1y = Math.min(MAP_TILES - 1, Math.floor((cy + r) / TILE_SIZE));
    for (let ty = t0y; ty <= t1y; ty++)
      for (let tx = t0x; tx <= t1x; tx++) {
        const dx = tx * TILE_SIZE + TILE_SIZE / 2 - cx, dy = ty * TILE_SIZE + TILE_SIZE / 2 - cy;
        if (dx * dx + dy * dy <= r * r) tiles[ty * MAP_TILES + tx] = TERRAIN.DIRT;
      }
  };
  const roads = []; // polyline samples, used to keep roads obstacle-free
  const paintRoad = (x0, y0, x1, y1) => {
    const len = Math.hypot(x1 - x0, y1 - y0);
    const steps = Math.ceil(len / 16);
    const wob = rng.range(0, Math.PI * 2);
    for (let s = 0; s <= steps; s++) {
      const t = s / steps;
      const bend = Math.sin(t * Math.PI) * 40 * Math.sin(wob + t * 4);
      const nx = -(y1 - y0) / len, ny = (x1 - x0) / len;
      const x = x0 + (x1 - x0) * t + nx * bend;
      const y = y0 + (y1 - y0) * t + ny * bend;
      paintDisc(x, y, 34);
      if (s % 2 === 0) roads.push({ x, y });
    }
  };
  for (const z of spawnZones) paintRoad(CENTER, CENTER, z.x, z.y);
  for (const n of nests) paintRoad(CENTER, CENTER, n.x, n.y);
  paintDisc(CENTER, CENTER, BASE_ZONE_RADIUS * 0.55); // plaza around the coop objective
  for (const z of spawnZones) paintDisc(z.x, z.y, z.radius * 0.5);

  // ---- placement helpers -----------------------------------------------
  const objects = [];
  const grid = new Map(); // coarse hash for spacing checks
  const CELL = 64;
  const cellKey = (cx, cy) => cx * 4096 + cy;
  const addToGrid = (o) => {
    const k = cellKey(Math.floor(o.x / CELL), Math.floor(o.y / CELL));
    let b = grid.get(k);
    if (!b) grid.set(k, (b = []));
    b.push(o);
  };
  const extent = (o) => (o.w ? Math.hypot(o.w, o.h) / 2 : o.r);

  const nearRoad = (x, y, margin) => {
    // roads were sampled every 32 units; check against tile paint instead (cheap & exact)
    const tx = Math.floor(x / TILE_SIZE), ty = Math.floor(y / TILE_SIZE);
    const m = Math.ceil(margin / TILE_SIZE);
    for (let j = -m; j <= m; j++)
      for (let i = -m; i <= m; i++) {
        const X = tx + i, Y = ty + j;
        if (X >= 0 && Y >= 0 && X < MAP_TILES && Y < MAP_TILES && tiles[Y * MAP_TILES + X] === TERRAIN.DIRT) return true;
      }
    return false;
  };
  const inKeepClear = (x, y, ext) => {
    if (Math.hypot(x - CENTER, y - CENTER) < BASE_ZONE_RADIUS + ext) return true;
    for (const z of spawnZones) if (Math.hypot(x - z.x, y - z.y) < z.radius + ext) return true;
    return false;
  };
  const overlapsExisting = (cand, gap) => {
    const e = extent(cand) + 64;
    const cx0 = Math.floor((cand.x - e) / CELL), cx1 = Math.floor((cand.x + e) / CELL);
    const cy0 = Math.floor((cand.y - e) / CELL), cy1 = Math.floor((cand.y + e) / CELL);
    for (let cy = cy0; cy <= cy1; cy++)
      for (let cx = cx0; cx <= cx1; cx++) {
        const b = grid.get(cellKey(cx, cy));
        if (!b) continue;
        for (const o of b) {
          if (Math.hypot(o.x - cand.x, o.y - cand.y) < extent(o) + extent(cand) + gap) return true;
        }
      }
    return false;
  };
  const tryPlace = (kind, x, y, gap, opts = {}) => {
    x = Math.round(x);
    y = Math.round(y);
    const o = { id: objects.length, kind, x, y };
    if (OBJECT_SIZE[kind]) {
      const rot = opts.rot ?? 0;
      const [w, h] = OBJECT_SIZE[kind];
      o.w = rot ? h : w;
      o.h = rot ? w : h;
    } else o.r = OBJECT_RADIUS[kind];
    const ext = extent(o);
    if (x < EDGE_MARGIN + ext || y < EDGE_MARGIN + ext || x > WORLD_SIZE - EDGE_MARGIN - ext || y > WORLD_SIZE - EDGE_MARGIN - ext) return null;
    if (inKeepClear(x, y, ext + 12)) return null;
    for (const h of houses) if (x > h.tx * TILE_SIZE - ext - 10 && x < (h.tx + h.tw) * TILE_SIZE + ext + 10 && y > h.ty * TILE_SIZE - ext - 10 && y < (h.ty + h.th) * TILE_SIZE + ext + 10) return null; // nothing grows inside or on a house
    // Keep roads free of solid obstacles so navigation never gets frustrating.
    if (SOLID_KINDS.has(kind) && nearRoad(x, y, ext + 6)) return null;
    if (overlapsExisting(o, gap)) return null;
    if (opts.variant !== undefined) o.variant = opts.variant;
    objects.push(o);
    addToGrid(o);
    return o;
  };

  // Zombie nests first (big, rare).
  for (const n of nests) {
    // nests may sit on their own road end: allowed, but keep them clear of zones
    const o = { id: objects.length, kind: 'nest', x: n.x, y: n.y, r: OBJECT_RADIUS.nest };
    objects.push(o);
    addToGrid(o);
  }

  // Buildings in the outer / middle band.
  const placeBand = (kind, count, minR, maxR, gap) => {
    let placed = 0, tries = 0;
    while (placed < count && tries++ < count * 60) {
      const a = rng.next() * Math.PI * 2;
      const r = rng.range(minR, maxR);
      const rot = rng.chance(0.5) ? 1 : 0;
      if (tryPlace(kind, CENTER + Math.cos(a) * r, CENTER + Math.sin(a) * r, gap, { rot, variant: kind === 'crate' ? 0 : rng.int(0, 2) })) placed++;
    }
  };
  // Houses: tile-aligned so their 1-tile-thick walls line up with the navigation grid. Each has a
  // door in the front wall (sometimes a side door too) and cupboards / fridges inside.
  const houses = [];
  const placeHouse = () => {
    const W = rng.int(6, 7), H = rng.int(5, 6);
    const a = rng.next() * Math.PI * 2, r = rng.range(460, OUTER - 60);
    const tx = Math.floor((CENTER + Math.cos(a) * r) / TILE_SIZE - W / 2), ty = Math.floor((CENTER + Math.sin(a) * r) / TILE_SIZE - H / 2);
    if (tx < 2 || ty < 2 || tx + W > MAP_TILES - 2 || ty + H > MAP_TILES - 2) return false;
    const x = (tx + W / 2) * TILE_SIZE, y = (ty + H / 2) * TILE_SIZE, w = W * TILE_SIZE, h = H * TILE_SIZE;
    const cand = { kind: 'house', x, y, w, h };
    if (inKeepClear(x, y, extent(cand) + 12) || nearRoad(x, y, extent(cand) + 10) || overlapsExisting(cand, 70)) return false;
    const house = { id: objects.length, kind: 'house', x, y, w, h, tx, ty, tw: W, th: H, variant: rng.int(0, 2) };
    objects.push(house);
    addToGrid(house);
    const T = TILE_SIZE;
    const wall = (x0, y0, tw, th) => { // in tiles
      if (tw <= 0 || th <= 0) return;
      const o = { id: objects.length, kind: 'hwall', x: (x0 + tw / 2) * T, y: (y0 + th / 2) * T, w: tw * T, h: th * T, house: house.id };
      objects.push(o);
    };
    const door = tx + Math.floor((W - 2) / 2); // 2-tile front door
    wall(tx, ty, W, 1); // back wall
    wall(tx, ty + H - 1, door - tx, 1); // front wall, left of the door
    wall(door + 2, ty + H - 1, tx + W - door - 2, 1); // front wall, right of the door
    const side = rng.chance(0.5) ? (rng.chance(0.5) ? 'w' : 'e') : null; // optional side door
    for (const sx of [tx, tx + W - 1]) {
      const here = (sx === tx ? 'w' : 'e') === side;
      if (!here) wall(sx, ty + 1, 1, H - 2);
      else { // gap of 2 tiles in the middle of the side wall (or as much wall as is left)
        const gap = ty + 1 + Math.floor((H - 2 - 2) / 2);
        wall(sx, ty + 1, 1, gap - ty - 1);
        wall(sx, gap + 2, 1, ty + H - 1 - gap - 2);
      }
    }
    house.doors = side ? ['s', side] : ['s'];
    // furniture to search, along the back wall and in a corner
    const ix0 = (tx + 1) * T, iy0 = (ty + 1) * T, iw = (W - 2) * T;
    const spots = [[ix0 + 18, iy0 + 16, 1], [ix0 + iw - 18, iy0 + 16, 2]];
    if (rng.chance(0.6)) spots.push([ix0 + iw / 2, iy0 + 16, 1]);
    for (const [cx, cy, look] of spots) objects.push({ id: objects.length, kind: 'crate', x: Math.round(cx), y: Math.round(cy), r: OBJECT_RADIUS.crate, variant: look, house: house.id });
    houses.push(house);
    return true;
  };
  for (let n = 0, tries = 0; n < 16 && tries < 600; tries++) if (placeHouse()) n++;
  placeBand('ruin', 12, 700 * S, OUTER, 60);

  // Clustered resources: forests, rock fields, iron veins.
  const cluster = (kind, clusters, perCluster, spread, minR, maxR, gap) => {
    for (let c = 0; c < clusters; c++) {
      const a = rng.next() * Math.PI * 2;
      const r = rng.range(minR, maxR);
      const ox = CENTER + Math.cos(a) * r, oy = CENTER + Math.sin(a) * r;
      for (let i = 0; i < perCluster; i++) {
        const aa = rng.next() * Math.PI * 2;
        const rr = Math.sqrt(rng.next()) * spread;
        tryPlace(kind, ox + Math.cos(aa) * rr, oy + Math.sin(aa) * rr, gap, { variant: rng.int(0, 2) });
      }
    }
  };
  // Wood is everywhere, stone is common, steel is out in the wilds and gold is rare and far away.
  cluster('tree', 44, 16, 150, 300, OUTER, 10);
  cluster('rock', 22, 7, 90, 330, OUTER, 8);
  cluster('iron', 12, 3, 70, 700, OUTER, 10);
  cluster('gold', 6, 2, 40, 1000, OUTER + 40, 14);
  // Scattered singles so open ground isn't barren.
  for (let i = 0; i < 170; i++) tryPlace('tree', rng.range(0, WORLD_SIZE), rng.range(0, WORLD_SIZE), 24, { variant: rng.int(0, 2) });
  for (let i = 0; i < 60; i++) tryPlace('rock', rng.range(0, WORLD_SIZE), rng.range(0, WORLD_SIZE), 24, { variant: rng.int(0, 2) });
  // Decor (walk-through) and wooden crates to search.
  for (let i = 0; i < 300; i++) tryPlace('bush', rng.range(0, WORLD_SIZE), rng.range(0, WORLD_SIZE), 6, { variant: rng.int(0, 2) });
  placeBand('crate', 34, 380, OUTER, 90);
  for (const o of objects) if (o.kind === 'crate' && o.variant === undefined) o.variant = 0;

  return {
    seed: seed >>> 0,
    size: WORLD_SIZE,
    tiles,
    objects,
    baseZone,
    spawnZones,
    nests,
    houses,
  };
}

/** Cheap checksum so the client can verify that it generated the same world as the server. */
export function mapChecksum(map) {
  let h = 2166136261 >>> 0;
  const mix = (n) => {
    h ^= n | 0;
    h = Math.imul(h, 16777619) >>> 0;
  };
  for (let i = 0; i < map.tiles.length; i++) mix(map.tiles[i]);
  for (const o of map.objects) {
    mix(o.x);
    mix(o.y);
    mix(o.kind.charCodeAt(0));
    mix((o.w ?? o.r) | 0);
  }
  return h >>> 0;
}

export function isRectBlockedByTerrain() { return false; } // reserved for water/cliffs later
export { rectCircleOverlap };
