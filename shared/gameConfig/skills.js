import { CLASSES, CLASS_IDS, CLASS_LEVEL, MEND_RADIUS, classMods } from './classes.js';
import { RULES } from './rules.js';
import { CRIT_MULT } from './weapons.js';

/**
 * THE SKILL TREE. Every level from 2 to RULES.maxPlayerLevel gives one skill point. Points go into
 *   - the trunk: three columns for everybody (TRUNK), and
 *   - from level CLASS_LEVEL on the branches: every class has two paths (PATHS), and the first point in one of them
 *     closes the other. What is on a path works while you play that class.
 * All of it is paid from the same points. A skill opens once the one above it has a point; the last one of a path is
 * the big one, and it opens when everything above it is full. RESET_PRICE coins bring all points back. Where everybody
 * is equally strong (see isEven) and in the training the tree does nothing.
 *
 * A skill has `max` points, and `v` = `per` × points in it says how strong it is: `say(v)` in words, `mods(v)` for the
 * player (see playerMods), `move(m, v)` for the special move of the class (see moveOf).
 */
export const RESET_PRICE = 100;

const pct = (part) => `${Math.round(part * 1000) / 10}%`;
const sec = (n) => `${Math.round(n * 10) / 10}\u00a0s`;

export const SKILLS = {
  // ---- the trunk ------------------------------------------------------------------------------------------------
  sharp: { name: 'Sharp', icon: 'swords', max: 3, per: 0.05, say: (v) => `+${pct(v)} damage, for your turrets and traps too`, mods: (v) => ({ dmg: 1 + v }) },
  hands: { name: 'Quick Hands', icon: 'reload', max: 2, per: 0.12, say: (v) => `Reload ${pct(v)} faster`, mods: (v) => ({ reload: 1 - v }) },
  trigger: { name: 'Trigger Happy', icon: 'smg', max: 3, per: 0.05, say: (v) => `Shoot and hit ${pct(v)} faster`, mods: (v) => ({ interval: 1 - v }) },
  tough: { name: 'Tough', icon: 'heart', max: 3, per: 0.07, say: (v) => `+${pct(v)} health`, mods: (v) => ({ hp: 1 + v }) },
  wind: { name: 'Second Wind', icon: 'medkit', max: 2, per: 1.5, say: (v) => `Heal ${v} health a second when nothing has hurt you for 3\u00a0s`, mods: (v) => ({ regen: v }) },
  skin: { name: 'Thick Skin', icon: 'armor', max: 3, per: 0.04, say: (v) => `Take ${pct(v)} less damage`, mods: (v) => ({ armor: 1 - v }) },
  lumber: { name: 'Lumberjack', icon: 'axe', max: 2, per: 0.17, say: (v) => `+${pct(v)} wood, stone, steel and gold`, mods: (v) => ({ yield: 1 + v }) },
  pack: { name: 'Pack Rat', icon: 'bag', max: 2, per: 1, say: (v) => `+${v} bag slot${v > 1 ? 's' : ''}`, mods: (v) => ({ slots: v }) },
  scavenger: { name: 'Scavenger', icon: 'ammo', max: 2, per: 0.05, say: (v) => `${pct(0.1 + v)} of your zombies drop ammo (10% without this)`, mods: (v) => ({ ammoDrop: v }) },

  // ---- Medic ----------------------------------------------------------------------------------------------------
  medicine: { name: 'Strong Medicine', icon: 'medkit', max: 3, per: 0.15, say: (v) => `Your circle heals ${pct(v)} more`, move: (m, v) => { m.heal *= 1 + v; } },
  wide: { name: 'Wide Circle', icon: 'circle', max: 3, per: 0.1, say: (v) => `Your circle is ${pct(v)} bigger`, move: (m, v) => { m.radius *= 1 + v; } },
  supplies: { name: 'Fresh Supplies', icon: 'clock', max: 2, per: 4, say: (v) => `Your circle is ready ${sec(v)} sooner`, move: (m, v) => { m.cooldown -= v; } },
  angel: { name: 'Guardian Angel', icon: 'wings', max: 1, per: 1, say: () => 'Whoever is knocked down in your circle gets back up without help, even you', move: (m) => { m.lift = true; } },
  burning: { name: 'Burning Light', icon: 'flame', max: 3, per: 0.25, say: (v) => `Your circle burns zombies ${pct(v)} harder`, move: (m, v) => { m.burn *= 1 + v; } },
  blood: { name: 'Bloodthirst', icon: 'blood', max: 3, per: 3, say: (v) => `Every zombie you beat gives you ${v} health back`, mods: (v) => ({ vampire: v }) },
  adrenaline: { name: 'Adrenaline', icon: 'antidote', max: 2, per: 0.1, say: (v) => `+${pct(v)} damage while your circle is there`, move: (m, v) => { m.boost = 1 + v; } },
  walk: { name: 'Walking Circle', icon: 'boot', max: 1, per: 1, say: () => 'Your circle walks with you', move: (m) => { m.follow = true; } },

  // ---- Engineer -------------------------------------------------------------------------------------------------
  solid: { name: 'Solid Work', icon: 'wall', max: 3, per: 0.15, say: (v) => `What you build has ${pct(v)} more health, and you have ${pct(v / 3)} more`, mods: (v) => ({ solid: 1 + v, hp: 1 + v / 3 }) },
  thrifty: { name: 'Thrifty', icon: 'coin', max: 3, per: 0.05, say: (v) => `Building, upgrading and repairing cost you ${pct(v)} less again`, mods: (v) => ({ build: 1 - v }) },
  repairs: { name: 'Master Repairs', icon: 'wrench', max: 2, per: 0.15, say: (v) => `A repair reaches further (${Math.round(MEND_RADIUS + 200 * v)} instead of ${MEND_RADIUS}) and mends ${pct(v)} more of what is around`, mods: (v) => ({ mend: v, mendFar: 200 * v }) },
  selffix: { name: 'Self-Repair', icon: 'gear', max: 1, per: 0.01, say: (v) => `Everything you have built mends itself: ${pct(v)} every second`, mods: (v) => ({ fix: v }) },
  barrels: { name: 'Big Barrels', icon: 'mini_turret', max: 3, per: 0.08, say: (v) => `Your mini turret hits ${pct(v)} harder`, move: (m, v) => { m.damage *= 1 + v; } },
  battery: { name: 'Big Battery', icon: 'battery', max: 3, per: 2, say: (v) => `Your mini turret stays ${sec(v)} longer`, move: (m, v) => { m.seconds += v; } },
  towers: { name: 'Tuned Towers', icon: 'tower', max: 2, per: 0.05, say: (v) => `Your turrets, traps and mines hit ${pct(v)} harder`, mods: (v) => ({ towers: 1 + v }) },
  twins: { name: 'Twin Turrets', icon: 'twins', max: 1, per: 1, say: () => 'You drop two mini turrets at once', move: (m) => { m.count = 2; } },

  // ---- Tank -----------------------------------------------------------------------------------------------------
  longshield: { name: 'Long Shield', icon: 'shield', max: 3, per: 1, say: (v) => `Your shield lasts ${sec(v)} longer`, move: (m, v) => { m.seconds += v; } },
  iron: { name: 'Iron Skin', icon: 'armor', max: 3, per: 0.04, say: (v) => `Take ${pct(v)} less damage, all the time`, mods: (v) => ({ armor: 1 - v }) },
  again: { name: 'Quick Shield', icon: 'clock', max: 2, per: 3, say: (v) => `Your shield is ready ${sec(v)} sooner`, move: (m, v) => { m.cooldown -= v; } },
  cover: { name: 'Stand Behind Me', icon: 'users', max: 1, per: 1, say: () => 'While your shield is up, friends close to you take only half the damage', move: (m) => { m.cover = { radius: 150, part: 0.5 }; } },
  spikes: { name: 'Spikes', icon: 'spikes', max: 3, per: 0.4, say: (v) => `Zombies that bite into your shield get hurt ${pct(v)} more`, move: (m, v) => { m.thorns *= 1 + v; } },
  heavy: { name: 'Heavy Hands', icon: 'fist', max: 3, per: 0.12, say: (v) => `Bats, blades and tools hit ${pct(v)} harder`, mods: (v) => ({ melee: 1 + v }) },
  feet: { name: 'Light Feet', icon: 'dash', max: 2, per: 0.03, say: (v) => `Walk ${pct(v)} faster`, mods: (v) => ({ speed: 1 + v }) },
  shock: { name: 'Shockwave', icon: 'shock', max: 1, per: 1, say: () => 'Your shield starts with a shockwave that throws zombies back', move: (m) => { m.shock = { radius: 170, damage: 60, kb: 130 }; } },

  // ---- Soldier --------------------------------------------------------------------------------------------------
  longrage: { name: 'Long Rage', icon: 'rage', max: 3, per: 1, say: (v) => `Your rage lasts ${sec(v)} longer`, move: (m, v) => { m.seconds += v; } },
  nopain: { name: 'No Pain', icon: 'heart', max: 3, per: 0.1, say: (v) => `Take ${pct(v)} less damage in a rage`, move: (m, v) => { m.armor = 1 - v; } },
  temper: { name: 'Hot Temper', icon: 'flame', max: 2, per: 4, say: (v) => `Your rage is ready ${sec(v)} sooner`, move: (m, v) => { m.cooldown -= v; } },
  rush: { name: 'Blood Rush', icon: 'skull', max: 1, per: 0.5, say: (v) => `Every zombie you beat makes your rage ${sec(v)} longer, up to 6\u00a0s`, move: (m, v) => { m.more = v; m.moreMost = 6; } },
  eye: { name: 'Good Eye', icon: 'crosshair', max: 3, per: 0.03, say: (v) => `+${pct(v)} chance of a critical hit`, mods: (v) => ({ crit: v }) },
  weak: { name: 'Weak Spots', icon: 'zombie', max: 3, per: 0.1, say: (v) => `Critical hits hurt ${pct(v)} more`, mods: (v) => ({ critMult: 1 + v }) },
  pockets: { name: 'Full Pockets', icon: 'ammo_rifle', max: 2, per: 0.15, say: (v) => `Carry ${pct(v)} more ammo`, mods: (v) => ({ ammo: 1 + v }) },
  through: { name: 'Straight Through', icon: 'ammo_sniper', max: 1, per: 1, say: () => 'Your bullets fly through the first zombie and hit the next one too', mods: (v) => ({ pierce: v }) },

  // ---- Demolisher -----------------------------------------------------------------------------------------------
  powder: { name: 'More Powder', icon: 'bomb', max: 3, per: 0.12, say: (v) => `Your sticky bomb hits ${pct(v)} harder`, move: (m, v) => { m.damage *= 1 + v; } },
  bigbang: { name: 'Big Bang', icon: 'boom', max: 3, per: 0.08, say: (v) => `Your sticky bomb blows up ${pct(v)} bigger`, move: (m, v) => { m.radius *= 1 + v; } },
  fuse: { name: 'Next One!', icon: 'clock', max: 2, per: 3, say: (v) => `Your sticky bomb is ready ${sec(v)} sooner`, move: (m, v) => { m.cooldown -= v; } },
  cluster: { name: 'Cluster Bomb', icon: 'cluster', max: 1, per: 3, say: (v) => `Your sticky bomb bursts into ${v} small ones`, move: (m, v) => { m.cluster = { count: v, damage: 0.35, radius: 0.6 }; } },
  hot: { name: 'Hot Stuff', icon: 'rocket_launcher', max: 3, per: 0.08, say: (v) => `Your grenades, rockets and mines hit ${pct(v)} harder`, mods: (v) => ({ boom: 1 + v }) },
  daze: { name: 'Dazed', icon: 'star', max: 3, per: 1, say: (v) => `Your explosions slow zombies down for ${sec(v)}`, mods: (v) => ({ daze: v }) },
  finds: { name: 'Lucky Finds', icon: 'grenade', max: 2, per: 0.02, say: (v) => `${pct(v)} of your zombies drop a grenade, or a rocket if you have a launcher`, mods: (v) => ({ bombDrop: v }) },
  chain: { name: 'Chain Reaction', icon: 'exploder', max: 1, per: 1, say: () => 'Zombies that your explosions kill blow up as well', mods: (v) => ({ chain: v }) },
};

