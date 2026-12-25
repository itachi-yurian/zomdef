import {
  levelForXp, xpForLevel, levelBonuses, levelReward, levelStep, levelCoins, levelCoinsBetween, petInfo, skillPoints, CLASS_LEVEL, LEVELS_WITH_LOOKS, LAST_STRONGER_LEVEL,
} from '@zd/shared';
import { el, modal } from './dom.js';
import { icon } from './icons.js';
import { loadLook } from './Customize.js';
import { mapPicture } from './MapPicker.js';
import { kindWord, lookPicture } from './pictures.js';
import { pointsText } from './Skills.js';

const num = (n) => n.toLocaleString();
const percent = (part) => `${Math.round(part * 1000) / 10}%`;

/** Where `xp` stands between two levels: {level, left (xp to the next one), pct}. */
export function levelAt(xp) {
  const level = levelForXp(xp), from = xpForLevel(level), to = xpForLevel(level + 1);
  return { level, left: Math.max(0, to - xp), pct: Math.max(0, Math.min(100, ((xp - from) / Math.max(1, to - from)) * 100)) };
}

/** The name of a look, so that it is clear what it is. */
const called = (it) => (it.kind === 'hat' ? it.name : `${it.name} ${kindWord(it.kind, it.id).toLowerCase()}`);

/** What the levels above `from`, up to `level`, give: in a few words. `even`: in this match they make nobody stronger. */
export function levelGives(level, { from = level - 1, even = false } = {}) {
  const a = levelBonuses(from, even), b = levelBonuses(level, even), got = [], maps = [];
  if (b.maxHp > a.maxHp) got.push(`+${Math.round(b.maxHp - a.maxHp)} health`, `+${percent(b.damageMult - a.damageMult)} damage`);
  const points = skillPoints(level) - skillPoints(from);
  if (points) got.push(pointsText(points));
  got.push(`${levelCoinsBetween(from, level)} coins`);
  for (let l = from + 1; l <= Math.min(level, LEVELS_WITH_LOOKS); l++) {
    const r = levelReward(l);
    got.push(...r.looks.map(called), ...(r.classes ? ['classes'] : []));
    if (r.map) maps.unshift(r.map.name);
  }
  if (maps.length) got.unshift(`new map${maps.length > 1 ? 's' : ''}: ${maps.join(', ')}`); // the best of it first
  return got.join(' · ');
}

const badge = (level) => el('div', { class: 'lvl-badge' }, el('small', { text: 'LEVEL' }), el('b', { text: String(level) }));
const picture = (it, look) => lookPicture(it.kind, it.id, look);

/** One level: what you get, and which pets you can buy from then on. */
function step(r, { level, look }) {
  const got = r.level <= level, names = [...(r.map ? [`Map: ${r.map.name}`] : []), ...r.looks.map((it) => it.name), ...(r.classes ? ['Classes'] : [])];
  return el('li', { class: `season-step lv-step${got ? ' got' : r.level === level + 1 ? ' next' : ''}${r.looks.length > 2 ? ' grand' : ''}`, 'data-level': r.level },
    el('span', { class: 'lv-no', text: String(r.level) }),
    el('span', { class: `lv-pics${r.looks.length + !!r.map > 1 ? ' two' : ''}${r.map && r.looks.length === 2 ? ' under' : ''}` }, r.map ? el('img', { class: 'lv-map', src: mapPicture(r.map.id), alt: '', width: 480, height: 270, loading: 'lazy', draggable: 'false' }) : null, r.looks.map((it) => picture(it, look)), r.classes ? icon('star') : null),
    el('b', { text: names.join(', ') }),
    r.looks.length === 1 && !r.classes && !r.map ? el('small', { text: kindWord(r.looks[0].kind, r.looks[0].id) }) : null,
    el('span', { class: 'lv-coins' }, icon('coin'), `+${r.coins}`),
    r.shop.length ? el('span', { class: 'lv-shop', title: `From this level on you can buy ${r.shop.map((it) => `${it.name} for ${it.price} coins`).join(', ')}` },
      icon(petInfo(r.shop[0].id)?.body ?? 'dog'), el('small', { text: `To buy: ${r.shop.map((it) => it.name).join(', ')}` })) : null,
    got ? el('span', { class: 'season-tick' }, icon('check')) : null);
}

/** Ten levels under a heading, folded away unless your next one is among them (at the end: the last ten). The way to level 100 is long. */
function ten(from, { level, look }) {
  const to = from + 9, first = Math.max(2, from), next = Math.min(level + 1, LEVELS_WITH_LOOKS), has = Math.min(level, to) - from + 1, rows = [], best = [];
  for (let l = first; l <= to; l++) { const r = levelReward(l); rows.push(step(r, { level, look })); best.push(...(r.map ? [r.map.name] : []), ...r.looks.map((it) => it.name)); }
  return el('details', { class: 'fold lv-ten', open: next >= from && next <= to },
    el('summary', {}, el('b', { text: `${from}–${to}` }), el('small', { text: best.slice(-4).reverse().join(', ') }),
      has >= 10 ? el('span', { class: 'season-tick' }, icon('check')) : has > 0 ? el('span', { class: 'lv-part', text: `${has}/10` }) : null),
    el('ol', { class: 'lv-track', 'aria-label': `Levels ${first} to ${to}` }, rows));
}

