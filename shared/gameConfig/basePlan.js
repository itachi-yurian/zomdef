/**
 * How a base is laid out around a crystal, in tiles from the crystal's corner (it covers 0..1 both ways). The computer
 * players build like this, and the build assist shows it to people.
 */
export const BASE = Object.freeze({
  from: -3, to: 4, // the wall is a square of 8 x 8 tiles …
  door: 0, // … with an opening for a gate in the middle of its lower side (this tile and the next one)
});

/**
 * The tiles of that wall one after the other, clockwise from the upper left corner, without the opening.
 * `out`: the same square, this many tiles further out (a second wall, or traps in front of it).
 */
export function ringTiles(out = 0) {
  const a = BASE.from - out, b = BASE.to + out, tiles = [];
  for (let x = a; x <= b; x++) tiles.push([x, a]);
  for (let y = a + 1; y <= b; y++) tiles.push([b, y]);
  for (let x = b - 1; x >= a; x--) if (x !== BASE.door && x !== BASE.door + 1) tiles.push([x, b]);
  for (let y = b - 1; y > a; y--) tiles.push([a, y]);
  return tiles;
}