/** For everybody: three columns, from top to bottom. */
export const TRUNK = [
  { id: 'fight', name: 'Fight', skills: ['sharp', 'hands', 'trigger'] },
  { id: 'survive', name: 'Survive', skills: ['tough', 'wind', 'skin'] },
  { id: 'loot', name: 'Loot', skills: ['lumber', 'pack', 'scavenger'] },
];

/** Two ways to play each class; the last skill is the big one. */
export const PATHS = {
  medic: [
    { id: 'healer', name: 'Healer', text: 'Nobody stays down', skills: ['medicine', 'wide', 'supplies', 'angel'] },
    { id: 'fighter', name: 'Fighter', text: 'Heals in the middle of the fight', skills: ['burning', 'blood', 'adrenaline', 'walk'] },
  ],
  engineer: [
    { id: 'builder', name: 'Builder', text: 'A base that holds', skills: ['solid', 'thrifty', 'repairs', 'selffix'] },
    { id: 'gunner', name: 'Gunner', text: 'Turrets do the work', skills: ['barrels', 'battery', 'towers', 'twins'] },
  ],
  tank: [
    { id: 'guardian', name: 'Guardian', text: 'Protects the team', skills: ['longshield', 'iron', 'again', 'cover'] },
    { id: 'brawler', name: 'Brawler', text: 'Right into the horde', skills: ['spikes', 'heavy', 'feet', 'shock'] },
  ],
  soldier: [
    { id: 'berserker', name: 'Berserker', text: 'Rage without end', skills: ['longrage', 'nopain', 'temper', 'rush'] },
    { id: 'marksman', name: 'Marksman', text: 'Every shot counts', skills: ['eye', 'weak', 'pockets', 'through'] },
  ],
  demolisher: [
    { id: 'bomber', name: 'Bomber', text: 'All about the sticky bomb', skills: ['powder', 'bigbang', 'fuse', 'cluster'] },
    { id: 'grenadier', name: 'Grenadier', text: 'Grenades, rockets and mines', skills: ['hot', 'daze', 'finds', 'chain'] },
  ],
};

