import { el } from './dom.js';
import { icon } from './icons.js';

/** End-of-match scoreboard. Shown over the (frozen) game; "Back to Lobby" is handled by the app. */
export function showResults(root, results, { me, onContinue, onLeave }) {
  root.querySelector('.results')?.remove();
  const won = results.winnerId ? results.winnerId === me : results.outcome === 'victory';
  const coop = results.mode === 'coop';
  const title = coop ? (results.outcome === 'defeat' ? 'Base Destroyed' : 'Match Over') : (won ? 'Victory!' : 'Match Over');
  const sub = coop
    ? `Your team survived ${results.wave} wave${results.wave === 1 ? '' : 's'} in ${fmt(results.durationSec)}.`
    : `${results.players.find((p) => p.id === results.winnerId)?.name ?? 'Nobody'} is the last survivor. Wave ${results.wave}, ${fmt(results.durationSec)}.`;
  const head = ['#', 'Player', 'Kills', 'Deaths', 'Built', 'Gathered', 'Revives', 'Level'];
  const rows = results.players.map((p) => el('tr', { class: p.id === me ? 'me' : '' },
    el('td', { text: String(p.place) }), el('td', {}, p.name, p.won ? icon('crown') : null), el('td', { text: String(p.kills) }), el('td', { text: String(p.deaths) }),
    el('td', { text: String(p.built) }), el('td', { text: String(p.gathered) }), el('td', { text: String(p.revives) }), el('td', { text: String(p.level) })));
  const node = el('div', { class: 'overlay results', id: 'results' },
    el('div', { class: 'dialog panel results-card', role: 'dialog', 'aria-label': title },
      el('div', { class: 'dialog-body' },
        el('div', { class: 'results-hero' }, icon(won ? 'trophy' : coop ? 'shield' : 'zombie', 'xl'), el('h2', { class: won ? 'win' : 'lose', text: title }), el('p', { text: sub })),
        el('div', { class: 'table-wrap' }, el('table', {}, el('thead', {}, el('tr', {}, head.map((h) => el('th', { text: h })))), el('tbody', {}, rows))),
        el('div', { class: 'row' },
          el('button', { class: 'btn', onClick: () => { node.remove(); onLeave(); } }, icon('logout'), 'Leave Room'),
          el('button', { class: 'btn primary', id: 'btn-results-lobby', onClick: () => { node.remove(); onContinue(); } }, icon('play'), 'Back to Lobby')))));
  root.append(node);
  return won;
}
const fmt = (s) => `${Math.floor(s / 60)}m ${String(s % 60).padStart(2, '0')}s`;
