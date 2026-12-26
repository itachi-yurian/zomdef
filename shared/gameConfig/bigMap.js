import { TILE_SIZE, MAP_TILES, BIG_MAP_TILES } from '../constants/index.js';
import { createRng } from './rng.js';
import { TERRAIN, OBJECT_RADIUS, OBJECT_SIZE, SOLID_KINDS, addHouse } from './mapObjects.js';

/**
 * THE BIG MAP: the small map of a seed (mapGenerator.js) in the middle of ten times as much land. Around the base
 * nothing changes: the homes, the nests and all the waves need are where they always were, only the roads go on. Out there
 * are more towns, lone houses, woods, hills with steel and gold, scrapyards and old mines, and far away in one of the
 * corners, behind a belt of gas, the place where the helicopter lands.
 */
const T = TILE_SIZE, N = BIG_MAP_TILES, SIZE = N * T, C = SIZE / 2, TAU = Math.PI * 2;
const MOVE = (N - MAP_TILES) / 2, D = MOVE * T; // how far the small map moves, in tiles and in units
const NEAR = (MAP_TILES * T) / 2 - 70; // the outer land begins this far from the centre (a circle, so nobody sees where the small map ended)
const CITY = 63 * T + 40; // in the city: where the last street of the small map ends (a square)
const RIM = 48; // free ground at the very edge

/** Where matches are played on the big map (when everybody's page can draw it: BIG_SINCE). Brawl is short and people have to meet, Bomb Defusal has its arena. */
export const BIG_MODES = new Set(['coop', 'homes', 'competitive']);
/** ...and where the helicopter comes. (In Versus the last one standing wins.) */
export const HELI_MODES = new Set(['coop', 'homes']);

/** The landing place: the pad, free ground around it and, up to `gas`, the belt nobody gets through on foot (all from its middle; see helicopter.js). */
export const LANDING = Object.freeze({ pad: 112, clear: 340, gas: 1600 });

/** How much more there is out there than on the small map (which has a tenth of the ground). */
const MORE = { trees: 5, rocks: 4.4, singles: 4.4, bushes: 3.8, ruins: 2.6, lamps: 3.2, parked: 3.8, wild: 4, ponds: 5 };
/** The land is not the same everywhere: open fields, deep woods, hills, and a bit of everything. How much of the usual grows there. */
const LANDS = [{ tree: 0.35, rock: 0.5 }, { tree: 1.5, rock: 0.5 }, { tree: 0.5, rock: 1.8 }, { tree: 1, rock: 1 }];

const ROAD = 1, HOUSE = 2, POND = 4, KEEP = 8, LOT = 16; // what a tile is taken by

