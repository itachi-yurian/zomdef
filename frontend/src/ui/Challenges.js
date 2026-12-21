import { el, modal } from './dom.js';
import { icon } from './icons.js';

const KEY = 'zd.ch';

/** Challenge progress lives on the server's session; the device keeps the server-signed copy. */
export const challengeStore = {
  get token() { return localStorage.getItem(KEY) || undefined; },
  save(token) { if (token) localStorage.setItem(KEY, token); },
};

const left = (ms) => {
  const h = Math.floor(ms / 3600000);
  if (h >= 48) return `${Math.floor(h / 24)} days`;
  if (h >= 1) return `${h}h ${Math.floor((ms % 3600000) / 60000)}m`;
  return `${Math.max(1, Math.ceil(ms / 60000))}m`;
};

function rows(list) {
  return el('div', { class: 'ch-list' }, list.map((c) => el('div', { class: `ch-row${c.done ? ' done' : ''}`, 'data-ch': c.id },
    el('span', { class: 'ch-check' }, c.done ? icon('check') : null),
    el('div', { class: 'grow' },
      el('b', { text: c.text }),
      el('div', { class: 'bar xp' }, el('i', { style: `width:${Math.min(100, (c.n / c.goal) * 100)}%` })),
      el('small', { class: 'muted', text: c.done ? 'Done!' : `${c.n} / ${c.goal}` })),
    el('span', { class: 'ch-xp', text: `+${c.xp} XP` }))));
}

/** The Challenges dialog. `view` is what the server sent ({daily, weekly, dayLeft, weekLeft}). */
export function openChallenges(view) {
  const body = el('div', { class: 'challenges' });
  if (!view) body.append(el('p', { class: 'muted', text: 'Connecting to the server…' }));
  else {
    body.append(
      el('div', { class: 'ch-head' }, el('h3', {}, icon('star'), 'Daily'), el('small', { class: 'muted', text: `New in ${left(view.dayLeft)}` })),
      rows(view.daily),
      el('div', { class: 'ch-head' }, el('h3', {}, icon('trophy'), 'Weekly'), el('small', { class: 'muted', text: `New in ${left(view.weekLeft)}` })),
      rows(view.weekly),
      el('p', { class: 'hint', text: 'Progress counts from every match you finish. The XP is added to that match automatically.' }));
  }
  return modal('Challenges', body);
}

/** "2/3 daily" summary for the menu button. */
export const challengeSummary = (view) => {
  if (!view) return '';
  const d = view.daily.filter((c) => c.done).length, w = view.weekly.filter((c) => c.done).length;
  return `${d}/${view.daily.length} daily · ${w}/${view.weekly.length} weekly`;
};
