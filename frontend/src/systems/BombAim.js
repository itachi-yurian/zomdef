/**
 * Where the skill bomb goes. Pure maths over what the page knows (no DOM, no drawing), so it can be tested.
 * The server throws it: it gets the direction and the distance, and has the last word on both.
 */
const HAND = 16; // it leaves the hand this far in front of you
const STEP = 10; // the way is looked at in steps like this, as on the server

/**
 * Where a bomb comes down that is thrown from (x, y) in direction `a` to a spot `d` away. Trees, rocks and houses
 * stop it: `blocked(x, y)`.
 * @returns {{x: number, y: number, d: number, hit: boolean}} `hit`: something was in the way
 */
export function landing(x, y, a, d, blocked) {
  const c = Math.cos(a), s = Math.sin(a);
  let ok = Math.min(d, HAND);
  for (let q = HAND; ; q = Math.min(d, q + STEP)) {
    if (q > d) break;
    if (blocked(x + c * q, y + s * q)) return { x: x + c * ok, y: y + s * ok, d: ok, hit: true };
    ok = q;
    if (q >= d) break;
  }
  return { x: x + c * d, y: y + s * d, d, hit: false };
}

/** Thrown straight ahead it sticks to the first one in its way: how far away they are, or `d` when there is nobody. */
export function firstInLine(x, y, a, d, foes) {
  const c = Math.cos(a), s = Math.sin(a);
  for (const f of foes) {
    const along = (f.x - x) * c + (f.y - y) * s, beside = Math.abs((f.y - y) * c - (f.x - x) * s), r = f.r ?? 12;
    if (along > 0 && beside < r) d = Math.min(d, Math.max(HAND, along - Math.sqrt(r * r - beside * beside)));
  }
  return d;
}

/**
 * The aim assist: the spot where the bomb gets the most of them. It goes for one of them (it sticks to them) with as
 * many others around as possible, and thinks ahead: they walk on while it is in the air.
 * @param {{x: number, y: number}} me
 * @param {{x: number, y: number, vx?: number, vy?: number, r?: number, worth?: number}[]} foes `worth`: a boss counts more
 * @param {{range: number, nearest: number, speed: number}} move
 * @param {number} blast how far it reaches where it blows up
 * @param {(x: number, y: number) => boolean} blocked
 * @param {number} late seconds between what you see and the throw
 * @returns {{a: number, d: number, x: number, y: number, n: number} | null} null: nobody it could reach
 */
export function bestSpot(me, foes, move, blast, blocked, late = 0) {
  const at = [];
  for (const f of foes) {
    const t = Math.min(move.range, Math.hypot(f.x - me.x, f.y - me.y)) / move.speed + late;
    const x = f.x + (f.vx ?? 0) * t, y = f.y + (f.vy ?? 0) * t, d = Math.hypot(x - me.x, y - me.y);
    at.push({ x, y, d, r: f.r ?? 12, worth: f.worth ?? 1 });
  }
  let best = null, top = 0;
  for (const p of at) {
    if (p.d - p.r > move.range) continue;
    const d = Math.max(move.nearest, Math.min(move.range, p.d)), a = Math.atan2(p.y - me.y, p.x - me.x), x = me.x + Math.cos(a) * d, y = me.y + Math.sin(a) * d;
    let sum = 0, n = 0;
    for (const q of at) { // (the closer to the middle, the harder it hits)
      const far = Math.max(0, Math.hypot(q.x - x, q.y - y) - q.r) / blast;
      if (far < 1) { sum += q.worth * (1 - 0.5 * far); n++; }
    }
    sum *= 1.12 - 0.12 * (d / move.range); // as good as each other: the one that is closer to you
    if (sum > top && !landing(me.x, me.y, a, d, blocked).hit) { top = sum; best = { a, d, x, y, n }; }
  }
  return best;
}

/** How far you have pulled the button (in pixels) says how far you throw. */
export const PULL = { from: 14, full: 66 };
export const pulledTo = (px, move) => move.nearest + (move.range - move.nearest) * Math.max(0, Math.min(1, (px - PULL.from) / (PULL.full - PULL.from)));