/** The big map around `small` (which becomes a part of it), in steps (steps.js). `L`: what grows in this world (LAYOUTS). `heli`: does the helicopter come? (Then there is gas.) */
export function* bigMap(small, seed, L, heli = false) {
  const rng = createRng((seed ^ 0x1d872b41) >>> 0);
  const tiles = new Uint8Array(N * N), mask = new Uint8Array(N * N);
  for (let y = 0; y < MAP_TILES; y++) tiles.set(small.tiles.subarray(y * MAP_TILES, (y + 1) * MAP_TILES), (y + MOVE) * N + MOVE);
  const move = (o) => { o.x += D; o.y += D; };
  for (const o of small.objects) { move(o); if (o.kind === 'house') { o.tx += MOVE; o.ty += MOVE; } }
  for (const l of [[small.baseZone], small.spawnZones, small.nests, small.towns, small.ponds]) l.forEach(move);
  for (const s of small.streets ?? []) { s.mid += D; s.at += MOVE; s.from += MOVE; s.to += MOVE; }
  for (const b of small.blocks ?? []) { b.x0 += MOVE; b.x1 += MOVE; b.y0 += MOVE; b.y1 += MOVE; }
  yield;

  // ---- where the helicopter lands: far out in one of the four corners ------------------------------
  const sx = rng.chance(0.5) ? 1 : -1, sy = rng.chance(0.5) ? 1 : -1;
  const out = (s) => (L.streets ? C + T / 2 + s * 9 * BLOCK * T : Math.round(C + s * rng.range(5880, 6020))); // (in the city: the middle of a block)
  const landing = { x: out(sx), y: out(sy), a: Math.atan2(sy, sx), ...LANDING }; // (a: the way the helicopter faces, straight out)

  // ---- roads ----------------------------------------------------------------------------------------
  const dot = (cx, cy, r) => {
    const x0 = Math.max(0, Math.floor((cx - r) / T)), x1 = Math.min(N - 1, Math.floor((cx + r) / T));
    const y0 = Math.max(0, Math.floor((cy - r) / T)), y1 = Math.min(N - 1, Math.floor((cy + r) / T));
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      const dx = x * T + T / 2 - cx, dy = y * T + T / 2 - cy;
      if (dx * dx + dy * dy <= r * r) tiles[y * N + x] = TERRAIN.DIRT;
    }
  };
  const roads = []; // points along the new ones, every 40 units: {x, y, dx, dy (the direction there)}
  const lay = (a, b, sway) => {
    const len = Math.sqrt((b.x - a.x) ** 2 + (b.y - a.y) ** 2) || 1, dx = (b.x - a.x) / len, dy = (b.y - a.y) / len;
    const n = Math.ceil(len / 20), p = rng.next() * TAU, q = rng.next() * TAU;
    for (let i = 0; i <= n; i++) {
      const t = i / n, off = Math.sin(t * Math.PI) * sway * (0.65 * Math.sin(p + (t * len) / 620) + 0.35 * Math.sin(q + (t * len) / 260));
      const x = a.x + (b.x - a.x) * t - dy * off, y = a.y + (b.y - a.y) * t + dx * off;
      dot(x, y, 34);
      if (i % 2 === 0) roads.push({ x, y, dx, dy });
    }
  };
  let streets = small.streets, blocks = small.blocks;
  const towns = small.towns, places = []; // places: what the side roads lead to, {x, y, kind}
  if (streets) {
    streets = cityStreets(rng, tiles, streets, landing);
    for (const s of streets) for (let q = s.from * T; q < s.to * T; q += 40) {
      const x = s.down ? s.mid : q, y = s.down ? q : s.mid;
      if ((x - C) ** 2 + (y - C) ** 2 > NEAR * NEAR) roads.push(s.down ? { x, y, dx: 0, dy: 1 } : { x, y, dx: 1, dy: 0 });
    }
  } else {
    // a ring far around the base: four places at the sides, four towards the corners (one of them on the way to the helicopter)
    const nodes = [];
    for (let i = 0; i < 8; i++) {
      const [ux, uy] = [[1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1], [0, -1], [1, -1]][i];
      if (ux === sx && uy === sy) { nodes.push({ x: landing.x - sx * 1440, y: landing.y - sy * 1440, gate: true }); continue; }
      const f = rng.range(4850, 5450) * (ux && uy ? 0.86 : 1), side = ux && uy ? 0 : rng.range(-900, 900);
      nodes.push({ x: C + ux * f + (ux ? 0 : side), y: C + uy * f + (uy ? 0 : side), corner: !!(ux && uy) });
    }
    for (const [i, n] of nodes.entries()) { lay(n, nodes[(i + 1) % 8], n.gate || nodes[(i + 1) % 8].gate ? 150 : 280); if (i % 3 === 2) yield; }
    for (const n of nodes) if (n.gate || !n.corner) { const e = wayOut(small, n); lay(e.from, e, 24); lay(e, n, 230); yield; }
    lay(nodes.find((n) => n.gate), landing, 80);
    const free = nodes.filter((n) => !n.gate), corners = free.filter((n) => n.corner), sides = free.filter((n) => !n.corner);
    const skip = rng.int(0, 1);
    for (const n of [...corners, ...sides.filter((_, i) => i % 2 === skip)]) { towns.push({ x: Math.round(n.x), y: Math.round(n.y), far: true }); dot(n.x, n.y, 88); }
    // side roads to places worth the trip
    for (const kind of ['mine', 'scrap', 'farm', 'mine', 'ruins', 'mine', 'farm', 'scrap', 'ruins']) {
      yield;
      for (let tries = 0; tries < 40; tries++) {
        const p = { x: rng.range(560, SIZE - 560), y: rng.range(560, SIZE - 560), kind };
        if (within(p, { x: C, y: C }, 3250) || within(p, landing, LANDING.gas + 420) || [...nodes, ...places].some((q) => within(p, q, 1150))) continue;
        let near = null, best = Infinity;
        for (let i = 0; i < roads.length; i += 3) { const r = roads[i], d = (r.x - p.x) ** 2 + (r.y - p.y) ** 2; if (d < best) { best = d; near = r; } }
        if (best < 420 * 420) continue;
        places.push(p);
        lay(near, p, 110);
        dot(p.x, p.y, 74);
        break;
      }
    }
  }
  dot(landing.x, landing.y, LANDING.pad + 34);
  mask.set(tiles); // (DIRT is ROAD)
  yield;

  // ---- what stood in the way of the new roads goes -------------------------------------------------
  const plan = streets ? cityBlocks(rng, landing) : null; // (and where new houses come right next to the old city)
  const clear = (x0, y0, x1, y1) => { for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) mask[y * N + x] |= LOT; };
  if (plan) for (const b of plan) for (const [tx, ty, w, h] of b.lots) clear(tx - 1, ty - 1, tx + w, ty + h + 1);
  for (const h of small.houses) { // (and nothing stands right in front of a door)
    const door = h.tx + Math.floor((h.tw - 2) / 2), side = h.ty + 1 + Math.floor((h.th - 4) / 2);
    clear(door, h.ty + h.th, door + 1, h.ty + h.th);
    for (const d of h.doors) if (d !== 's') { const x = d === 'w' ? h.tx - 1 : h.tx + h.tw; clear(x, side, x, side + 1); }
  }
  const taken = (x0, y0, x1, y1, bits) => { // is one of these tiles?
    for (let y = Math.max(0, Math.floor(y0 / T)); y <= Math.min(N - 1, Math.floor(y1 / T)); y++)
      for (let x = Math.max(0, Math.floor(x0 / T)); x <= Math.min(N - 1, Math.floor(x1 / T)); x++) if (mask[y * N + x] & bits) return true;
    return false;
  };
  const wasRoad = (x, y) => x >= MOVE && y >= MOVE && x < MOVE + MAP_TILES && y < MOVE + MAP_TILES && small.tiles[(y - MOVE) * MAP_TILES + x - MOVE] === TERRAIN.DIRT;
  const inTheWay = (o) => {
    const w = (o.w ?? o.r * 2) / 2 + 3, h = (o.h ?? o.r * 2) / 2 + 3, bits = o.kind === 'house' ? ROAD : ROAD | LOT;
    for (let y = Math.floor((o.y - h) / T); y <= Math.floor((o.y + h) / T); y++)
      for (let x = Math.floor((o.x - w) / T); x <= Math.floor((o.x + w) / T); x++) if (mask[y * N + x] & bits && !wasRoad(x, y)) return true;
    return false;
  };
  const gone = new Set();
  yield;
  for (const o of small.objects) if (o.kind !== 'hwall' && o.house === undefined && o.kind !== 'nest' && inTheWay(o)) gone.add(o.id);
  yield;
  const objects = small.objects.filter((o) => !gone.has(o.id) && !gone.has(o.house)), now = new Map(objects.map((o, i) => [o.id, i]));
  const houses = small.houses.filter((h) => !gone.has(h.id));
  objects.forEach((o, i) => { o.id = i; if (o.house !== undefined) o.house = now.get(o.house); });
  drop(mask, LOT);
  yield;

  // ---- helpers for the outer land --------------------------------------------------------------------
  const CELL = 128, W = SIZE / CELL, first = new Int32Array(W * W).fill(-1), next = [], px = [], py = [], pe = []; // what stands where, for the distances
  const note = (x, y, e) => { const c = Math.floor(y / CELL) * W + Math.floor(x / CELL); next.push(first[c]); first[c] = px.length; px.push(x); py.push(y); pe.push(e); };
  const crowded = (x, y, e) => { // (e: its own size and the gap it wants)
    const r = e + 74, x0 = Math.max(0, Math.floor((x - r) / CELL)), x1 = Math.min(W - 1, Math.floor((x + r) / CELL)), y0 = Math.max(0, Math.floor((y - r) / CELL)), y1 = Math.min(W - 1, Math.floor((y + r) / CELL));
    for (let cy = y0; cy <= y1; cy++) for (let cx = x0; cx <= x1; cx++) for (let i = first[cy * W + cx]; i >= 0; i = next[i]) {
      const dx = px[i] - x, dy = py[i] - y, m = pe[i] + e;
      if (dx * dx + dy * dy < m * m) return true;
    }
    return false;
  };
  // is this the outer land? (nothing new comes into the middle)
  const outside = streets ? (x, y, pad = 0) => Math.max(Math.abs(x - C), Math.abs(y - C)) > CITY + pad : (x, y, pad = 0) => (x - C) * (x - C) + (y - C) * (y - C) > (NEAR + pad) * (NEAR + pad);
  const takeHouse = (h) => { for (let y = h.ty - 1; y < h.ty + h.th + 2; y++) for (let x = h.tx - 1; x < h.tx + h.tw + 1; x++) mask[y * N + x] |= HOUSE; };
  const takePond = (p) => {
    const r = p.r + 30;
    for (let y = Math.max(0, Math.floor((p.y - r) / T)); y <= Math.min(N - 1, Math.floor((p.y + r) / T)); y++) for (let x = Math.max(0, Math.floor((p.x - r) / T)); x <= Math.min(N - 1, Math.floor((p.x + r) / T)); x++) {
      const dx = (x + 0.5) * T - p.x, dy = ((y + 0.5) * T - p.y) * 1.3;
      if (dx * dx + dy * dy < r * r) mask[y * N + x] |= POND;
    }
  };
  for (const o of objects) if (o.kind !== 'house' && o.kind !== 'hwall' && o.kind !== 'crate') note(o.x, o.y, o.w ? Math.sqrt(o.w * o.w + o.h * o.h) / 2 : o.r);
  houses.forEach(takeHouse);
  small.ponds.forEach(takePond);
  for (let y = -11; y <= 11; y++) for (let x = -11; x <= 11; x++) if (x * x + y * y <= 121) mask[(Math.floor(landing.y / T) + y) * N + Math.floor(landing.x / T) + x] |= KEEP;

  const put = (kind, x, y, gap, { rot = 0, variant, k, wet = false, onRoad = false } = {}) => {
    x = Math.round(x); y = Math.round(y);
    const s = OBJECT_SIZE[kind], w = s ? s[rot ? 1 : 0] : 0, h = s ? s[rot ? 0 : 1] : 0, e = s ? Math.sqrt(w * w + h * h) / 2 : OBJECT_RADIUS[kind];
    if (x < RIM + e || y < RIM + e || x > SIZE - RIM - e || y > SIZE - RIM - e || !outside(x, y)) return false;
    const m = (SOLID_KINDS.has(kind) ? 14 : 2), hw = (s ? w / 2 : e) + m, hh = (s ? h / 2 : e) + m;
    if (taken(x - hw, y - hh, x + hw, y + hh, (onRoad ? 0 : ROAD) | HOUSE | KEEP | (wet ? 0 : POND)) || crowded(x, y, e + gap)) return false;
    const o = s ? { id: objects.length, kind, x, y, w, h } : { id: objects.length, kind, x, y, r: e };
    if (variant !== undefined) o.variant = variant;
    if (rot) o.rot = 1;
    if (k !== undefined) o.k = k;
    objects.push(o);
    note(x, y, e);
    return true;
  };
  const look = () => rng.int(0, 2);
  const treeKind = () => { const q = rng.next(); return q < L.kinds[0] ? 0 : q < L.kinds[0] + L.kinds[1] ? 1 : 2; };
  const house = (tx, ty, w = rng.int(6, 7), h = rng.int(5, 6)) => {
    const x = (tx + w / 2) * T, y = (ty + h / 2) * T;
    if (tx < 3 || ty < 3 || tx + w > N - 3 || ty + h > N - 3 || !(streets ? outside(x, y) : outside(x, y, 170) && !within({ x, y }, landing, LANDING.gas + 100))) return false;
    if (taken((tx - 1) * T, (ty - 1) * T, (tx + w + 1) * T - 1, (ty + h + 2) * T - 1, ROAD | HOUSE | POND | KEEP) || crowded(x, y, Math.max(w, h) * 16 + 8)) return false;
    const o = addHouse(rng, objects, tx, ty, w, h);
    houses.push(o);
    takeHouse(o);
    return true;
  };
  const around = (c, n, r0, r1, make, tries = n * 8) => { // up to n of something in a ring around c
    for (let k = 0; k < n && tries-- > 0;) { const a = rng.next() * TAU, r = rng.range(r0, r1); if (make(c.x + Math.cos(a) * r, c.y + Math.sin(a) * r)) k++; }
  };
  const houseBy = (x, y) => house(Math.floor(x / T) - 3, Math.floor(y / T) - 3);
  const wreckBy = (x, y) => put('wreck', x, y, 30, { rot: rng.chance(0.5) ? 1 : 0, variant: look() });
  const spot = (far = 60) => { for (;;) { const x = rng.range(0, SIZE), y = rng.range(0, SIZE); if (outside(x, y, far) && (x - landing.x) ** 2 + (y - landing.y) ** 2 > 450 * 450) return { x, y }; } };

  // ---- towns, and the places at the end of the side roads -----------------------------------------
  for (const t of towns) if (t.far) {
    yield;
    around(t, rng.int(5, 7), 130, 430, houseBy, 70);
    around(t, 4, 60, 300, wreckBy);
    if (L.lamps) around(t, 4, 96, 170, (x, y) => put('lamp', x, y, 90, { variant: 0 }));
  }
  for (const p of places) {
    yield;
    if (p.kind === 'mine') { // the reason to come out here: steel and gold
      around(p, 9, 90, 230, (x, y) => put('iron', x, y, 12, { variant: look() }));
      around(p, 6, 90, 210, (x, y) => put('gold', x, y, 14, { variant: look() }));
      around(p, 14, 110, 330, (x, y) => put('rock', x, y, 10, { variant: look() }));
      around(p, 2, 100, 260, wreckBy);
    } else if (p.kind === 'scrap') {
      around(p, 13, 90, 330, wreckBy);
      around(p, 6, 100, 300, (x, y) => put('iron', x, y, 12, { variant: look() }));
    } else if (p.kind === 'farm') {
      around(p, 3, 140, 330, houseBy, 50);
      const w = rng.chance(0.5) ? 1 : -1; // an orchard in rows
      for (let j = 0; j < 5; j++) for (let i = 0; i < 6; i++) put('tree', p.x + w * (150 + i * 64), p.y - 130 + j * 66, 10, { variant: look(), k: L.kinds ? 0 : undefined });
    } else {
      around(p, 9, 110, 400, (x, y) => put('ruin', x, y, 44, { rot: rng.chance(0.5) ? 1 : 0, variant: look() }));
      around(p, 12, 90, 380, (x, y) => put('rock', x, y, 12, { variant: look() }));
      around(p, 2, 180, 420, houseBy, 40);
    }
  }
  if (plan) blocks = [...blocks, ...(yield* fillCity({ rng, plan, house, put, look }))];
  else {
    // lone houses, most of them not far from a road
    for (let n = 0, tries = 0; n < 38 && tries < 400; tries++) {
      const r = roads[rng.int(0, roads.length - 1)], s = (rng.chance(0.5) ? 1 : -1) * rng.range(150, 360), q = rng.chance(0.75) ? { x: r.x - r.dy * s, y: r.y + r.dx * s } : spot(200);
      if (houseBy(q.x, q.y)) n++;
      if (tries % 40 === 39) yield;
    }
    yield;
    for (let n = 0, tries = 0; n < L.ruins * MORE.ruins && tries < 500; tries++) { const q = spot(); if (put('ruin', q.x, q.y, 60, { rot: rng.chance(0.5) ? 1 : 0, variant: look() })) n++; }
  }

  // ---- ponds ------------------------------------------------------------------------------------------
  const ponds = small.ponds, P = L.ponds;
  for (let n = 0, tries = 0; P && n < P.n * MORE.ponds && tries < P.n * MORE.ponds * 4; tries++) {
    const q = spot(260), r = Math.round(rng.range(...P.r)), p = { x: Math.round(q.x), y: Math.round(q.y), r };
    if (p.x < r + 90 || p.y < r + 90 || p.x > SIZE - r - 90 || p.y > SIZE - r - 90 || taken(p.x - r - 34, p.y - r * 0.8 - 34, p.x + r + 34, p.y + r * 0.8 + 34, ROAD | HOUSE | POND | KEEP) || crowded(p.x, p.y, r + 40)) continue;
    if (ponds.some((o) => within(o, p, P.gap ?? 420))) continue;
    ponds.push(p);
    n++;
    if (n % 4 === 0) yield;
    takePond(p);
    for (let i = 0; i < (P.trees ?? 0); i++) { const b = rng.next() * TAU, d = r + rng.range(44, 104); put('tree', p.x + Math.cos(b) * d, p.y + (Math.sin(b) * d) / 1.3, 12, { variant: look(), k: 1 }); }
    for (let i = 0; i < (P.wet ?? 0); i++) { const b = rng.next() * TAU, d = r * rng.range(0.25, 0.8); put('tree', p.x + Math.cos(b) * d, p.y + (Math.sin(b) * d) / 1.3, 34, { variant: look(), k: 1, wet: true }); }
  }

  // ---- woods, rocks, steel and gold -----------------------------------------------------------------
  const G = 10, lands = Array.from({ length: G * G }, () => rng.int(0, 3)), w1 = rng.next() * TAU, w2 = rng.next() * TAU;
  const landAt = (x, y) => { // (its borders are not straight)
    const gx = Math.floor(((x + 330 * Math.sin(y / 610 + w1)) / SIZE) * G), gy = Math.floor(((y + 330 * Math.sin(x / 610 + w2)) / SIZE) * G);
    return LANDS[lands[Math.max(0, Math.min(G - 1, gy)) * G + Math.max(0, Math.min(G - 1, gx))]];
  };
  const field = function* (kind, [clusters, each, spread], gap) {
    for (let c = 0; c < clusters; c++) {
      if (c % 6 === 0) yield;
      const o = spot(), many = Math.round(each * (landAt(o.x, o.y)[kind] ?? 1)), k = kind === 'tree' && L.kinds ? treeKind() : undefined;
      for (let i = 0; i < many; i++) {
        const a = rng.next() * TAU, r = Math.sqrt(rng.next()) * spread;
        put(kind, o.x + Math.cos(a) * r, o.y + Math.sin(a) * r, gap, { variant: look(), k: k === undefined || rng.chance(0.8) ? k : treeKind() });
      }
    }
  };
  yield* field('tree', [L.trees[0] * MORE.trees, L.trees[1], L.trees[2] * 1.2], 10);
  yield* field('rock', [L.rocks[0] * MORE.rocks, L.rocks[1], L.rocks[2] * 1.15], 8);
  yield* field('iron', [86, 3, 80], 10);
  yield* field('gold', [40, 2, 50], 14);
  yield;

  // ---- wrecks along the roads (and those that tried to get through the gas), lamps, singles, bushes ------
  const beside = (kind, n, off, gap, opts) => { for (let k = 0, tries = 0; k < n && tries < n * 8; tries++) { const r = roads[rng.int(0, roads.length - 1)], s = rng.chance(0.5) ? off : -off; if (put(kind, r.x - r.dy * s, r.y + r.dx * s, gap, opts(r))) k++; } };
  const lying = (r) => ({ rot: Math.abs(r.dy) > Math.abs(r.dx) ? 1 : 0, variant: look() });
  beside('wreck', L.parked * MORE.parked, 78, 30, lying);
  around(landing, 12, LANDING.clear + 80, LANDING.gas - 150, wreckBy);
  for (let n = 0, tries = 0; n < L.wild * MORE.wild && tries < 200; tries++) { const q = spot(); if (wreckBy(q.x, q.y)) n++; }
  yield;
  if (L.lamps) beside('lamp', L.lamps * MORE.lamps, 56, 90, () => ({ variant: rng.chance(0.24) ? 1 : 0 }));
  if (plan) cityLamps(rng, streets, put);
  for (let i = 0; i < L.singles[0] * MORE.singles; i++) { if (i % 120 === 0) yield; put('tree', rng.range(0, SIZE), rng.range(0, SIZE), 24, { variant: look(), k: L.kinds ? treeKind() : undefined }); }
  for (let i = 0; i < L.singles[1] * MORE.singles; i++) { if (i % 120 === 0) yield; put('rock', rng.range(0, SIZE), rng.range(0, SIZE), 24, { variant: look() }); }
  for (let i = 0; i < L.bushes * MORE.bushes; i++) { if (i % 120 === 0) yield; put('bush', rng.range(0, SIZE), rng.range(0, SIZE), 6, { variant: look() }); }
  if (heli) gasStuff(rng, landing, roads, put);

  return { ...small, n: N, size: SIZE, mid: { x0: D, y0: D, x1: SIZE - D, y1: SIZE - D }, tiles, objects, houses, towns, ponds, streets, blocks, places, landing, heli };
}

