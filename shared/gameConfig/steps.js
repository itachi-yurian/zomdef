/**
 * Work that comes in steps: a generator that yields again and again, and at the end returns what it has made. Whoever
 * runs it decides how much is done at a time. The page does all of it at once. A server on which others are playing does
 * a little of it in between (backend/src/game/Pieces.js), so that nobody's match stands still.
 */
export function atOnce(steps) {
  for (;;) { const s = steps.next(); if (s.done) return s.value; }
}