// Where each skill hangs in the tree. This order is also how skills are saved (skillNumbers): new ones go at the end of a group.
const GROUPS = { trunk: TRUNK.flatMap((c) => c.skills), ...Object.fromEntries(CLASS_IDS.map((c) => [c, PATHS[c].flatMap((p) => p.skills)])) };
const hang = (line, cls = null) => line.skills.forEach((id, i) => Object.assign(SKILLS[id], { id, cls, path: cls && line.id, above: line.skills.slice(0, i), big: !!cls && i === line.skills.length - 1 }));
TRUNK.forEach((c) => hang(c));
for (const c of CLASS_IDS) PATHS[c].forEach((p) => hang(p, c));
export const SKILL_IDS = Object.values(GROUPS).flat();
/** The parts of the tree that are saved as one number each. */
export const SKILL_GROUPS = Object.keys(GROUPS);

// ---- points -------------------------------------------------------------------------------------------------------
/** How many points somebody of this level has got so far. */
export const skillPoints = (level) => Math.max(0, Math.min(RULES.maxPlayerLevel, Math.floor(level) || 1) - 1);
export const LAST_POINT_LEVEL = RULES.maxPlayerLevel;
/** How many of them are in the tree ({id: points}); with `ids` only in those skills. */
export const spentPoints = (skills = {}, ids = SKILL_IDS) => ids.reduce((n, id) => n + (skills[id] ?? 0), 0);
export const freePoints = (skills, level) => Math.max(0, skillPoints(level) - spentPoints(skills));