/** The barrels the gas comes from, and signs all around it, two of them where the road goes in. */
function gasStuff(rng, l, roads, put) {
  const at = (a, r) => [l.x + Math.cos(a) * r, l.y + Math.sin(a) * r], look = () => ({ variant: rng.int(0, 1) });
  const far = (r) => Math.abs(Math.sqrt((r.x - l.x) ** 2 + (r.y - l.y) ** 2) - l.gas - 40);
  const gate = roads.reduce((best, r) => (far(r) < far(best) ? r : best), roads[0]);
  for (const s of [-60, 60]) put('sign', gate.x - gate.dy * s, gate.y + gate.dx * s, 4, look());
  for (let i = 0, n = 34; i < n; i++) for (const off of [0, 0.1, -0.1, 0.2, -0.2, 0.32, -0.32]) if (put('sign', ...at(((i + off) / n) * TAU, l.gas + 34), 22, look())) break;
  for (let k = 0, tries = 0; k < 40 && tries < 300; tries++) if (put('drum', ...at(rng.next() * TAU, l.clear + 90 + Math.sqrt(rng.next()) * (l.gas - l.clear - 200)), 14, look())) k++;
}

/** Takes `bits` away everywhere. (A loop as long as this one is ten times slower inside of a generator.) */
function drop(mask, bits) { for (let i = 0; i < mask.length; i++) mask[i] &= ~bits; }

