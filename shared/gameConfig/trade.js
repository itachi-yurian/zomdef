import { AMMO, GEAR, WEAPONS } from './weapons.js';
import { starsPaid } from './gunStars.js';
import { BAG, RES, RES_NAMES } from './rules.js';

/**
 * TRADING in a match: two players of the same side who stand close to each other swap what they carry. Both see the
 * whole deal, both may change either half of it, and nothing moves until both have said yes to exactly the same deal.
 * It is kept and carried out by the server (backend/src/game/Trades.js).
 */
export const TRADE = Object.freeze({
  range: 150, // this close to ask somebody...
  far: 230, // ...and further apart than this it is over
  wait: 15, // seconds somebody has to answer
  again: 3, // seconds before you can ask again
});
/** Where people trade: in the modes in which they gather things and play together. */
export const TRADE_MODES = new Set(['coop', 'homes']);

const worth = (cost) => Object.entries(cost).reduce((sum, [r, n]) => sum + (n * BAG.stack.wood) / BAG.stack[r], 0); // (what comes in smaller stacks is worth more)
const STEP = { wood: 10, stone: 10, iron: 5, gold: 2 };

/**
 * Everything that can change hands: {id, kind, key, name, step, worth}. `key` is what it is called inside its kind,
 * `step` how much one tap moves, `worth` what one of it is worth in wood (bots only make fair deals).
 */
export const GOODS = Object.fromEntries([
  ...RES.map((r) => ({ id: r, kind: 'res', key: r, name: RES_NAMES[r], step: STEP[r], worth: worth({ [r]: 1 }) })),
  ...Object.entries(GEAR).map(([key, g]) => ({ id: key, kind: 'gear', key, name: g.name, step: 1, worth: worth(g.cost) })),
  ...Object.entries(AMMO).map(([key, a]) => ({ id: `a_${key}`, kind: 'ammo', key, name: a.name, step: Math.max(1, Math.floor(a.pack / 2)), worth: worth(a.cost) / a.pack })),
  ...Object.entries(WEAPONS).filter(([, w]) => w.cost).map(([key, w]) => ({ id: `w_${key}`, kind: 'weapon', key, name: w.name, step: 1, worth: worth(w.cost) })),
].map((g) => [g.id, g]));
export const GOODS_IDS = Object.keys(GOODS);

/** What somebody has to give away: {id: how many}, from their {res, reserve, gear, owned} (the way the server sends it to them). */
export function goodsOf({ res, reserve, gear, owned }) {
  const out = {}, of = { res, ammo: reserve, gear };
  for (const g of Object.values(GOODS)) {
    const n = g.kind === 'weapon' ? (owned.includes(g.key) ? 1 : 0) : of[g.kind]?.[g.key] ?? 0;
    if (n > 0) out[g.id] = n;
  }
  return out;
}

/** What all of it is worth together. `stars`: {gun: how many} of whoever gives it, as those have cost something, too. */
export const goodsWorth = (goods, stars = {}) => Object.entries(goods).reduce((sum, [id, n]) => sum + GOODS[id].worth * n + (GOODS[id].kind === 'weapon' ? worth(starsPaid(GOODS[id].key, stars[GOODS[id].key])) : 0), 0);
