/**
 * THE HELICOPTER (Co-op and Homes, on the big map). Once a team has cleared `waves` waves in this match it comes, lands far
 * away (`map.landing`, see bigMap.js) and waits there until the end of the match. Whoever gets in is rescued: they win, with
 * more XP and more rank points (see rankDelta). The place lies in a belt of gas that nobody gets through on foot: it takes
 * a ride, your own or a friend's.
 */
export const HELI = Object.freeze({
  waves: 5,
  fly: 14, // seconds from the call until it stands on its pad
  reach: 92, // this close to the middle of the pad...
  hold: 1.2, // ...whoever holds Use for so many seconds is in
  xp: 0.25, // that much more XP for everything they did in the match
  rp: 20, rpLeast: 5, rpMost: 70, // rank points: on top of what the waves are worth, never less than, never more than
  body: [[0, 40], [-46, 24], [-88, 13]], // nobody walks through it: circles along its axis, [how far in front of the middle, radius]
});

/** What the gas takes from somebody on foot, in shares of their full health per second: more and more, the longer they are in it. */
export const gasShare = (seconds) => 0.15 * (1 + seconds);
/** Is this spot in the belt of gas around the landing place `l`? */
export function inGas(l, x, y) {
  const d2 = (x - l.x) ** 2 + (y - l.y) ** 2;
  return d2 > l.clear * l.clear && d2 < l.gas * l.gas;
}
/** The helicopter on its pad, as colliders. */
export const heliBody = (l) => HELI.body.map(([d, r], i) => ({ id: `heli${i}`, kind: 'heli', x: l.x + Math.cos(l.a) * d, y: l.y + Math.sin(l.a) * d, r }));