const within = (a, b, r) => (a.x - b.x) * (a.x - b.x) + (a.y - b.y) * (a.y - b.y) < r * r;

/**
 * Where a road to `to` leaves the middle: from one of the homes in that direction, past houses, nests and ponds.
 * Returns {x, y, from (the home)}.
 */
function wayOut(small, to) {
  const turn = (a, b) => Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b)));
  const want = Math.atan2(to.y - C, to.x - C), zones = small.spawnZones.map((z) => ({ z, a: Math.atan2(z.y - C, z.x - C) })).sort((p, q) => turn(p.a, want) - turn(q.a, want)).slice(0, 2);
  let best = null;
  for (const { z, a } of zones) for (const off of [0, -0.12, 0.12, -0.25, 0.25, -0.4, 0.4, -0.55, 0.55]) {
    const e = { x: C + Math.cos(a + off) * 2780, y: C + Math.sin(a + off) * 2780, from: z };
    let cost = turn(a + off, want) * 2 + Math.abs(off);
    const dx = e.x - z.x, dy = e.y - z.y, l2 = dx * dx + dy * dy;
    const near = (o, r) => { const t = Math.max(0, Math.min(1, ((o.x - z.x) * dx + (o.y - z.y) * dy) / l2)); return within(o, { x: z.x + dx * t, y: z.y + dy * t }, r); };
    for (const h of small.houses) if (near(h, 180)) cost += 4;
    for (const n of small.nests) if (near(n, 120)) cost += 9;
    for (const p of small.ponds) if (near(p, p.r + 40)) cost += 5;
    if (!best || cost < best.cost) best = { ...e, cost };
  }
  return best;
}

