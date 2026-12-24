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
 *                   bush (decor), crate   (cupboards and fridges inside houses you can search for loot),
 *                   lamp (decor: a light at night; not in the forest)
 *
 * Layout intent:
 *   - Centre of the map is an open, dirt-ringed building area (cooperative base).
 *   - Six open "spawn zones" sit on a ring around the centre (competitive bases).
 *   - Dirt roads connect the centre to every spawn zone and to every zombie nest.
 *   - Forests/rock fields cluster between the zones; houses/ruins/nests live in the
 *     outer, dangerous band. Roads and zones are always kept free of solid obstacles.
 *
 * The other worlds (themes.js) use the same zones and nests with a mix of their own (LAYOUTS). The city has a
 * grid of straight streets with blocks of houses, parks, ruins and car parks in between. There, trees also carry
 * `k`: which of the world's three kinds of tree it is.
 */

export const TERRAIN = { GRASS: 0, DIRT: 1 };

export const OBJECT_RADIUS = { tree: 14, rock: 16, iron: 16, gold: 16, nest: 30, bush: 14, crate: 12, lamp: 6 };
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
export const DECOR_KINDS = new Set(['bush', 'crate', 'lamp']);
/** Crate looks: 0 wooden crate (outdoors), 1 cupboard, 2 fridge (indoors). */
export const CRATE_LOOKS = ['Crate', 'Cupboard', 'Fridge'];

const CENTER = WORLD_SIZE / 2;
const S = WORLD_SIZE / 2560; // the layout was designed for a 2560 map; distances scale with the map
const BASE_ZONE_RADIUS = 220; // free area around the map centre
const SPAWN_RING_RADIUS = Math.round(880 * S);
const SPAWN_ZONE_RADIUS = 170;
const EDGE_MARGIN = 48;
const OUTER = Math.round(1200 * S); // outer edge of the playable band

/**
 * What stands where. trees, rocks: [clusters, how many in each, how wide]; singles: [trees, rocks] all over the map;
 * parked: wrecks beside the roads, wild: wrecks out in the open; kinds: how often each kind of tree makes a cluster;
 * ponds: how many (n), how big (r), trees round each (trees) and standing in it (wet), how far apart (gap). They are flat:
 * you wade through them, see ponds.js.
 */
const LAYOUTS = {
  forest: { houses: 24, ruins: 18, trees: [70, 16, 160], rocks: [34, 7, 90], singles: [300, 100], parked: 22, wild: 8, bushes: 520 },
  snow: { houses: 24, ruins: 16, trees: [84, 18, 165], rocks: [32, 7, 90], singles: [340, 110], parked: 20, wild: 8, bushes: 360, lamps: 54, kinds: [0.62, 0.24, 0.14], ponds: { n: 9, r: [70, 130] } },
  desert: { houses: 24, ruins: 34, trees: [58, 11, 190], rocks: [46, 8, 110], singles: [240, 150], parked: 18, wild: 14, bushes: 560, lamps: 40, kinds: [0.74, 0, 0.26], ponds: { n: 7, r: [62, 96], trees: 13 } },
  city: { houses: 0, ruins: 0, trees: [26, 9, 110], rocks: [44, 6, 100], singles: [330, 130], parked: 46, wild: 10, bushes: 380, lamps: 0, kinds: [0.45, 0.35, 0.2], streets: true },
  swamp: { houses: 22, ruins: 18, trees: [84, 14, 170], rocks: [28, 6, 90], singles: [330, 100], parked: 16, wild: 12, bushes: 640, lamps: 40, kinds: [0.5, 0.3, 0.2], ponds: { n: 28, r: [78, 190], trees: 5, wet: 4, gap: 330, tries: 900 } },
  volcano: { houses: 20, ruins: 28, trees: [58, 11, 180], rocks: [56, 8, 110], singles: [270, 180], parked: 18, wild: 14, bushes: 300, lamps: 40, kinds: [0.6, 0.25, 0.15], ponds: { n: 18, r: [66, 150], gap: 380, tries: 700 } },
};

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

