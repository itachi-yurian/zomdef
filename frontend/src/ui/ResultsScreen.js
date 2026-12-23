import { el } from './dom.js';
import { icon } from './icons.js';
import { Portrait } from './portrait.js';

/** End-of-match scoreboard. Shown over the (frozen) game; "Back to Lobby" is handled by the app. `face`: your look. */
export function showResults(root, results, { me, face, onContinue, onLeave }) {
  root.querySelector('.results')?.remove();
  const won = results.winnerTeam ? results.players.find((p) => p.id === me)?.won === true : results.winnerId ? results.winnerId === me : results.outcome === 'victory';
  const mode = results.mode;
  const coop = mode === 'coop' || mode === 'homes';
  const winner = results.players.find((p) => p.id === results.winnerId)?.name ?? 'Nobody';
  let title = coop ? (results.outcome === 'defeat' ? (mode === 'homes' ? 'All Homes Lost' : 'Base Destroyed') : 'Match Over') : (won ? 'Victory!' : 'Match Over');
  let sub;
  if (coop) {
    const c = results.cleared ?? Math.max(0, results.wave - 1), st = results.stage ?? 1;
    sub = `${mode === 'homes' ? 'You' : 'Your team'} ${c ? `cleared up to wave ${c}` : 'cleared no waves'}${st > 1 ? ` (started at wave ${st})` : ''} in ${fmt(results.durationSec)}.`;
  }
  else if (mode === 'bomb') {
    const t = results.teams ?? { t: 'Attackers', ct: 'Defenders' };
    sub = results.winnerTeam ? `${t[results.winnerTeam]} win the match! ${fmt(results.durationSec)}.` : `It's a draw. ${fmt(results.durationSec)}.`;
    if (!won && results.winnerTeam) title = 'Defeat';
  } else if (mode === 'brawl') sub = `${winner} wins the brawl with the most points. ${fmt(results.durationSec)}.`;
  else sub = `${winner} is the last survivor. Wave ${results.wave}, ${fmt(results.durationSec)}.`;
  const scored = mode === 'brawl' || mode === 'bomb';
  const bestCombo = results.players.find((p) => p.id === me)?.combo ?? 0;
  const teamName = (p) => (results.teams && p.team ? results.teams[p.team] : null);
  const head = scored ? ['#', 'Player', mode === 'bomb' ? 'Team' : 'Points', 'Kills', 'Deaths', 'Level'] : ['#', 'Player', 'Kills', 'Deaths', 'Built', 'Gathered', 'Revives', 'Level'];
  const rows = results.players.map((p) => el('tr', { class: p.id === me ? 'me' : '' },
    el('td', { text: String(p.place) }), el('td', {}, p.name, p.bot ? icon('bot') : null, p.won ? icon('crown') : null),
    ...(scored
      ? [el('td', { text: mode === 'bomb' ? (teamName(p) ?? '') : String(p.score ?? 0) }), el('td', { text: String(p.kills) }), el('td', { text: String(p.deaths) }), el('td', { text: String(p.level) })]
      : [el('td', { text: String(p.kills) }), el('td', { text: String(p.deaths) }), el('td', { text: String(p.built) }), el('td', { text: String(p.gathered) }), el('td', { text: String(p.revives) }), el('td', { text: String(p.level) })])));
  const node = el('div', { class: 'overlay results', id: 'results' },
    el('div', { class: 'dialog panel results-card', role: 'dialog', 'aria-label': title },
      el('div', { class: 'dialog-body' },
        el('div', { class: 'results-hero' },
          el('div', { class: 'results-face' }, new Portrait({ ...face, zombie: false, mood: won ? 'brave' : 'dizzy' }).node, icon(won ? 'trophy' : coop ? 'shield' : mode === 'bomb' ? 'bomb' : 'zombie')),
          el('h2', { class: won ? 'win' : 'lose', text: title }), el('p', { text: sub }),
          bestCombo >= 3 ? el('p', { class: 'results-combo', text: `Your best kill combo: ×${bestCombo}` }) : null),
        el('div', { class: 'table-wrap' }, el('table', {}, el('thead', {}, el('tr', {}, head.map((h) => el('th', { text: h })))), el('tbody', {}, rows))),
        el('div', { class: 'gains', hidden: true }), // what it brought you (see Game: levels and the season)
        el('div', { class: 'row' },
          el('button', { class: 'btn', onClick: () => { node.remove(); onLeave(); } }, icon('logout'), 'Leave Room'),
          el('button', { class: 'btn primary', id: 'btn-results-lobby', onClick: () => { node.remove(); onContinue(); } }, icon('play'), 'Back to Lobby')))));
  root.append(node);
  return won;
}
const fmt = (s) => `${Math.floor(s / 60)}m ${String(s % 60).padStart(2, '0')}s`;
