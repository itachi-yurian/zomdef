import { PLAYER } from '../constants/index.js';

const scratch = { x: 0, y: 0 };

/**
 * Dash: a quick burst in the direction you move (or aim, standing still). For `ticks` commands the
 * player moves at `speed` whatever the stick says, and can't be hurt for `iframes` seconds (the server
 * applies that part). Timers count commands, not wall time, so the server and the predicting client
 * agree exactly on when the next dash is ready.
 */
export const DASH = Object.freeze({ speed: 500, ticks: 4, cooldownTicks: 50, iframes: 0.25 });

/** Runs once for EVERY command (also while dead or frozen), before stepPlayer, on both sides. */
export function tickDash(p) {
  if (p.dashCd > 0) p.dashCd--;
}

/** Dash timers as a small array (the client keeps one per pending command to replay from). */
export function dashState(p) { return [p.dashT ?? 0, p.dashCd ?? 0, p.dashX ?? 0, p.dashY ?? 0]; }
export function setDashState(p, s) { p.dashT = s[0]; p.dashCd = s[1]; p.dashX = s[2]; p.dashY = s[3]; }

/**
 * Advance one player by one movement command.
 * This exact function runs on the server (authoritative) and in the client (prediction),
 * so identical inputs yield identical positions.
 *
 * @param {CollisionWorld} world
 * @param {{x:number,y:number}} p   mutated in place
 * @param {{mx:number,my:number,aim?:number,dash?:boolean}} cmd  movement intent, each in [-1,1]
 * @param {number} dt seconds
 */
export function stepPlayer(world, p, cmd, dt) {
  let mx = cmd.mx, my = cmd.my;
  const len = Math.hypot(mx, my);
  if (cmd.dash && !(p.dashCd > 0) && !(p.dashT > 0) && !p.riding) { // start a dash
    if (len > 0.1) { p.dashX = mx / len; p.dashY = my / len; } else { p.dashX = Math.cos(cmd.aim ?? 0); p.dashY = Math.sin(cmd.aim ?? 0); }
    p.dashT = DASH.ticks;
    p.dashCd = DASH.cooldownTicks;
    p.dashStarted = true; // the server turns this into i-frames and an effect
  }
  if (p.dashT > 0) { // dashing: two half steps so a fast dash can't skip through a thin obstacle
    p.dashT--;
    const half = (DASH.speed * dt) / 2;
    for (let i = 0; i < 2; i++) {
      world.resolveCircle(p.x + p.dashX * half, p.y + p.dashY * half, PLAYER.radius, scratch);
      p.x = scratch.x;
      p.y = scratch.y;
    }
    return p;
  }
  if (len < 1e-6) return p;
  // Normalise so diagonals are not faster; analog sticks may be < 1 (partial speed).
  const scale = Math.min(1, len) / len;
  mx *= scale;
  my *= scale;
  // `speedMult` is set while riding a vehicle (the client mirrors it from its private state).
  const dist = PLAYER.speed * (p.speedMult ?? 1) * (world.wade ? world.wade(p.x, p.y) : 1) * dt;
  world.resolveCircle(p.x + mx * dist, p.y + my * dist, PLAYER.radius, scratch);
  p.x = scratch.x;
  p.y = scratch.y;
  return p;
}
