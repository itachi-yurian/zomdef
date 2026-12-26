import { mapSteps, mapChecksum, CollisionWorld, SOLID_KINDS, DECOR_KINDS } from '@zd/shared';
import { blockTiles } from './FlowField.js';
import { openSteps } from './Pockets.js';

/**
 * The land of a match, and all the server has to know about it before anybody can walk there:
 *   map, checksum
 *   solid          what stands on it: obstacles and resource nodes (for bullets and for building)
 *   move           the same; buildings come in here later (for walking)
 *   decor          what you walk through
 *   blocked, open  the tiles nobody gets over, and those from which a way leads to everywhere else (FlowField, Pockets)
 * This is most of the work of starting a match, so it comes in steps (steps.js).
 */
export function* landSteps(seed, mode, theme, big) {
  const map = yield* mapSteps(seed, mode, theme, big);
  yield;
  const checksum = mapChecksum(map);
  const solid = new CollisionWorld(map.size), move = new CollisionWorld(map.size), decor = new CollisionWorld(map.size), blocked = new Uint8Array(map.n * map.n);
  for (let i = 0; i < map.objects.length; i++) {
    if (i % 300 === 0) yield;
    const o = map.objects[i];
    if (DECOR_KINDS.has(o.kind)) decor.add(o);
    if (!SOLID_KINDS.has(o.kind)) continue;
    solid.add(o);
    move.add(o);
    blockTiles(blocked, map.n, o);
  }
  yield;
  return { map, checksum, solid, move, decor, blocked, open: yield* openSteps(blocked) };
}
