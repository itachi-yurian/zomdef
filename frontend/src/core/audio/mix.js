/**
 * How every sound behaves in the mix. Loudness itself is baked into snd.json (see /sound).
 *   cat    group with its own limit of voices sounding at once
 *   prio   0..9: when a group (or the whole mix) is full, the lowest makes room
 *   gap    seconds before the same sound may start again
 *   jit    random change of pitch, ± this share
 *   reach  how much further than usual it carries
 *   duck   [how far the music steps back 0..1, for how long]
 */
export const VOICES = { me: 9, shot: 6, turret: 4, hit: 5, imp: 5, zv: 4, zc: 4, die: 5, boom: 5, boss: 4, world: 6, step: 4, ui: 5, pet: 2, emote: 4, jingle: 2 };

const DEFAULT = { cat: 'world', prio: 4, gap: 0.04, jit: 0.03, reach: 1 };
const MIX = new Map();
const set = (names, o) => { for (const n of names.split(' ')) MIX.set(n, { ...DEFAULT, ...MIX.get(n), ...o }); };

set('shot_pistol shot_rifle shot_smg shot_shotgun shot_sniper shot_bow shot_rocket shot_spit', { cat: 'shot', prio: 5, gap: 0.025, jit: 0.035, reach: 1.7 });
set('shot_mg shot_turret', { cat: 'turret', prio: 3, gap: 0.03, jit: 0.04, reach: 1.4 });
set('flame_on empty mag_out mag_in rack shell_in pump string throw pin equip drink', { cat: 'me', prio: 6, gap: 0.05, jit: 0.02 });
set('casing shell_drop bounce', { cat: 'step', prio: 0, gap: 0.05, jit: 0.08 });
set('imp_flesh imp_wood imp_stone imp_metal imp_dirt ricochet', { cat: 'imp', prio: 2, gap: 0.035, jit: 0.07 });
set('block', { cat: 'imp', prio: 4, gap: 0.05, jit: 0.05 });
set('hitme crit', { cat: 'hit', prio: 8, gap: 0.03, jit: 0.05 });
set('kill', { cat: 'hit', prio: 8, gap: 0.045, jit: 0.04 });
set('swing_blade swing_club', { cat: 'me', prio: 5, gap: 0.08, jit: 0.06 });
set('hit_club hit_blade hit_metal', { cat: 'hit', prio: 8, gap: 0.05, jit: 0.05 });
set('boom boom_goo boom_mine', { cat: 'boom', prio: 8, gap: 0.07, jit: 0.05, reach: 2.4, duck: [0.3, 0.3] });
set('boom_big core_die', { cat: 'boom', prio: 9, gap: 0.4, jit: 0, reach: 5, duck: [0.75, 1.6] });
set('z_walker z_runner z_brute z_crawler z_shielder z_exploder z_spitter z_splitter z_screamer z_leaper z_raider z_freezer z_digger z_toxic z_drowned z_cinder', { cat: 'zv', prio: 1, gap: 0.12, jit: 0.07 });
set('z_attack z_attack_big z_hit_wall z_hurt', { cat: 'zc', prio: 2, gap: 0.06, jit: 0.08 });
set('z_die z_die_small', { cat: 'die', prio: 4, gap: 0.05, jit: 0.08 });
set('z_die_big', { cat: 'die', prio: 6, gap: 0.08, jit: 0.05, reach: 1.5 });
set('gore', { cat: 'die', prio: 3, gap: 0.06, jit: 0.1 });
set('fuse', { cat: 'zc', prio: 7, gap: 0.1, jit: 0.03, reach: 1.2 });
set('scream leap', { cat: 'zc', prio: 6, gap: 0.2, jit: 0.04, reach: 1.8 });
set('roar roar_dig roar_fire roar_bone roar_storm', { cat: 'boss', prio: 9, gap: 0.5, jit: 0.02, reach: 3.5, duck: [0.45, 0.9] });
set('boss_die', { cat: 'boss', prio: 9, gap: 0.5, jit: 0, reach: 4, duck: [0.7, 2] });
set('windup charge summon dig rock_throw nova_charge', { cat: 'boss', prio: 7, gap: 0.12, jit: 0.03, reach: 2, duck: [0.2, 0.4] });
set('slam erupt firering rock_land nova', { cat: 'boom', prio: 8, gap: 0.1, jit: 0.04, reach: 2.4, duck: [0.35, 0.4] });
set('boss_step', { cat: 'boss', prio: 3, gap: 0.1, jit: 0.06, reach: 1.6 });
set('hurt', { cat: 'me', prio: 9, gap: 0.18, jit: 0.05 });
set('down bitten turn', { cat: 'me', prio: 9, gap: 0.3, jit: 0.02, reach: 1.6, duck: [0.5, 0.8] });
set('build_wood build_stone build_metal build_gun build_tech upgrade repair', { cat: 'world', prio: 5, gap: 0.06, jit: 0.03 });
set('hit_wood hit_stone hit_metalwall', { cat: 'imp', prio: 3, gap: 0.05, jit: 0.07, reach: 1.3 });
set('fall_wood fall_stone fall_metal fall_tech', { cat: 'world', prio: 7, gap: 0.08, jit: 0.04, reach: 1.8, duck: [0.2, 0.25] });
set('core_hit', { cat: 'world', prio: 8, gap: 0.35, jit: 0.03, reach: 4 });
set('core_low', { cat: 'world', prio: 8, gap: 1.2, jit: 0, reach: 9 });
set('gate_open gate_close spike', { cat: 'world', prio: 2, gap: 0.1, jit: 0.05 });
set('zap frost', { cat: 'world', prio: 4, gap: 0.12, jit: 0.06 });
set('frostburst fireburst gas', { cat: 'die', prio: 6, gap: 0.1, jit: 0.06, reach: 1.4 });
set('mud_fall mud_rise', { cat: 'die', prio: 5, gap: 0.08, jit: 0.06, reach: 1.2 });
set('chilled ignited doused', { cat: 'me', prio: 7, gap: 0.5, jit: 0.04 });
set('chop mine mine_metal', { cat: 'hit', prio: 7, gap: 0.06, jit: 0.05 });
set('tree_fall rock_break', { cat: 'world', prio: 5, gap: 0.15, jit: 0.04, reach: 1.4 });
set('pop pickup coin', { cat: 'me', prio: 6, gap: 0.045, jit: 0.02 });
set('drop', { cat: 'world', prio: 3, gap: 0.08, jit: 0.05 });
set('pet_bark pet_growl pet_yip', { cat: 'pet', prio: 3, gap: 0.25, jit: 0.05 });
set('pet_zap pet_chirp', { cat: 'pet', prio: 3, gap: 0.12, jit: 0.05 });
set('mv_heal mv_turret mv_shield mv_rage', { cat: 'me', prio: 8, gap: 0.2, jit: 0.02, reach: 1.5 });
set('mv_ready', { cat: 'ui', prio: 5, gap: 1, jit: 0 });
set('em_hey em_cheer em_laugh em_claps em_salute em_hm em_sob em_flex em_bow', { cat: 'emote', prio: 4, gap: 0.2, jit: 0.015 }); // (hardly any change of pitch: they keep time with the gesture)
set('deal', { cat: 'me', prio: 7, gap: 0.3, jit: 0 });
set('stick', { cat: 'world', prio: 7, gap: 0.08, jit: 0.05, reach: 1.3 });
set('loot loot_rare heal level perk revive respawn found', { cat: 'me', prio: 8, gap: 0.2, jit: 0 });
set('step_grass step_dirt step_wood step_snow step_sand step_road step_water step_mud step_wade step_ash', { cat: 'step', prio: 0, gap: 0.05, jit: 0.1 });
set('forage', { cat: 'step', prio: 1, gap: 0.14, jit: 0.1 }); // brushing through a bush
set('dash', { cat: 'me', prio: 7, gap: 0.15, jit: 0.05 });
set('car_start car_off ram', { cat: 'world', prio: 5, gap: 0.12, jit: 0.04, reach: 1.4 });
set('car_break', { cat: 'boom', prio: 7, gap: 0.3, reach: 2 });
set('tick tick_hi', { cat: 'ui', prio: 8, gap: 0.05, jit: 0 });
set('beep', { cat: 'world', prio: 8, gap: 0.05, jit: 0, reach: 1.6 });
set('combo', { cat: 'hit', prio: 7, gap: 0.08, jit: 0 });
set('callout', { cat: 'me', prio: 8, gap: 0.4, jit: 0 });
set('plant defuse', { cat: 'world', prio: 8, gap: 0.3, jit: 0, reach: 3 });
set('tap press back toggle_on toggle_off open close error good bad info chat join leave ready reward buy', { cat: 'ui', prio: 7, gap: 0.05, jit: 0 });
set('info chat', { gap: 0.25 });
set('thunder', { cat: 'boss', prio: 5, gap: 1, jit: 0.05, reach: 9 });
set('j_wave j_boss j_bigboss j_clear j_bossdown j_win j_lose j_round j_roundwon j_roundlost', { cat: 'jingle', prio: 9, gap: 0.5, jit: 0 });

export const mixOf = (name) => MIX.get(name) ?? DEFAULT;
export const MIXED = [...MIX.keys()];

/** How loud each track plays (they are all baked to the same loudness; the menu's has nothing to compete with). */
export const TRACK_VOL = { menu: 1.5, calm: 1.05, snow: 1.25, desert: 1.05, city: 1.15, swamp: 1.1, volcano: 1.1, battle: 1, boss: 1.45, bigboss: 1.65, versus: 1 };
/** Tracks start at one of this many equal sections, a different one each time, so a match does not always open the same way. */
export const SECTIONS = { menu: 1, calm: 3, snow: 4, desert: 4, city: 3, swamp: 4, volcano: 3, battle: 4, boss: 1, bigboss: 1, versus: 4 };
