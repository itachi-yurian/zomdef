/**
 * Perks: after every cleared wave each surviving player is offered PERK_CHOICES random perks
 * and keeps one. Each perk stacks up to `max` times. Effects are applied by the server only.
 */
export const PERKS = {
  tough: { name: 'Tough', desc: '+15% max health', max: 3 },
  sharp: { name: 'Sharp', desc: '+10% damage', max: 3 },
  rapid: { name: 'Trigger Happy', desc: 'Attack 12% faster', max: 3 },
  reload: { name: 'Quick Hands', desc: 'Reload 20% faster', max: 2 },
  harvest: { name: 'Lumberjack', desc: '+25% wood, stone and iron', max: 2 },
  scavenger: { name: 'Scavenger', desc: 'Zombies drop ammo more often', max: 2 },
  regen: { name: 'Second Wind', desc: 'Heal 2 HP/s after 3 s without damage', max: 3 },
};
export const PERK_IDS = Object.keys(PERKS);
export const PERK_CHOICES = 3;

/** Combined multipliers for a player's perk stacks ({id: count}). */
export function perkMods(have = {}) {
  const n = (id) => Math.min(have[id] ?? 0, PERKS[id].max);
  return {
    hp: 1 + 0.15 * n('tough'),
    dmg: 1 + 0.1 * n('sharp'),
    interval: 0.88 ** n('rapid'),
    reload: 0.8 ** n('reload'),
    yield: 1 + 0.25 * n('harvest'),
    ammoDrop: 0.12 + 0.1 * n('scavenger'),
    regen: 2 * n('regen'),
  };
}

/** Picks up to PERK_CHOICES different perks that are not maxed out yet. `rng` returns [0,1). */
export function rollPerkOffer(have, rng) {
  const open = PERK_IDS.filter((id) => (have[id] ?? 0) < PERKS[id].max);
  for (let i = open.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [open[i], open[j]] = [open[j], open[i]]; }
  return open.slice(0, PERK_CHOICES);
}