/**
 * The page that shows what levels are for: how strong yours makes you, and what every single one gives.
 * `xp` and `coins` are yours; `onCustomize(tab)` opens the wardrobe, `onSkills` the skill tree (null: the server knows none).
 */
export function openLevels({ xp, coins = 0, onCustomize, onSkills = null }) {
  const at = levelAt(xp), look = loadLook(), power = levelBonuses(at.level), more = `+${percent(power.damageMult - 1)}`, each = levelStep(2);
  const next = at.level + 1, ladder = [];
  for (let from = 1; from < LEVELS_WITH_LOOKS; from += 10) ladder.push(ten(from, { level: at.level, look }));
  const has = (ic, value, what) => el('span', { class: 'lv-stat' }, icon(ic), el('span', {}, el('b', { text: value }), el('small', { text: what })));
  const dialog = modal('Levels', el('div', { class: 'levels' },
    el('div', { class: 'look-level' }, badge(at.level),
      el('div', { class: 'grow' }, el('div', { class: 'bar xp' }, el('i', { style: `width:${at.pct}%` })),
        el('small', { class: 'muted', text: `${num(at.left)} XP to level ${next}: ${levelGives(next)}` })),
      el('div', { class: 'coin-badge', title: 'Your coins' }, icon('coin'), el('b', { text: num(coins) }))),
    el('div', { class: 'lv-stats' }, has('heart', String(power.maxHp), 'your health'), has('swords', more, 'your damage'), has('mini_turret', more, 'your turrets and traps')),
    el('p', { class: 'hint', text: `Every level up to ${LAST_STRONGER_LEVEL} adds ${each.hp} health and ${each.damage}% damage, and a point for your skill tree. The extra health and damage don't count in Versus, Brawl, Bomb and Ranked. Classes and skills count everywhere but in Bomb.` }),
    el('div', { class: 'lv-tens' }, ladder),
    el('p', { class: 'hint', text: `After level ${LEVELS_WITH_LOOKS}: ${levelCoins(LEVELS_WITH_LOOKS + 1)} coins for every level. You get XP for zombies, cleared waves, building, gathering and helping friends, and a part of every zombie your friends beat.` }),
    el('div', { class: 'row lv-end' }, onSkills ? el('button', { class: 'btn small', id: 'btn-levels-tree', onClick: () => { dialog.close(); onSkills(); } }, icon('tree'), 'Skill tree') : null,
      el('button', { class: 'btn small', onClick: () => { dialog.close(); onCustomize?.(); } }, icon('shirt'), 'Customize'))), { wide: true });
  return dialog;
}

/**
 * After a match, for the scoreboard: the xp and coins it brought, how far it is to the next level, and what the levels
 * you reached have given. `gain`: {from (your level before), xp, gained, coins, levelCoins, bonus (what made it more)}.
 */
export function levelGain({ from, xp, gained, coins, levelCoins, bonus = '' }) {
  const at = levelAt(xp), look = loadLook(), got = [], maps = [];
  for (let l = from + 1; l <= Math.min(at.level, LEVELS_WITH_LOOKS); l++) { const r = levelReward(l); got.push(...r.looks); if (r.map) maps.push(r.map); }
  const up = at.level > from, extra = levelCoins ?? levelCoinsBetween(from, at.level), points = skillPoints(at.level) - skillPoints(from);
  return el('div', { class: `season-gain level-gain${up ? ' up' : ''}` },
    el('div', { class: 'season-bar' }, badge(at.level),
      el('div', { class: 'grow' },
        el('b', { text: `${up ? `Level ${at.level}! ` : ''}+${num(gained)} XP${coins ? ` · +${num(coins)} coins` : ''}` }),
        el('div', { class: 'bar xp' }, el('i', { style: `width:${at.pct}%` })),
        el('small', { class: 'muted', text: `${num(at.left)} XP to level ${at.level + 1}${bonus ? ` · ${bonus}` : ''}` }))),
    up ? el('div', { class: 'season-got' },
      maps.map((m) => el('span', { class: 'season-step got map', title: `New map: ${m.name}` }, icon(m.icon), el('b', { text: `${m.short} map` }))),
      extra ? el('span', { class: 'season-step got' }, icon('coin'), el('b', { text: `+${num(extra)}` })) : null,
      points ? el('span', { class: 'season-step got', title: pointsText(points) }, icon('tree'), el('b', { text: `+${pointsText(points, 'point')}` })) : null,
      from < CLASS_LEVEL && at.level >= CLASS_LEVEL ? el('span', { class: 'season-step got' }, icon('star'), el('b', { text: 'Classes' })) : null,
      got.map((it) => el('span', { class: 'season-step got look' }, picture(it, look), el('b', { text: it.name })))) : null);
}
