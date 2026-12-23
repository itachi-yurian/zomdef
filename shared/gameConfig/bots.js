import { createRng, hashString } from './rng.js';
import { randomBody } from './cosmetics.js';

/**
 * Bots: computer players that fill empty seats. Always optional (off until the room's leader switches
 * them on) and never in ranked. They play by the players' rules: same speed, health, weapons and bag.
 * `xp`: what beating one pays, compared with beating a person.
 */
export const BOT_SKILLS = {
  easy: { name: 'Easy', xp: 0.35, think: 0.36, react: 0.6, aim: 0.15, turn: 6, lead: 0.25, dodge: 0.25, burst: 0.55 },
  normal: { name: 'Normal', xp: 0.5, think: 0.26, react: 0.36, aim: 0.075, turn: 10, lead: 0.7, dodge: 0.6, burst: 0.8 },
  hard: { name: 'Hard', xp: 0.7, think: 0.18, react: 0.2, aim: 0.03, turn: 17, lead: 1, dodge: 0.92, burst: 1 },
};
export const BOT_SKILL_IDS = Object.keys(BOT_SKILLS);
export const DEFAULT_BOT_SKILL = 'normal';
/** Seats filled (people + bots) when bots are switched on. The leader can pick any other number. */
export const BOT_FILL = Object.freeze({ coop: 4, homes: 4, competitive: 4, brawl: 6, bomb: 8 });

export const BOT_NAMES = [
  'Rusty', 'Pixel', 'Bolt', 'Gizmo', 'Turbo', 'Nacho', 'Waffles', 'Biscuit', 'Ziggy', 'Cosmo', 'Pepper', 'Widget',
  'Sprocket', 'Noodle', 'Buster', 'Echo', 'Tango', 'Maple', 'Pickles', 'Comet', 'Domino', 'Marble', 'Tinker', 'Clover',
];

/** The bots of a room: always the same names and bodies for the same room code, so the lobby and the match agree. */
export function botRoster(code, n) {
  const rng = createRng(hashString(`bots:${code}`)).next, names = [...BOT_NAMES];
  for (let i = names.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [names[i], names[j]] = [names[j], names[i]]; }
  return Array.from({ length: Math.min(n, names.length) }, (_, i) => ({ id: `bot${i + 1}`, name: names[i], look: randomBody(rng) }));
}
