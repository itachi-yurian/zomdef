import { BASE, BUILDINGS, RULES, TILE_SIZE, buildingSize, ringTiles } from '@zd/shared';

/**
 * The build assist: where the next thing goes. Pure maths over what the page knows (no DOM, no drawing), so it can be
 * tested. The server has the last word on every single one.
 *
 * `c`, what it has to know:
 *   me: {x, y}, aim: the direction you look in
 *   core: {tx, ty} of your crystal, or null
 *   threat: the direction (seen from the crystal) in which they come, or null
 *   last: your last stroke {tx, ty, dx, dy}: the next piece goes on from there, or null
 *   rot: 0 or 1 if you have turned a gate yourself, else null
 *   free(type, tx, ty, rot): is there room?
 *   can(type, tx, ty, rot): … close enough to you, with nobody standing there?
 *   wall(tx, ty): is that one of your walls or gates?
 */
const GUNS = [[2, -2], [-2, 2], [2, 2], [-2, -2]], GUNS_OUT = [[-6, 0], [6, 0], [0, -6], [5, 6], [-5, 6], [5, -6], [-5, -6]];
const USEFUL = [[0, -2], [-2, 0], [2, 0]], USEFUL_OUT = [[-6, -4], [6, -4], [-6, 3], [6, 3]];

export const isWall = (type) => type.endsWith('_wall');
export const isGate = (type) => !!BUILDINGS[type].gate;
export const isSmall = (type) => BUILDINGS[type].size[0] === 1; // (walls and traps: they come in rows)

const apart = (a, b) => Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b)));
const byAngle = (spots, threat, sign) => (threat === null ? spots : [...spots].sort((p, q) => sign * (apart(Math.atan2(p[1], p[0]), threat) - apart(Math.atan2(q[1], q[0]), threat))));

/** A wall begins at the side they come from (when it is a corner: at the first of its two sides), then goes around. */
function ringFrom(out, threat) {
  const ring = ringTiles(out);
  if (threat === null) return ring;
  const n = BASE.to - BASE.from + 2 * out, k = (threat / (Math.PI / 2) + 5) % 4, f = k % 1; // 0 up, 1 right, 2 down, 3 left
  const side = (f > 0.25 && f < 0.75 ? Math.floor(k) : Math.round(k)) % 4, at = side * n - (side === 3 ? 2 : 0);
  return [...ring.slice(at), ...ring.slice(0, at)];
}

/** The plan for one kind of building: its places in order, layer by layer, in tiles from the crystal's corner. */
export function planFor(type, threat = null) {
  const def = BUILDINGS[type];
  if (isGate(type)) return [[[BASE.door, BASE.to]], [[BASE.door, BASE.to + 1]]];
  if (isWall(type)) return [ringFrom(0, threat), ringFrom(1, threat)];
  if (def.mine) return [ringFrom(4, threat).filter((_, i) => i % 3 === 1)];
  if (def.trap) return [ringFrom(2, threat), ringFrom(3, threat)];
  if (def.turret || def.frost) return [byAngle(GUNS, threat, 1), byAngle(GUNS_OUT, threat, 1)];
  return [byAngle(USEFUL, threat, -1), byAngle(USEFUL_OUT, threat, -1)];
}

/** Is the crystal at most this far away? (And a gate that you have turned is not the one of the plan.) */
const near = (c, far) => !!c.core && c.rot !== 1 && Math.hypot((c.core.tx + 1) * TILE_SIZE - c.me.x, (c.core.ty + 1) * TILE_SIZE - c.me.y) <= far;
const inSight = (c) => near(c, RULES.buildRange + 11 * TILE_SIZE); // the plan shows
const atHome = (c) => near(c, RULES.buildRange + 2 * TILE_SIZE); // what you build belongs to it

/** The first layer of the plan that is not finished yet: its free places (also those that are too far away right now). */
export function openSpots(type, c) {
  if (!inSight(c)) return [];
  for (const layer of planFor(type, c.threat)) {
    const open = layer.map(([x, y]) => [c.core.tx + x, c.core.ty + y]).filter(([x, y]) => c.free(type, x, y, 0));
    if (open.length) return open;
  }
  return [];
}

/**
 * Where the next one goes: on from your last stroke, else the next place of the plan, else in front of you.
 * One layer after the other: when all that is left of a wall is where somebody stands, it is that place (and it can't be
 * built there right now), not the beginning of a second wall.
 */
export function nextSpot(type, c) {
  const on = c.last && isSmall(type) ? goOn(type, c) : null;
  if (on) return on;
  const open = atHome(c) ? openSpots(type, c) : [], [w, h] = BUILDINGS[type].size;
  if (!open.length) return frontSpot(type, c);
  const far = ([x, y]) => Math.hypot((x + w / 2) * TILE_SIZE - c.me.x, (y + h / 2) * TILE_SIZE - c.me.y);
  return [...(open.find(([x, y]) => c.can(type, x, y, 0)) ?? open.reduce((a, b) => (far(b) < far(a) ? b : a))), 0];
}