/** Bomb Defusal gets a compact arena; every other mode the open world. `theme`: which world (themes.js). */
export function generateMap(seed, mode = null, theme = 'forest') {
  const map = mode === 'bomb' ? generateArena(seed) : generateWorld(seed, LAYOUTS[theme] ?? LAYOUTS.forest);
  map.theme = LAYOUTS[theme] ? theme : 'forest';
  return map;
}

function generateWorld(seed, L) {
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
  let streets = null;
  if (L.streets) {
    streets = layStreets(rng, tiles);
    for (const s of streets) for (let q = s.from * TILE_SIZE; q < s.to * TILE_SIZE; q += 32) roads.push(s.down ? { x: s.mid, y: q } : { x: q, y: s.mid });
  } else {
    for (const z of spawnZones) paintRoad(CENTER, CENTER, z.x, z.y);
    for (const n of nests) paintRoad(CENTER, CENTER, n.x, n.y);
    paintDisc(CENTER, CENTER, BASE_ZONE_RADIUS * 0.55); // plaza around the coop objective
    for (const z of spawnZones) paintDisc(z.x, z.y, z.radius * 0.5);
  }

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
    if (!opts.wet) for (const q of ponds) if (Math.hypot(x - q.x, (y - q.y) * 1.3) < q.r + ext + 4) return null;
    for (const h of houses) if (x > h.tx * TILE_SIZE - ext - 10 && x < (h.tx + h.tw) * TILE_SIZE + ext + 10 && y > h.ty * TILE_SIZE - ext - 10 && y < (h.ty + h.th) * TILE_SIZE + ext + 10) return null; // nothing grows inside or on a house
    // Keep roads free of solid obstacles so navigation never gets frustrating.
    if (SOLID_KINDS.has(kind) && !opts.onRoad && nearRoad(x, y, opts.roadGap ?? ext + 6)) return null;
    if (overlapsExisting(o, gap)) return null;
    if (opts.variant !== undefined) o.variant = opts.variant;
    if (opts.rot) o.rot = 1;
    if (opts.k !== undefined) o.k = opts.k;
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
  const houses = [], ponds = [];
  const placeHouse = (near = null, at = null) => {
    const W = rng.int(6, 7), H = rng.int(5, 6);
    let px, py;
    if (at) { px = (at.tx + W / 2) * TILE_SIZE; py = (at.ty - H / 2) * TILE_SIZE; } // its left edge and the row in front of its door
    else if (near) { const a = rng.next() * Math.PI * 2, r = rng.range(120, 330); px = near.x + Math.cos(a) * r; py = near.y + Math.sin(a) * r; }
    else { const a = rng.next() * Math.PI * 2, r = rng.range(460, OUTER - 60); px = CENTER + Math.cos(a) * r; py = CENTER + Math.sin(a) * r; }
    const tx = Math.floor(px / TILE_SIZE - W / 2), ty = Math.floor(py / TILE_SIZE - H / 2);
    if (tx < 2 || ty < 2 || tx + W > MAP_TILES - 2 || ty + H > MAP_TILES - 2) return false;
    const x = (tx + W / 2) * TILE_SIZE, y = (ty + H / 2) * TILE_SIZE, w = W * TILE_SIZE, h = H * TILE_SIZE;
    const cand = { kind: 'house', x, y, w, h };
    if (inKeepClear(x, y, extent(cand) + 12) || (!at && (nearRoad(x, y, extent(cand) + 10) || overlapsExisting(cand, 70)))) return false;
    if (at && nests.some((n) => rectCircleOverlap(x, y, w, h, n.x, n.y, 130))) return false;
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
  for (let t = 0; t < 2 && !streets; t++) {
    const a = townPhase + t * Math.PI + rng.range(-0.4, 0.4), r = OUTER * rng.range(0.62, 0.75);
    const town = { x: Math.round(CENTER + Math.cos(a) * r), y: Math.round(CENTER + Math.sin(a) * r) };
    paintDisc(town.x, town.y, 70);
    paintRoad(CENTER, CENTER, town.x, town.y);
    towns.push(town);
    for (let n = 0, tries = 0; n < 6 && tries < 200; tries++) if (placeHouse(town)) n++;
  }
  // ...and lone houses everywhere else.
  for (let n = 0, tries = 0; n < L.houses && tries < 900; tries++) if (placeHouse()) n++;
  const blocks = streets ? fillBlocks({ rng, streets, towns, placeHouse, tryPlace }) : null;
  placeBand('ruin', L.ruins, 700 * S, OUTER, 60);

  // Which kind of tree grows here (forest: the client picks by look alone, see Renderer).
  const treeKind = () => { const q = rng.next(); return q < L.kinds[0] ? 0 : q < L.kinds[0] + L.kinds[1] ? 1 : 2; };
  // Frozen ponds in the snow, oases with palms in the desert, black water in the swamp and lava in the Burning Lands.
  const W = L.ponds;
  for (let n = 0, tries = 0; W && n < W.n && tries < (W.tries ?? 200); tries++) {
    const a = rng.next() * Math.PI * 2, d = rng.range(560, OUTER - 80), r = Math.round(rng.range(...W.r));
    const p = { x: Math.round(CENTER + Math.cos(a) * d), y: Math.round(CENTER + Math.sin(a) * d), r };
    if (inKeepClear(p.x, p.y, r + 40) || nearRoad(p.x, p.y, r + 30) || overlapsExisting(p, 40)) continue;
    if (ponds.some((q) => Math.hypot(q.x - p.x, q.y - p.y) < (W.gap ?? 420)) || houses.some((h) => rectCircleOverlap(h.x, h.y, h.w, h.h, p.x, p.y, r + 60))) continue;
    ponds.push(p);
    n++;
    for (let i = 0; i < (W.trees ?? 0); i++) {
      const b = rng.next() * Math.PI * 2, q = r + rng.range(22, 84);
      tryPlace('tree', p.x + Math.cos(b) * q, p.y + (Math.sin(b) * q) / 1.3, 12, { variant: rng.int(0, 2), k: 1 });
    }
    for (let i = 0; i < (W.wet ?? 0); i++) { // up to their knees in it
      const b = rng.next() * Math.PI * 2, q = r * rng.range(0.25, 0.8);
      tryPlace('tree', p.x + Math.cos(b) * q, p.y + (Math.sin(b) * q) / 1.3, 34, { variant: rng.int(0, 2), k: 1, wet: true });
    }
  }

  // Clustered resources: forests, rock fields, iron veins.
  const cluster = (kind, clusters, perCluster, spread, minR, maxR, gap) => {
    for (let c = 0; c < clusters; c++) {
      const a = rng.next() * Math.PI * 2;
      const r = rng.range(minR, maxR);
      const ox = CENTER + Math.cos(a) * r, oy = CENTER + Math.sin(a) * r;
      const k = kind === 'tree' && L.kinds ? treeKind() : undefined;
      for (let i = 0; i < perCluster; i++) {
        const aa = rng.next() * Math.PI * 2;
        const rr = Math.sqrt(rng.next()) * spread;
        tryPlace(kind, ox + Math.cos(aa) * rr, oy + Math.sin(aa) * rr, gap, { variant: rng.int(0, 2), k: k === undefined || rng.chance(0.8) ? k : treeKind() });
      }
    }
  };
  // Wood is everywhere, stone is common, steel is out in the wilds and gold is rare and far away.
  cluster('tree', ...L.trees, 300, OUTER, 10);
  cluster('rock', ...L.rocks, 330, OUTER, 8);
  cluster('iron', 18, 3, 70, 700, OUTER, 10);
  cluster('gold', 9, 2, 40, 1000, OUTER + 40, 14);
  // Wrecked cars: most are left by the side of a road, some in town streets and a few out in the wild.
  const wreckAt = (x, y, rot) => tryPlace('wreck', x, y, 30, { rot, variant: rng.int(0, 2), roadGap: 6, onRoad: !!streets });
  const crossing = (x, y) => streets.some((s) => s.down && Math.abs(s.mid - x) < 120) && streets.some((s) => !s.down && Math.abs(s.mid - y) < 120);
  let wrecks = 0;
  for (let tries = 0; wrecks < L.parked && tries < 400; tries++) {
    const i = rng.int(1, roads.length - 2), a = roads[i - 1], b = roads[i + 1];
    if (Math.hypot(a.x - CENTER, a.y - CENTER) < 420) continue; // not right next to the base
    const dx = b.x - a.x, dy = b.y - a.y, len = Math.hypot(dx, dy) || 1, side = rng.chance(0.5) ? 1 : -1;
    if (streets && crossing(roads[i].x, roads[i].y)) continue;
    const off = streets ? 37 : 34 + 28; // in the city they stand at the kerb, half in the street
    if (wreckAt(roads[i].x - (dy / len) * off * side, roads[i].y + (dx / len) * off * side, Math.abs(dy) > Math.abs(dx) ? 1 : 0)) wrecks++;
  }
  for (const t of towns) for (let k = 0, tries = 0; k < 3 && tries < 60; tries++) if (wreckAt(t.x + rng.range(-90, 90), t.y + rng.range(-90, 90), rng.chance(0.5) ? 1 : 0)) k++;
  for (let k = 0, tries = 0; k < L.wild && tries < 200; tries++) {
    const a = rng.next() * Math.PI * 2, r = rng.range(500, OUTER);
    if (tryPlace('wreck', CENTER + Math.cos(a) * r, CENTER + Math.sin(a) * r, 40, { rot: rng.chance(0.5) ? 1 : 0, variant: rng.int(0, 2) })) k++;
  }
  // Scattered singles so open ground isn't barren.
  for (let i = 0; i < L.singles[0]; i++) tryPlace('tree', rng.range(0, WORLD_SIZE), rng.range(0, WORLD_SIZE), 24, { variant: rng.int(0, 2), k: L.kinds ? treeKind() : undefined });
  for (let i = 0; i < L.singles[1]; i++) tryPlace('rock', rng.range(0, WORLD_SIZE), rng.range(0, WORLD_SIZE), 24, { variant: rng.int(0, 2) });
  // Decor (walk-through). Loot is only inside houses and in wrecks now.
  if (L.lamps) { // along the roads, most of them still burning
    for (let n = 0, tries = 0; n < L.lamps && tries < 600; tries++) {
      const i = rng.int(1, roads.length - 2), a = roads[i - 1], b = roads[i + 1];
      const dx = b.x - a.x, dy = b.y - a.y, len = Math.hypot(dx, dy) || 1, side = rng.chance(0.5) ? 1 : -1;
      if (tryPlace('lamp', roads[i].x - (dy / len) * 52 * side, roads[i].y + (dx / len) * 52 * side, 90, { variant: rng.chance(0.24) ? 1 : 0 })) n++;
    }
  }
  if (streets) streetLamps({ rng, streets, tryPlace });
  for (let i = 0; i < L.bushes; i++) tryPlace('bush', rng.range(0, WORLD_SIZE), rng.range(0, WORLD_SIZE), 6, { variant: rng.int(0, 2) });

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
    ponds,
    streets, // the city: {down, mid, from, to} (from, to in tiles)
    blocks, // and what is between them: {x0, x1, y0, y1 (tiles), park?, lot?}
  };
}

