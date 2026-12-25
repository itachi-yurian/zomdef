import { KINDS, VERSIONS } from '../versions.js';
import { el, modal } from './dom.js';
import { icon } from './icons.js';
import { mapInfo, mapPicture } from './MapPicker.js';

const SEEN = 'zd.version'; // the newest version this player has read about
const PLAYED = ['zd.login', 'zd.name', 'zd.tut']; // (one of these is there as soon as somebody has played)

/** How many versions, counted from the newest, are news for this player. Whoever has just come has missed nothing. */
export function newVersions() {
  let seen = localStorage.getItem(SEEN);
  if (!seen && !PLAYED.some((k) => localStorage.getItem(k))) localStorage.setItem(SEEN, seen = VERSIONS[0].v);
  const at = VERSIONS.findIndex((x) => x.v === seen);
  return at < 0 ? 1 : at; // (they have never looked: the newest one is enough)
}

const day = (date) => new Date(date).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' });

/** One version, folded away unless it is the newest. */
function version({ v, date, title, icon: ic, news, maps = [] }, { open, isNew }) {
  return el('details', { class: 'fold ver', open, 'data-version': v },
    el('summary', {}, icon(ic), el('span', { class: 'col' }, el('b', { text: title }), el('small', {}, el('em', { text: v }), ` · ${day(date)}`)), isNew ? el('span', { class: 'new-tag', text: 'NEW' }) : null),
    maps.length ? el('div', { class: 'ver-maps' }, maps.map((id) => el('figure', {}, el('img', { src: mapPicture(id), alt: '', width: 480, height: 270, loading: 'lazy', decoding: 'async', draggable: 'false' }), el('figcaption', { text: mapInfo(id).name })))) : null,
    el('ul', {}, news.map(([kind, text]) => el('li', {}, el('span', { class: `pill ${KINDS[kind]}`, text: kind }), el('span', { text })))));
}

/** The versions log: what every version of the game brought, the newest first. */
export function openVersions() {
  const fresh = newVersions();
  localStorage.setItem(SEEN, VERSIONS[0].v);
  return modal('Versions log', el('div', { class: 'versions' },
    el('p', { class: 'hint', text: `You have version ${VERSIONS[0].v}. Tap a version to see what it brought.` }),
    VERSIONS.map((x, i) => version(x, { open: i === 0, isNew: i < fresh }))), { wide: true });
}
