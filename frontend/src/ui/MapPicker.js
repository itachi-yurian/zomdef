import { THEMES, THEME_CHOICES, ZOMBIES } from '@zd/shared';
import { el, modal } from './dom.js';
import { icon, ZOMBIE_ICONS } from './icons.js';

const PICTURES = import.meta.glob('../assets/maps/*.webp', { eager: true, import: 'default' });
const SURPRISE = { id: 'random', name: 'Surprise me', text: 'A different map every match.', zombie: null };

export const mapInfo = (id) => THEMES[id] ?? SURPRISE;
/** A picture of a map ('random': a bit of each). */
export const mapPicture = (id) => PICTURES[`../assets/maps/${THEMES[id] ? id : 'random'}.webp`];

const picture = (id, cls) => el('img', { class: cls, src: mapPicture(id), alt: '', width: 480, height: 270, loading: 'lazy', decoding: 'async', draggable: 'false' });

/** Shows which map is picked; pressing it opens the choice. Without `onPick` it only shows it. */
export function mapButton({ id, theme, hint = '', onPick = null }) {
  const m = mapInfo(theme), inside = [
    picture(theme, 'map-thumb'),
    el('span', { class: 'col' }, el('small', { text: 'Map' }), el('b', { text: m.name }), hint ? el('small', { class: 'muted', text: hint }) : null),
  ];
  if (!onPick) return el('div', { class: 'map-btn', id }, inside);
  return el('button', { class: 'map-btn can', id, 'aria-label': `Map: ${m.name}. Change`, onClick: () => openMaps({ theme, onPick }) }, inside, el('span', { class: 'pill', text: 'Change' }));
}

/** The dialog with all maps. */
export function openMaps({ theme, onPick }) {
  const now = mapInfo(theme).id;
  const cards = THEME_CHOICES.map((id) => {
    const m = mapInfo(id), z = m.zombie ? ZOMBIES[m.zombie] : null;
    return el('button', {
      class: `map-card${id === now ? ' on' : ''}${id === 'random' ? ' any' : ''}`, 'data-map': id, 'aria-pressed': String(id === now),
      onClick: () => { dlg.close(); if (id !== now) onPick(id); },
    }, picture(id, 'map-pic'), el('span', { class: 'col' }, el('b', { text: m.name }), el('small', { text: m.text })), z ? el('span', { class: 'map-z', title: `${z.name}: only here` }, icon(ZOMBIE_ICONS[m.zombie])) : null);
  });
  const dlg = modal('Choose a map', el('div', { class: 'map-cards', role: 'group', 'aria-label': 'Maps' }, cards), { wide: true });
  return dlg;
}