/** On from the last piece you have placed yourself: along the wall around the crystal, or straight on. */
function goOn(type, c) {
  const { tx, ty, dx, dy } = c.last;
  if (isWall(type) && atHome(c)) {
    for (const out of [0, 1]) {
      const ring = ringTiles(out), n = ring.length, i = ring.findIndex(([x, y]) => c.core.tx + x === tx && c.core.ty + y === ty);
      if (i < 0) continue;
      const [nx, ny] = ring[(i + 1) % n], step = (c.core.tx + nx - tx) * dx + (c.core.ty + ny - ty) * dy < 0 ? -1 : 1;
      for (let k = 1; k < n; k++) {
        const [x, y] = ring[(i + step * k + n * n) % n];
        if (c.can(type, c.core.tx + x, c.core.ty + y, 0)) return [c.core.tx + x, c.core.ty + y, 0];
      }
    }
  }
  if (dx || dy) for (let k = 1; k <= 3; k++) if (c.can(type, tx + dx * k, ty + dy * k, 0)) return [tx + dx * k, ty + dy * k, 0];
  return null;
}

/** In front of you. When that is taken, beside it: several walls become a wall across your way. `any`: whatever is there. */
export function frontSpot(type, c, any = false) {
  const cos = Math.cos(c.aim), sin = Math.sin(c.aim), side = Math.abs(cos) >= Math.abs(sin); // you look to the left or right
  const rot = isGate(type) ? c.rot ?? (side ? 1 : 0) : 0, [w, h] = buildingSize(type, rot), far = 40 + (side ? w : h) * (TILE_SIZE / 2);
  const tx = Math.round((c.me.x + cos * far) / TILE_SIZE - w / 2), ty = Math.round((c.me.y + sin * far) / TILE_SIZE - h / 2);
  for (const q of [0, 1, -1, 2, -2, 3, -3, 4, -4]) if (c.can(type, side ? tx : tx + q, side ? ty + q : ty, rot)) return [side ? tx : tx + q, side ? ty + q : ty, rot];
  return any ? [tx, ty, rot] : null;
}

/** The tile somebody means with exactly this point of the map. */
export function exactSpot(type, x, y, rot = 0) {
  const [w, h] = buildingSize(type, rot);
  return [Math.round(x / TILE_SIZE - w / 2), Math.round(y / TILE_SIZE - h / 2), rot];
}

/**
 * Fingers are thick: the best place close to the point they have touched. `pull` (in tiles): how strongly the places of
 * the plan attract it; the end of a wall does so, too, a little less.
 */
export function snapSpot(type, x, y, c, pull = 1) {
  const gate = isGate(type), wall = isWall(type), plan = new Set(openSpots(type, c).map(([a, b]) => `${a},${b}`));
  let best = null, top = 2.3;
  for (const rot of gate && c.rot === null ? [0, 1] : [c.rot ?? 0]) {
    const [w, h] = buildingSize(type, rot), fx = x / TILE_SIZE - w / 2, fy = y / TILE_SIZE - h / 2, x0 = Math.round(fx), y0 = Math.round(fy);
    for (let ty = y0 - 2; ty <= y0 + 2; ty++) for (let tx = x0 - 2; tx <= x0 + 2; tx++) {
      let s = Math.hypot(tx - fx, ty - fy) + rot * 0.01;
      if (rot === 0 && plan.has(`${tx},${ty}`)) s -= pull;
      else if (wall && (c.wall(tx - 1, ty) || c.wall(tx + 1, ty) || c.wall(tx, ty - 1) || c.wall(tx, ty + 1))) s -= pull * 0.5;
      else if (gate) s -= pull * 0.5 * (rot ? c.wall(tx, ty - 1) + c.wall(tx, ty + 2) : c.wall(tx - 1, ty) + c.wall(tx + 2, ty)); // (a gate belongs between two walls)
      if (s < top && c.can(type, tx, ty, rot)) { top = s; best = [tx, ty, rot]; }
    }
  }
  return best;
}

/**
 * The tiles of a row that is drawn from tile `a` to tile `b`: straight, or around one corner if the end is well off that
 * line. `first`: 'x' or 'y', the way the finger went first.
 */
export function rowTiles([ax, ay], [bx, by], first = null, most = RULES.rowMost) {
  const dx = Math.abs(bx - ax), dy = Math.abs(by - ay), long = dx >= dy ? 'x' : 'y', out = [[ax, ay]];
  let x = ax, y = ay;
  const walk = (axis) => {
    while (out.length < most && (axis === 'x' ? x !== bx : y !== by)) {
      if (axis === 'x') x += Math.sign(bx - x); else y += Math.sign(by - y);
      out.push([x, y]);
    }
  };
  if (Math.min(dx, dy) < 2) { walk(long); return out; }
  const one = first ?? long;
  walk(one); walk(one === 'x' ? 'y' : 'x');
  return out;
}

/** Does this tile belong to the opening for the gate? Rows of walls leave it free. */
export const inDoor = (core, tx, ty) => !!core && (tx === core.tx + BASE.door || tx === core.tx + BASE.door + 1) && (ty === core.ty + BASE.to || ty === core.ty + BASE.to + 1);
