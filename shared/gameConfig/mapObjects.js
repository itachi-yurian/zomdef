import { TILE_SIZE } from '../constants/index.js';

/** What a map is made of. The small map (mapGenerator.js) and the land around it (bigMap.js) are both built from this. */
export const TERRAIN = { GRASS: 0, DIRT: 1 };

export const OBJECT_RADIUS = { tree: 14, rock: 16, iron: 16, gold: 16, nest: 30, bush: 14, crate: 12, lamp: 6, drum: 14, sign: 6 };
export const OBJECT_SIZE = { ruin: [128, 64], wreck: [76, 40] };
/** Wreck looks: 0 car, 1 van, 2 pickup. */
export const WRECK_LOOKS = ['Wrecked car', 'Wrecked van', 'Wrecked pickup'];
/** True when (x, y) is inside a house's walls (houses carry their tile rect). */
export function insideHouse(h, x, y) {
  if (!h) return false;
  const T = TILE_SIZE;
  return x > h.tx * T && x < (h.tx + h.tw) * T && y > h.ty * T && y < (h.ty + h.th) * T;
}

export const SOLID_KINDS = new Set(['tree', 'rock', 'iron', 'gold', 'nest', 'ruin', 'hwall', 'wreck', 'fence', 'drum']);
/** Things you can search with `use` (personal loot that refills). */
export const SEARCH_KINDS = new Set(['crate', 'wreck']);
/** Objects you walk over (they never block movement); crates can still be searched. */
export const DECOR_KINDS = new Set(['bush', 'crate', 'lamp', 'sign']);
/** Crate looks: 0 wooden crate (outdoors), 1 cupboard, 2 fridge (indoors). */
export const CRATE_LOOKS = ['Crate', 'Cupboard', 'Fridge'];

export function rectCircleOverlap(rx, ry, rw, rh, cx, cy, cr) {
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

/**
 * A house on the ground of tiles from tx, ty on, W wide and H high: the floor, its walls (one tile thick, so they line up
 * with the navigation grid) with a door in the front, sometimes one at the side, too, and cupboards and fridges to search.
 */
export function addHouse(rng, objects, tx, ty, W, H) {
  const T = TILE_SIZE;
  const house = { id: objects.length, kind: 'house', x: (tx + W / 2) * T, y: (ty + H / 2) * T, w: W * T, h: H * T, tx, ty, tw: W, th: H, variant: rng.int(0, 2) };
  objects.push(house);
  const wall = (x0, y0, tw, th) => { // in tiles
    if (tw <= 0 || th <= 0) return;
    objects.push({ id: objects.length, kind: 'hwall', x: (x0 + tw / 2) * T, y: (y0 + th / 2) * T, w: tw * T, h: th * T, house: house.id });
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
  return house;
}
