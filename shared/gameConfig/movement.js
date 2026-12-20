import { PLAYER } from '../constants/index.js';

const scratch = { x: 0, y: 0 };

/**
 * Advance one player by one movement command.
 * This exact function runs on the server (authoritative) and in the client (prediction),
 * so identical inputs yield identical positions.
 *
 * @param {CollisionWorld} world
 * @param {{x:number,y:number}} p   mutated in place
 * @param {{mx:number,my:number}} cmd  movement intent, each in [-1,1]
 * @param {number} dt seconds
 */
export function stepPlayer(world, p, cmd, dt) {
  let mx = cmd.mx, my = cmd.my;
  const len = Math.hypot(mx, my);
  if (len < 1e-6) return p;
  // Normalise so diagonals are not faster; analog sticks may be < 1 (partial speed).
  const scale = Math.min(1, len) / len;
  mx *= scale;
  my *= scale;
  // `speedMult` is set while riding a vehicle (the client mirrors it from its private state).
  const dist = PLAYER.speed * (p.speedMult ?? 1) * dt;
  world.resolveCircle(p.x + mx * dist, p.y + my * dist, PLAYER.radius, scratch);
  p.x = scratch.x;
  p.y = scratch.y;
  return p;
}