/** The path somebody has taken in a class ('healer'), or null while both are open. */
export const pathOf = (skills, cls) => PATHS[cls]?.find((p) => spentPoints(skills, p.skills) > 0)?.id ?? null;

const full = (skills, id) => (skills[id] ?? 0) >= SKILLS[id].max;

/** Why a point can't go into this skill right now, or null if it can. */
export function skillBlocked(skills, id, level) {
  const s = Object.hasOwn(SKILLS, id) ? SKILLS[id] : null;
  if (!s) return 'unknown_skill';
  if (full(skills, id)) return 'skill_full';
  if (s.cls && level < CLASS_LEVEL) return 'level_too_low';
  const taken = s.cls && pathOf(skills, s.cls);
  if (taken && taken !== s.path) return 'other_path';
  if (s.big ? !s.above.every((a) => full(skills, a)) : s.above.length && !skills[s.above.at(-1)]) return s.big ? 'above_not_full' : 'above_empty';
  return freePoints(skills, level) > 0 ? null : 'no_points';
}

/** `skills` with one more point in `id` (ask skillBlocked first). */
export const learnSkill = (skills, id) => ({ ...skills, [id]: (skills[id] ?? 0) + 1 });

/** What somebody of this level can really have of `skills`: whatever breaks a rule or is too much is left out. */
export function fitSkills(skills, level) {
  let out = {};
  for (const id of SKILL_IDS) for (let n = Math.floor(skills?.[id]) || 0; n > 0 && !skillBlocked(out, id, level); n--) out = learnSkill(out, id);
  return out;
}

