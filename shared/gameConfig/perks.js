/**
 * Wave abilities (perks): after every boss wave each surviving player is offered PERK_CHOICES
 * random abilities and keeps one. Each stacks up to `max` times. Effects are applied by the server only.
 */
export const PERKS = {
  tough: { name: 'Tough', desc: '+20% max health', max: 3 },
  sharp: { name: 'Sharp', desc: '+15% damage, for your turrets too', max: 3 },
  rapid: { name: 'Trigger Happy', desc: 'Attack 15% faster', max: 3 },
  reload: { name: 'Quick Hands', desc: 'Reload 25% faster', max: 2 },
  harvest: { name: 'Lumberjack', desc: '+35% wood, stone, steel and gold', max: 2 },
  scavenger: { name: 'Scavenger', desc: 'Zombies drop ammo more often', max: 2 },
  regen: { name: 'Second Wind', desc: 'Heal 3 HP/s after 3 s without damage', max: 3 },
  armor: { name: 'Thick Skin', desc: 'Take 12% less damage', max: 3 },
  vampire: { name: 'Bloodthirst', desc: 'Heal 4 HP for every kill', max: 2 },
  packrat: { name: 'Pack Rat', desc: '+2 bag slots', max: 2 },
};
export const PERK_IDS = Object.keys(PERKS);
export const PERK_CHOICES = 3;

/** Combined multipliers for a player's perk stacks ({id: count}). */
export function perkMods(have = {}) {
  const n = (id) => Math.min(have[id] ?? 0, PERKS[id].max);
  return {
    hp: 1 + 0.2 * n('tough'),
    dmg: 1 + 0.15 * n('sharp'),
    interval: 0.85 ** n('rapid'),
    reload: 0.75 ** n('reload'),
    yield: 1 + 0.35 * n('harvest'),
    ammoDrop: 0.1 + 0.1 * n('scavenger'),
    regen: 3 * n('regen'),
    armor: 0.88 ** n('armor'),
    vampire: 4 * n('vampire'),
    slots: 2 * n('packrat'),
  };
}

/** Picks up to PERK_CHOICES different perks that are not maxed out yet. `rng` returns [0,1). */
export function rollPerkOffer(have, rng) {
  const open = PERK_IDS.filter((id) => (have[id] ?? 0) < PERKS[id].max);
  for (let i = open.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [open[i], open[j]] = [open[j], open[i]]; }
  return open.slice(0, PERK_CHOICES);
}