// ---- the city goes on -------------------------------------------------------------------------------
const BLOCK = 21; // tiles from one street of the small city to the next; out here it is twice that

/** The streets of the small city reach out to a ring around it, every second one goes on to the edge of the map, and more run across. */
function cityStreets(rng, tiles, inner, landing) {
  const mid = N / 2, EDGE = 6, RING = 4 * BLOCK, out = [];
  for (const s of inner) {
    const k = Math.round((s.at + 1 - mid) / BLOCK), far = k % 2 === 0;
    for (const end of ['from', 'to']) {
      const open = s[end] === (end === 'from' ? MOVE + EDGE : MOVE + MAP_TILES - EDGE); // (else a piece is missing here)
      if (open) s[end] = end === 'from' ? (far ? EDGE : mid - RING) : far ? N - EDGE : mid + RING + 1;
      else if (far) out.push({ ...s, from: end === 'from' ? EDGE : mid + RING, to: end === 'from' ? mid - RING + 1 : N - EDGE });
    }
  }
  for (const down of [true, false]) for (const k of [-10, -8, -6, -4, 4, 6, 8, 10]) {
    const c = mid + k * BLOCK + (Math.abs(k) > 4 && Math.abs(k) < 8 ? rng.int(-1, 1) : 0);
    out.push({ down, mid: (c + 0.5) * T, at: c - 1, from: EDGE, to: N - EDGE, w: 3 });
  }
  // the way to the helicopter: a short piece from the street in the north or in the south of its block
  const lx = Math.floor(landing.x / T), ly = Math.floor(landing.y / T), to = ly + (landing.y > C ? -BLOCK : BLOCK);
  out.push({ down: true, mid: (lx + 0.5) * T, at: lx - 1, from: Math.min(ly, to), to: Math.max(ly, to), w: 3 });
  const all = [...inner, ...out];
  for (const s of all) for (let q = s.from; q < s.to; q++) for (let i = 0; i < 3; i++) tiles[(s.down ? q : s.at + i) * N + (s.down ? s.at + i : q)] = TERRAIN.DIRT;
  return all;
}

