import { TILE_SIZE, MAP_TILES, WORLD_SIZE } from '../constants/index.js';
import { createRng } from './rng.js';

/**
 * Deterministic world generator. Given a seed it always produces the same terrain and
 * the same set of static objects, so the server only needs to send the seed.
 *
 * Object kinds:
 *   solid circles : tree, rock, iron, gold, nest
 *   solid rects   : ruin, hwall           (x,y = centre, w,h)
 *   solid rects   : wreck (abandoned car: search it for parts), fence (arena walls)
 *   walk-through  : house (floor + roof art; its walls are separate `hwall` rects with door gaps),
 *                   bush (decor), crate   (cupboards and fridges inside houses you can search for loot)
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
export const OBJECT_SIZE = { ruin: [128, 64], wreck: [76, 40] };
/** Wreck looks: 0 car, 1 van, 2 pickup. */
export const WRECK_LOOKS = ['Wrecked car', 'Wrecked van', 'Wrecked pickup'];
/** True when (x, y) is inside a house's walls (houses carry their tile rect). */
export function insideHouse(h, x, y) {
  if (!h) return false;
  const T = TILE_SIZE;
  return x > h.tx * T && x < (h.tx + h.tw) * T && y > h.ty * T && y < (h.ty + h.th) * T;
}

export const SOLID_KINDS = new Set(['tree', 'rock', 'iron', 'gold', 'nest', 'ruin', 'hwall', 'wreck', 'fence']);
/** Things you can search with `use` (personal loot that refills). */
export const SEARCH_KINDS = new Set(['crate', 'wreck']);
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

/** Distance from (x, y) to the edge of a searchable object (wrecks are rects). */
export function searchDist(o, x, y) {
  if (o.w) {
    const nx = Math.max(o.x - o.w / 2, Math.min(x, o.x + o.w / 2)), ny = Math.max(o.y - o.h / 2, Math.min(y, o.y + o.h / 2));
    return Math.hypot(x - nx, y - ny) + 12;
  }
  return Math.hypot(o.x - x, o.y - y);
}

/** Bomb Defusal gets a compact arena; every other mode the open world. */
export function generateMap(seed, mode = null) {
  return mode === 'bomb' ? generateArena(seed) : generateWorld(seed);
}

