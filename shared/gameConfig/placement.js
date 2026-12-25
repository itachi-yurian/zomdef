import { TILE_SIZE } from '../constants/index.js';
import { BUILDINGS, buildingSize } from './buildings.js';

/**
 * Placement validation shared by the server (authority) and the client (so the green/red
 * preview matches what the server will decide). The server additionally checks resources,
 * range, ownership and live entities that the client may not know about.
 *
 * ctx = {
 *   solid:  CollisionWorld   // map obstacles + resource nodes + blocking buildings
 *   decor:  CollisionWorld   // bushes / loot (also may not be built over)
 *   occupied(tx,ty): boolean // any building tile (incl. non-blocking traps)
 *   restricted(x0,y0,x1,y1): string|null  // mode / zone rules (nests, other players' spawn zones)
 * }
 * @returns {{ok:true,x:number,y:number,w:number,h:number}|{ok:false,reason:string}}
 */
export function checkPlacement({ type, tx, ty, rot = 0 }, ctx) {
  const def = BUILDINGS[type];
  if (!def || def.unbuildable) return { ok: false, reason: 'unknown_building' };
  if (!Number.isInteger(tx) || !Number.isInteger(ty)) return { ok: false, reason: 'bad_position' };
  const [w, h] = buildingSize(type, rot);
  const n = ctx.solid.size / TILE_SIZE; // (tiles on each side of this map)
  if (tx < 0 || ty < 0 || tx + w > n || ty + h > n) return { ok: false, reason: 'out_of_bounds' };
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) if (ctx.occupied(tx + i, ty + j)) return { ok: false, reason: 'overlap_building' };
  const x0 = tx * TILE_SIZE, y0 = ty * TILE_SIZE, x1 = x0 + w * TILE_SIZE, y1 = y0 + h * TILE_SIZE;
  // shrink by 0.5 so touching edges (adjacent walls) do not count as overlap
  if (ctx.solid.rectBlocked(x0 + 0.5, y0 + 0.5, x1 - 0.5, y1 - 0.5)) return { ok: false, reason: 'blocked' };
  if (ctx.decor.rectBlocked(x0 + 0.5, y0 + 0.5, x1 - 0.5, y1 - 0.5)) return { ok: false, reason: 'blocked_by_resource' };
  const zone = ctx.restricted?.(x0, y0, x1, y1);
  if (zone) return { ok: false, reason: zone };
  return { ok: true, x: (x0 + x1) / 2, y: (y0 + y1) / 2, w, h };
}