/** What stands between the streets out there: {x0, x1, y0, y1 (tiles), what, lots: [[tx, ty, w, h]] (houses)}. */
function cityBlocks(rng, landing) {
  const mid = N / 2, plan = [], line = (k) => mid + k * BLOCK;
  const add = (x0, x1, y0, y1, big) => {
    const b = { x0, x1, y0, y1, big, lots: [] }, q = rng.next();
    if (landing.x > x0 * T && landing.x < x1 * T && landing.y > y0 * T && landing.y < y1 * T) return;
    b.what = q < 0.4 ? 'homes' : q < 0.6 ? 'park' : q < 0.78 ? 'ruins' : q < 0.88 ? 'lot' : 'waste';
    if (b.what === 'homes') { // rows of houses, their doors to the south
      for (let y = y1 - 2; y - 6 >= y0; y -= big ? 13 : 9) for (let x = x0 + 1; x + 8 <= x1; x += big ? 9 : 10) if (rng.chance(big ? 0.4 : 0.66)) { const w = rng.int(6, 7), h = rng.int(5, 6); b.lots.push([x, y - h, w, h]); }
    }
    plan.push(b);
  };
  // the strip between the small city and the ring around it: blocks of the usual size...
  const rows = [-4, -3, -2, -1, 0, 1, 2, 3].map((k) => [line(k) + 2 + (k === -4 ? 0 : 1), line(k + 1) - 1 - (k === 3 ? 0 : 1)]);
  rows.forEach(([x0, x1], i) => rows.forEach(([y0, y1], j) => { if (i === 0 || j === 0 || i === 7 || j === 7) add(x0, x1, y0, y1, false); }));
  // ...and big ones all around
  const wide = [[3, line(-10) - 1], ...[-10, -8, -6, -4, -2, 0, 2, 4, 6, 8].map((k) => [line(k) + 3, line(k + 2) - 2]), [line(10) + 2, N - 3]];
  wide.forEach(([x0, x1], i) => wide.forEach(([y0, y1], j) => { if (i < 4 || i > 7 || j < 4 || j > 7) add(x0, x1, y0, y1, true); }));
  return plan;
}

