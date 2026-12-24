import { THEMES, THEME_CHOICES, THEME_IDS, WORLDS_VERSION, ZOMBIES, mapBonus, mapLevel, mapOpen, mapSkulls } from '@zd/shared';
import { el, modal, toast } from './dom.js';
import { icon, ZOMBIE_ICONS } from './icons.js';

const PICTURES = import.meta.glob('../assets/maps/*.webp', { eager: true, import: 'default' });
const SURPRISE = { id: 'random', name: 'Surprise me', text: 'A different map every match, out of those you have opened.', zombie: null };
const TINTS = ['#7bd957', '#ffd34d', '#ffa13d', '#ff7a4a', '#ff5c7a', '#cf8cff']; // from the easiest map to the hardest

export const mapInfo = (id) => THEMES[id] ?? SURPRISE;
/** A picture of a map ('random': a bit of each). */
export const mapPicture = (id) => PICTURES[`../assets/maps/${THEMES[id] ? id : 'random'}.webp`];

const picture = (id, cls) => el('img', { class: cls, src: mapPicture(id), alt: '', width: 480, height: 270, loading: 'lazy', decoding: 'async', draggable: 'false' });
const tint = (id) => `--tint:${TINTS[mapSkulls(id) - 1] ?? TINTS[0]}`;

/** How hard a map is: skulls, and a word for it. */
export const mapGrade = (id) => el('span', { class: 'map-grade', style: tint(id) }, el('span', { class: 'map-skulls' }, Array.from({ length: mapSkulls(id) }, () => icon('skull'))), el('b', { text: THEMES[id].grade }));

/** What a match there brings on top ('' if nothing). */
export function mapExtra(id, mode = null) {
  const more = mapBonus(id, mode);
  return !more ? '' : more === 1 ? 'Double XP and coins' : `+${Math.round(more * 100)}% XP and coins`;
}

// which maps have opened since the choice was last looked at (they get a "NEW" on the button)
const SEEN = 'zd.maps';
const seen = () => Math.max(1, Number(localStorage.getItem(SEEN)) || 1);
const fresh = (id, level) => mapLevel(id) > seen() && mapOpen(id, level);

/**
 * Shows which map is picked; pressing it opens the choice. Without `onPick` it only shows it. `level`: whose level
 * decides what is open. `worlds`: what everybody's page can draw. `mode`: Bomb has no zombies, so there no map is harder.
 */
export function mapButton({ id, theme, hint = '', level = Infinity, worlds = WORLDS_VERSION, mode = null, onPick = null }) {
  const m = mapInfo(theme), hard = THEMES[theme] && mode !== 'bomb', isNew = onPick && Number.isFinite(level) && THEME_IDS.some((t) => fresh(t, level));
  const inside = [
    picture(theme, 'map-thumb'),
    el('span', { class: 'col' }, el('small', {}, 'Map', hard ? el('em', { style: tint(theme), text: m.grade }) : null), el('b', { text: m.name }), hint ? el('small', { class: 'muted', text: hint }) : null),
  ];
  if (!onPick) return el('div', { class: 'map-btn', id }, inside);
  return el('button', { class: 'map-btn can', id, 'aria-label': `Map: ${m.name}. ${isNew ? 'A new one is open. ' : ''}Change`, onClick: () => openMaps({ theme, level, worlds, mode, onPick }) },
    inside, el('span', { class: 'pill', text: 'Change' }), isNew ? el('span', { class: 'map-new', text: 'NEW' }) : null);
}

/** The dialog with all maps, from the easiest to the hardest. Those your level hasn't opened yet show when they do. */
export function openMaps({ theme, level = Infinity, worlds = WORLDS_VERSION, mode = null, onPick }) {
  const now = mapInfo(theme).id;
  const cards = THEME_CHOICES.map((id) => {
    const m = mapInfo(id), world = THEMES[id], z = world?.zombie ? ZOMBIES[world.zombie] : null, extra = world ? mapExtra(id, mode) : '';
    const shut = !mapOpen(id, level) ? `Level ${mapLevel(id)}` : world?.since > worlds ? 'Old version' : '';
    const why = mapOpen(id, level) ? 'Somebody here has an old version of the game: they should close and open it again' : `Reach level ${mapLevel(id)} to play in the ${m.name}`;
    const card = el('button', {
      class: `map-card${id === now ? ' on' : ''}${world ? '' : ' any'}${shut ? ' shut' : ''}`, 'data-map': id, 'aria-pressed': String(id === now), 'aria-disabled': shut ? 'true' : null,
      onClick: () => {
        if (!shut) { dlg.close(); if (id !== now) onPick(id); return; }
        card.classList.remove('no'); void card.offsetWidth; card.classList.add('no');
        toast(why, 'info', 2600);
      },
    }, el('span', { class: 'map-top' }, picture(id, 'map-pic'),
      z ? el('span', { class: 'map-z', title: `${z.name}: only here` }, icon(ZOMBIE_ICONS[m.zombie])) : null,
      shut ? el('span', { class: 'map-lock' }, icon('lock'), el('b', { text: shut })) : fresh(id, level) && Number.isFinite(level) ? el('span', { class: 'map-new', text: 'NEW' }) : null),
    el('span', { class: 'col' }, el('b', { text: m.name }), world && mode !== 'bomb' ? mapGrade(id) : null, el('small', { text: m.text }), extra ? el('small', { class: 'map-extra', text: extra }) : null));
    return card;
  });
  const dlg = modal('Choose a map', el('div', {},
    el('p', { class: 'hint map-hint', text: mode === 'bomb' ? 'Your level opens new maps.' : 'Your level opens new maps. Each is harder than the one before, and gives more XP and coins.' }),
    el('div', { class: 'map-cards', role: 'group', 'aria-label': 'Maps' }, cards)), { wide: true });
  if (Number.isFinite(level) && level > seen()) localStorage.setItem(SEEN, String(level));
  return dlg;
}