// ---- the city --------------------------------------------------------------------------------------
const STREET = 3; // tiles wide
const BLOCK = 21; // tiles from one street to the next
const CITY_EDGE = 6; // streets end this many tiles from the edge of the map

/** A grid of straight streets through the centre; a few pieces near the edge are missing. */
function layStreets(rng, tiles) {
  const out = [], n = Math.floor((MAP_TILES / 2 - CITY_EDGE) / BLOCK);
  const mid = Math.floor(MAP_TILES / 2);
  for (const down of [true, false]) {
    for (let k = -n; k <= n; k++) {
      const c = mid + k * BLOCK + (k ? rng.int(-1, 1) : 0); // the middle tile of the street
      const cut = Math.abs(k) >= 2 ? rng.int(0, 2) * BLOCK : 0, end = rng.chance(0.5);
      const from = CITY_EDGE + (end ? 0 : cut), to = MAP_TILES - CITY_EDGE - (end ? cut : 0);
      out.push({ down, mid: (c + 0.5) * TILE_SIZE, at: c - 1, from, to, w: STREET });
      for (let q = from; q < to; q++) for (let i = -1; i <= 1; i++) tiles[(down ? q : c + i) * MAP_TILES + (down ? c + i : q)] = TERRAIN.DIRT;
    }
  }
  return out;
}