/** Builds the blocks of cityBlocks; returns them the way the map knows them ({x0, x1, y0, y1, park?, lot?}). */
function* fillCity({ rng, plan, house, put, look }) {
  const out = [];
  for (const b of plan) {
    yield;
    const f = b.big ? 2.4 : 1, some = (kind, n, gap, opts) => { for (let i = 0; i < n * f; i++) put(kind, rng.range(b.x0 * T + 24, b.x1 * T - 24), rng.range(b.y0 * T + 24, b.y1 * T - 24), gap, opts()); };
    const block = { x0: b.x0, x1: b.x1, y0: b.y0, y1: b.y1 };
    for (const [tx, ty, w, h] of b.lots) house(tx, ty, w, h);
    if (b.what === 'homes') some('tree', 5, 26, () => ({ variant: look(), k: rng.int(0, 1) }));
    else if (b.what === 'park') {
      some('tree', 30, 14, () => ({ variant: look(), k: 0 }));
      some('bush', 14, 6, () => ({ variant: rng.chance(0.6) ? 2 : 0 }));
      block.park = true;
    } else if (b.what === 'ruins') {
      some('ruin', 6, 44, () => ({ rot: rng.chance(0.5) ? 1 : 0, variant: look() }));
      some('rock', 11, 12, () => ({ variant: look() }));
      some('iron', 2, 12, () => ({ variant: look() }));
      some('gold', 0.5, 14, () => ({ variant: look() }));
    } else if (b.what === 'lot') { // rows of wrecks on a car park as big as those in the middle
      const cx = Math.round((b.x0 + b.x1) / 2), cy = Math.round((b.y0 + b.y1) / 2);
      block.x0 = cx - 10; block.x1 = cx + 10; block.y0 = cy - 9; block.y1 = cy + 9; block.lot = true;
      for (let r = 0; r < 3; r++) for (let i = 0; i < 6; i++) if (rng.chance(0.55)) put('wreck', cx * T - 220 + i * 88, cy * T - 170 + r * 170, 14, { rot: 1, variant: look() });
      some('iron', 2, 12, () => ({ variant: look() }));
    }
    out.push(block);
  }
  return out;
}

/** Lamps along the streets out there, and traffic lights where two of them cross. */
function cityLamps(rng, streets, put) {
  const off = 1.5 * T + 12;
  for (const s of streets) {
    const cross = streets.filter((o) => o.down !== s.down);
    let side = 1;
    for (let q = s.from * T + 90; q < s.to * T; q += 330) {
      side = -side;
      const x = s.down ? s.mid + side * off : q, y = s.down ? q : s.mid + side * off;
      if ((x > D && y > D && x < SIZE - D && y < SIZE - D) || cross.some((o) => Math.abs(o.mid - q) < 90) || rng.chance(0.25)) continue;
      put('lamp', x, y, 8, { variant: 0 });
    }
    if (s.down) for (const o of cross) if (o.mid > s.from * T && o.mid < s.to * T && s.mid > o.from * T && s.mid < o.to * T && rng.chance(0.6)) put('lamp', s.mid + off, o.mid + off, 4, { variant: 1 });
  }
}