// ---- saving: one number for every group, two bits for every skill ---------------------------------------------------
/** {trunk: n, medic: n, …} */
export const skillNumbers = (skills = {}) => Object.fromEntries(SKILL_GROUPS.map((g) => [g, GROUPS[g].reduce((n, id, i) => n | (Math.min(3, skills[id] ?? 0) << (2 * i)), 0)]));
/** ...and back. Not checked: see fitSkills. */
export function readSkillNumbers(numbers) {
  const out = {};
  for (const g of SKILL_GROUPS) GROUPS[g].forEach((id, i) => { const n = ((numbers?.[g] ?? 0) >> (2 * i)) & 3; if (n) out[id] = Math.min(n, SKILLS[id].max); });
  return out;
}

// ---- what they do -------------------------------------------------------------------------------------------------
/** What a skill does with `n` points in it, in words. */
export const skillText = (id, n) => SKILLS[id].say(Math.round(SKILLS[id].per * n * 1e6) / 1e6);

/**
 * Everything that can change how somebody plays. With 1 something is as usual, and changes multiply; the others start
 * low and changes add up (ammoDrop: the chance that a zombie drops ammo).
 */
const USUAL = {
  hp: 1, speed: 1, dmg: 1, armor: 1, interval: 1, reload: 1, ammo: 1, yield: 1, blast: 1, revive: 1, build: 1, melee: 1, towers: 1, solid: 1, boom: 1, critMult: 1,
  regen: 0, mend: 0, mendFar: 0, vampire: 0, slots: 0, crit: 0, pierce: 0, fix: 0, daze: 0, bombDrop: 0, chain: 0, ammoDrop: 0.1,
};

/** Who you are in a match: your class and your skills (`even`: where everybody is equally strong, skills do nothing). */
export function playerMods(skills = {}, cls = null, even = false) {
  const m = { ...USUAL, ...classMods(cls, even) };
  if (even) return m;
  for (const id of SKILL_IDS) {
    const n = skills[id], s = SKILLS[id];
    if (!n || !s.mods || (s.cls && s.cls !== cls)) continue;
    for (const [k, x] of Object.entries(s.mods(s.per * n))) m[k] = USUAL[k] === 1 ? m[k] * x : m[k] + x;
  }
  return m;
}

/** The special move of a class the way this player's skills have made it, or null without a class. */
export function moveOf(cls, skills = {}) {
  if (!CLASSES[cls]) return null;
  const m = { ...CLASSES[cls].move };
  for (const id of GROUPS[cls]) if (skills[id]) SKILLS[id].move?.(m, SKILLS[id].per * skills[id]);
  return m;
}

/** What a critical hit of this player is multiplied with. */
export const critOf = (mods) => CRIT_MULT * mods.critMult;