/** What is built between the streets: houses round a yard, a park, a row of ruins or a car park. */
function fillBlocks({ rng, streets, towns, placeHouse, tryPlace }) {
  const T = TILE_SIZE, mid = MAP_TILES / 2;
  const cols = streets.filter((s) => s.down).sort((a, b) => a.at - b.at), rows = streets.filter((s) => !s.down).sort((a, b) => a.at - b.at);
  const edges = (list) => { const e = [CITY_EDGE - 3 - STREET, ...list.map((s) => s.at), MAP_TILES - CITY_EDGE + 3]; return e.slice(1).map((q, i) => [e[i] + STREET, q]); }; // free tiles between two streets
  const plan = [];
  for (const [x0, x1] of edges(cols)) for (const [y0, y1] of edges(rows)) if (x1 - x0 > 9 && y1 - y0 > 9) plan.push({ x0, x1, y0, y1, d: Math.hypot((x0 + x1) / 2 - mid, (y0 + y1) / 2 - mid) });
  for (const b of plan) {
    const cx = ((b.x0 + b.x1) / 2) * T, cy = ((b.y0 + b.y1) / 2) * T, q = rng.next();
    const some = (kind, n, gap, opts) => { for (let i = 0; i < n; i++) tryPlace(kind, rng.range(b.x0 * T + 24, b.x1 * T - 24), rng.range(b.y0 * T + 24, b.y1 * T - 24), gap, opts()); };
    if (q < 0.58) { // houses, their doors to the street in the south or to the yard
      const right = b.x1 - 1, low = b.y1 - 2;
      for (const [tx, ty] of [[b.x0 + 1, low], [right - 7, low], [b.x0 + 1, low - 9], [right - 7, low - 9]]) if (ty - 6 >= b.y0 && rng.chance(0.74)) placeHouse(null, { tx, ty });
      if (towns.length < 2 && b.d > 30) towns.push({ x: Math.round(cx), y: Math.round(cy) });
      some('tree', 5, 26, () => ({ variant: rng.int(0, 2), k: rng.int(0, 1) }));
    } else if (q < 0.73) { // a park run wild
      some('tree', 34, 14, () => ({ variant: rng.int(0, 2), k: 0 }));
      some('bush', 16, 6, () => ({ variant: rng.chance(0.6) ? 2 : 0 }));
      b.park = true;
    } else if (q < 0.89) { // what the bombs left
      some('ruin', 7, 44, () => ({ rot: rng.chance(0.5) ? 1 : 0, variant: rng.int(0, 2) }));
      some('rock', 12, 12, () => ({ variant: rng.int(0, 2) }));
      some('iron', 3, 12, () => ({ variant: rng.int(0, 2) }));
    } else { // a car park: rows of wrecks
      for (let r = 0; r < 3; r++) for (let i = 0; i < 6; i++) if (rng.chance(0.5)) tryPlace('wreck', cx - 220 + i * 88, cy - 170 + r * 170, 14, { rot: 1, variant: rng.int(0, 2) });
      some('iron', 4, 12, () => ({ variant: rng.int(0, 2) }));
      b.lot = true;
    }
  }
  return plan;
}

/** Lamps along both kerbs and traffic lights at the crossings. */
function streetLamps({ rng, streets, tryPlace }) {
  const T = TILE_SIZE, off = (STREET / 2) * T + 12;
  for (const s of streets) {
    const cross = streets.filter((o) => o.down !== s.down);
    let side = 1;
    for (let q = s.from * T + 90; q < s.to * T; q += 210) {
      side = -side;
      if (cross.some((o) => Math.abs(o.mid - q) < 90) || rng.chance(0.12)) continue;
      tryPlace('lamp', s.down ? s.mid + side * off : q, s.down ? q : s.mid + side * off, 8, { variant: 0 });
    }
    if (s.down) for (const o of cross) for (const [sx, sy] of [[1, 1], [-1, -1]]) if (rng.chance(0.8)) tryPlace('lamp', s.mid + sx * off, o.mid + sy * off, 4, { variant: 1 });
  }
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