function generateWorld(seed) {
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
    if (SOLID_KINDS.has(kind) && nearRoad(x, y, opts.roadGap ?? ext + 6)) return null;
    if (overlapsExisting(o, gap)) return null;
    if (opts.variant !== undefined) o.variant = opts.variant;
    if (opts.rot) o.rot = 1;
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
  const placeHouse = (near = null) => {
    const W = rng.int(6, 7), H = rng.int(5, 6);
    let px, py;
    if (near) { const a = rng.next() * Math.PI * 2, r = rng.range(120, 330); px = near.x + Math.cos(a) * r; py = near.y + Math.sin(a) * r; }
    else { const a = rng.next() * Math.PI * 2, r = rng.range(460, OUTER - 60); px = CENTER + Math.cos(a) * r; py = CENTER + Math.sin(a) * r; }
    const tx = Math.floor(px / TILE_SIZE - W / 2), ty = Math.floor(py / TILE_SIZE - H / 2);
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
  // Two small abandoned towns (a cluster of houses round a dirt square, with cars left in the street)...
  const towns = [];
  const townPhase = rng.next() * Math.PI * 2;
  for (let t = 0; t < 2; t++) {
    const a = townPhase + t * Math.PI + rng.range(-0.4, 0.4), r = OUTER * rng.range(0.62, 0.75);
    const town = { x: Math.round(CENTER + Math.cos(a) * r), y: Math.round(CENTER + Math.sin(a) * r) };
    paintDisc(town.x, town.y, 70);
    paintRoad(CENTER, CENTER, town.x, town.y);
    towns.push(town);
    for (let n = 0, tries = 0; n < 6 && tries < 200; tries++) if (placeHouse(town)) n++;
  }
  // ...and lone houses everywhere else.
  for (let n = 0, tries = 0; n < 24 && tries < 900; tries++) if (placeHouse()) n++;
  placeBand('ruin', 18, 700 * S, OUTER, 60);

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
  cluster('tree', 70, 16, 160, 300, OUTER, 10);
  cluster('rock', 34, 7, 90, 330, OUTER, 8);
  cluster('iron', 18, 3, 70, 700, OUTER, 10);
  cluster('gold', 9, 2, 40, 1000, OUTER + 40, 14);
  // Wrecked cars: most are left by the side of a road, some in town streets and a few out in the wild.
  const wreckAt = (x, y, rot) => tryPlace('wreck', x, y, 30, { rot, variant: rng.int(0, 2), roadGap: 6 });
  let wrecks = 0;
  for (let tries = 0; wrecks < 22 && tries < 400; tries++) {
    const i = rng.int(1, roads.length - 2), a = roads[i - 1], b = roads[i + 1];
    if (Math.hypot(a.x - CENTER, a.y - CENTER) < 420) continue; // not right next to the base
    const dx = b.x - a.x, dy = b.y - a.y, len = Math.hypot(dx, dy) || 1, side = rng.chance(0.5) ? 1 : -1;
    const off = 34 + 28;
    if (wreckAt(roads[i].x - (dy / len) * off * side, roads[i].y + (dx / len) * off * side, Math.abs(dy) > Math.abs(dx) ? 1 : 0)) wrecks++;
  }
  for (const t of towns) for (let k = 0, tries = 0; k < 3 && tries < 60; tries++) if (wreckAt(t.x + rng.range(-90, 90), t.y + rng.range(-90, 90), rng.chance(0.5) ? 1 : 0)) k++;
  for (let k = 0, tries = 0; k < 8 && tries < 200; tries++) {
    const a = rng.next() * Math.PI * 2, r = rng.range(500, OUTER);
    if (tryPlace('wreck', CENTER + Math.cos(a) * r, CENTER + Math.sin(a) * r, 40, { rot: rng.chance(0.5) ? 1 : 0, variant: rng.int(0, 2) })) k++;
  }
  // Scattered singles so open ground isn't barren.
  for (let i = 0; i < 300; i++) tryPlace('tree', rng.range(0, WORLD_SIZE), rng.range(0, WORLD_SIZE), 24, { variant: rng.int(0, 2) });
  for (let i = 0; i < 100; i++) tryPlace('rock', rng.range(0, WORLD_SIZE), rng.range(0, WORLD_SIZE), 24, { variant: rng.int(0, 2) });
  // Decor (walk-through). Loot is only inside houses and in wrecks now.
  for (let i = 0; i < 520; i++) tryPlace('bush', rng.range(0, WORLD_SIZE), rng.range(0, WORLD_SIZE), 6, { variant: rng.int(0, 2) });

  return {
    seed: seed >>> 0,
    size: WORLD_SIZE,
    tiles,
    objects,
    baseZone,
    spawnZones,
    nests,
    houses,
    towns,
    sites: [],
  };
}

/**
 * Bomb Defusal arena: a walled rectangle in the middle of the world. Attackers spawn on the left,
 * defenders on the right; two bomb sites (A top, B bottom) sit on the defenders' half. Two long
 * walls with gaps split it into three lanes; houses, ruins and rocks give cover.
 */
function generateArena(seed) {
  const rng = createRng(seed ^ 0x5bd1e995);
  const tiles = new Uint8Array(MAP_TILES * MAP_TILES);
  const T = TILE_SIZE;
  const AW = 70 * T, AH = 46 * T; // 2240 x 1472
  const x0 = Math.floor((WORLD_SIZE - AW) / 2 / T) * T, y0 = Math.floor((WORLD_SIZE - AH) / 2 / T) * T, x1 = x0 + AW, y1 = y0 + AH;
  const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
  const objects = [];
  const add = (o) => { o.id = objects.length; objects.push(o); return o; };
  const fence = (ax, ay, bx, by) => add({ kind: 'fence', x: (ax + bx) / 2, y: (ay + by) / 2, w: bx - ax, h: by - ay });
  const paint = (px, py, r) => {
    for (let ty = Math.max(0, Math.floor((py - r) / T)); ty <= Math.min(MAP_TILES - 1, Math.floor((py + r) / T)); ty++)
      for (let tx = Math.max(0, Math.floor((px - r) / T)); tx <= Math.min(MAP_TILES - 1, Math.floor((px + r) / T)); tx++)
        if ((tx * T + T / 2 - px) ** 2 + (ty * T + T / 2 - py) ** 2 <= r * r) tiles[ty * MAP_TILES + tx] = TERRAIN.DIRT;
  };
  const path = (ax, ay, bx, by, r = 30) => { const n = Math.ceil(Math.hypot(bx - ax, by - ay) / 16); for (let i = 0; i <= n; i++) paint(ax + ((bx - ax) * i) / n, ay + ((by - ay) * i) / n, r); };

  // outer walls
  fence(x0 - T, y0 - T, x1 + T, y0); fence(x0 - T, y1, x1 + T, y1 + T);
  fence(x0 - T, y0, x0, y1); fence(x1, y0, x1 + T, y1);
  const spawnZones = [{ index: 0, x: x0 + 150, y: cy, radius: 150, side: 't' }, { index: 1, x: x1 - 150, y: cy, radius: 150, side: 'ct' }];
  const laneTop = cy - 250, laneBot = cy + 250;
  const sites = [{ name: 'A', x: Math.round(cx + 420), y: Math.round(y0 + 230), r: 110 }, { name: 'B', x: Math.round(cx + 420), y: Math.round(y1 - 230), r: 110 }];
  // dirt: spawns, lanes, sites
  for (const z of spawnZones) paint(z.x, z.y, 120);
  path(x0 + 150, cy, x1 - 150, cy, 34);
  path(x0 + 150, cy, x0 + 380, y0 + 230); path(x0 + 380, y0 + 230, x1 - 150, y0 + 230);
  path(x0 + 150, cy, x0 + 380, y1 - 230); path(x0 + 380, y1 - 230, x1 - 150, y1 - 230);
  path(x1 - 150, cy, x1 - 150, y0 + 230); path(x1 - 150, cy, x1 - 150, y1 - 230);
  for (const st of sites) paint(st.x, st.y, st.r);
  // lane walls with gaps (each wall is split into pieces around 3 gaps)
  const laneWall = (y) => {
    const a = x0 + 520, b = x1 - 520;
    const gaps = [a + rng.range(140, 260), cx + rng.range(-80, 80), b - rng.range(140, 260)];
    let from = a;
    for (const g of gaps) { if (g - 60 > from) fence(Math.round(from), y - T / 2, Math.round(g - 60), y + T / 2); from = g + 60; }
    if (b > from) fence(Math.round(from), y - T / 2, Math.round(b), y + T / 2);
  };
  laneWall(laneTop); laneWall(laneBot);
  // cover: houses in the side lanes, ruins and rocks everywhere but the spawns, the lane gaps and the dirt paths
  const blocked = (o, pad) => {
    const hw = o.w ? o.w / 2 : o.r, hh = o.h ? o.h / 2 : o.r, ext = Math.hypot(hw, hh);
    if (o.x - hw < x0 + 40 || o.x + hw > x1 - 40 || o.y - hh < y0 + 40 || o.y + hh > y1 - 40) return true;
    for (const z of spawnZones) if (Math.hypot(o.x - z.x, o.y - z.y) < z.radius + ext + 30) return true;
    for (const st of sites) if (o.kind === 'house' && Math.hypot(o.x - st.x, o.y - st.y) < st.r + ext) return true;
    for (const q of objects) {
      if (q.kind === 'hwall' || q.kind === 'crate') continue;
      const qw = q.w ? q.w / 2 : q.r, qh = q.h ? q.h / 2 : q.r;
      if (Math.abs(o.x - q.x) < qw + hw + pad && Math.abs(o.y - q.y) < qh + hh + pad) return true;
    }
    if (o.kind === 'bush') return false;
    for (let ty = Math.floor((o.y - hh) / T); ty <= Math.floor((o.y + hh) / T); ty++) // keep the dirt paths clear
      for (let tx = Math.floor((o.x - hw) / T); tx <= Math.floor((o.x + hw) / T); tx++) if (tiles[ty * MAP_TILES + tx] === TERRAIN.DIRT) return true;
    return false;
  };
  const houses = [];
  const house = (px, py) => {
    const W = 6, H = 5, tx = Math.floor(px / T - W / 2), ty = Math.floor(py / T - H / 2);
    const h = { kind: 'house', x: (tx + W / 2) * T, y: (ty + H / 2) * T, w: W * T, h: H * T, tx, ty, tw: W, th: H, variant: rng.int(0, 2), doors: ['s', 'w'] };
    if (blocked(h, 14)) return false;
    add(h);
    const wall = (ax, ay, tw, th) => add({ kind: 'hwall', x: (ax + tw / 2) * T, y: (ay + th / 2) * T, w: tw * T, h: th * T, house: h.id });
    const door = tx + Math.floor((W - 2) / 2);
    wall(tx, ty, W, 1); wall(tx, ty + H - 1, door - tx, 1); wall(door + 2, ty + H - 1, tx + W - door - 2, 1);
    wall(tx + W - 1, ty + 1, 1, H - 2);
    const gap = ty + 1 + Math.floor((H - 2 - 2) / 2); wall(tx, ty + 1, 1, gap - ty - 1); wall(tx, gap + 2, 1, ty + H - 1 - gap - 2);
    houses.push(h);
    return true;
  };
  const OFFS = [[0, 0], [64, 0], [-64, 0], [0, -32], [0, 32], [128, 0], [-128, 0], [64, -32], [-64, 32], [192, 0], [-192, 0]];
  for (const [hx, hy] of [[cx - 250, y0 + 360], [cx - 250, y1 - 360], [cx + 120, cy - 134], [cx - 480, cy + 134]]) OFFS.some(([ox, oy]) => house(hx + ox, hy + oy));
  const place = (kind, n, sizeOf) => {
    for (let k = 0, tries = 0; k < n && tries < n * 40; tries++) {
      const o = { kind, x: Math.round(rng.range(x0 + 60, x1 - 60)), y: Math.round(rng.range(y0 + 60, y1 - 60)), variant: rng.int(0, 2) };
      Object.assign(o, sizeOf(o));
      if (blocked(o, kind === 'bush' ? 4 : 70)) continue;
      add(o); k++;
    }
  };
  place('ruin', 10, () => (rng.chance(0.5) ? { w: 128, h: 64 } : { w: 64, h: 128 }));
  place('wreck', 6, () => (rng.chance(0.5) ? { w: 76, h: 40 } : { w: 40, h: 76, rot: 1 }));
  place('rock', 22, () => ({ r: OBJECT_RADIUS.rock }));
  place('bush', 40, () => ({ r: OBJECT_RADIUS.bush }));
  // the world outside the fence: a forest you never reach
  const tr = createRng(seed);
  for (let i = 0; i < 420; i++) {
    const x = Math.round(tr.range(40, WORLD_SIZE - 40)), y = Math.round(tr.range(40, WORLD_SIZE - 40));
    if (x > x0 - 70 && x < x1 + 70 && y > y0 - 70 && y < y1 + 70) continue;
    add({ kind: 'tree', x, y, r: OBJECT_RADIUS.tree, variant: tr.int(0, 2) });
  }
  return { seed: seed >>> 0, size: WORLD_SIZE, tiles, objects, baseZone: { x: cx, y: cy, radius: 0 }, spawnZones, nests: [], houses, towns: [], sites, arena: { x0, y0, x1, y1 } };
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
