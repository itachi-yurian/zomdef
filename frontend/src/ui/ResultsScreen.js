import { el } from './dom.js';
import { icon } from './icons.js';
import { Portrait } from './portrait.js';
import { nameTag } from './pictures.js';
import { BLOCKED_NAME } from './People.js';

/**
 * End-of-match scoreboard. Shown over the (frozen) game; "Back to Lobby" is handled by the app. `face`: your look.
 * `goesOn`: the helicopter has got you out, but the others still play. You can watch them. `person`: makes a button of
 * somebody's name (report, block), `blocked`: the ids of whom you have blocked.
 */
export function showResults(root, results, { me, face, goesOn = false, person = null, blocked = new Set(), onContinue, onLeave }) {
  root.querySelector('.results')?.remove();
  const mine = results.players.find((p) => p.id === me), saved = mine?.rescued === true;
  const won = saved || (results.winnerTeam ? mine?.won === true : results.winnerId ? results.winnerId === me : results.outcome === 'victory');
  const mode = results.mode;
  const coop = mode === 'coop' || mode === 'homes';
  const best = results.players.find((p) => p.id === results.winnerId), winner = best ? (blocked.has(best.id) ? BLOCKED_NAME : best.name) : 'Nobody';
  let title = saved ? 'Rescued!' : coop ? (results.outcome === 'defeat' ? (mode === 'homes' ? 'All Homes Lost' : 'Base Destroyed') : 'Match Over') : (won ? 'Victory!' : 'Match Over');
  let sub;
  if (coop) {
    const c = results.cleared ?? Math.max(0, results.wave - 1), st = results.stage ?? 1;
    sub = saved && goesOn ? `The helicopter got you out after wave ${c}, in ${fmt(results.durationSec)}.`
      : `${saved ? 'The helicopter got you out. ' : ''}${mode === 'homes' ? 'You' : 'Your team'} ${c ? `cleared up to wave ${c}` : 'cleared no waves'}${st > 1 ? ` (started at wave ${st})` : ''} in ${fmt(results.durationSec)}.`;
  }
  else if (mode === 'bomb') {
    const t = results.teams ?? { t: 'Attackers', ct: 'Defenders' };
    sub = results.winnerTeam ? `${t[results.winnerTeam]} win the match! ${fmt(results.durationSec)}.` : `It's a draw. ${fmt(results.durationSec)}.`;
    if (!won && results.winnerTeam) title = 'Defeat';
  } else if (mode === 'brawl') sub = `${winner} wins the brawl with the most points. ${fmt(results.durationSec)}.`;
  else sub = `${winner} is the last survivor. Wave ${results.wave}, ${fmt(results.durationSec)}.`;
  const scored = mode === 'brawl' || mode === 'bomb';
  const bestCombo = mine?.combo ?? 0;
  const teamName = (p) => (results.teams && p.team ? results.teams[p.team] : null);
  const col = (name, k) => [name, (p) => p[k] ?? 0], some = (k) => results.players.some((p) => p[k] > 0);
  const boss = [some('bossKills') || some('bossAssists') ? col('Boss kills', 'bossKills') : null, some('bossAssists') ? col('Boss assists', 'bossAssists') : null].filter(Boolean); // (only if one fell)
  const cols = scored
    ? [mode === 'bomb' ? ['Team', (p) => teamName(p) ?? ''] : col('Points', 'score'), col('Kills', 'kills'), col('Deaths', 'deaths'), col('Level', 'level')]
    : [col('Kills', 'kills'), ...boss, col('Deaths', 'deaths'), col('Built', 'built'), col('Gathered', 'gathered'), col('Revives', 'revives'), col('Level', 'level')];
  const who = (p) => {
    const tag = blocked.has(p.id) ? el('span', { class: 'muted', text: BLOCKED_NAME }) : nameTag(p.name, p.nm);
    return p.id === me || p.bot || !person ? tag : person({ id: p.id, name: p.name }, tag);
  };
  const head = ['#', 'Player', ...cols.map(([name]) => name)];
  const rows = results.players.map((p) => el('tr', { class: p.id === me ? 'me' : '' },
    el('td', { text: p.place ? String(p.place) : '' }), el('td', {}, who(p), p.bot ? icon('bot') : null, p.rescued ? icon('heli') : p.won ? icon('crown') : null),
    cols.map(([, value]) => el('td', { text: String(value(p)) }))));
  const node = el('div', { class: 'overlay results', id: 'results' },
    el('div', { class: 'dialog panel results-card', role: 'dialog', 'aria-label': title },
      el('div', { class: 'dialog-body' },
        el('div', { class: 'results-hero' },
          el('div', { class: 'results-face' }, new Portrait({ ...face, zombie: false, mood: won ? 'brave' : 'dizzy' }).node, icon(saved ? 'heli' : won ? 'trophy' : coop ? 'shield' : mode === 'bomb' ? 'bomb' : 'zombie')),
          el('h2', { class: won ? 'win' : 'lose', text: title }), el('p', { text: sub }),
          bestCombo >= 3 ? el('p', { class: 'results-combo', text: `Your best kill combo: ×${bestCombo}` }) : null),
        el('div', { class: 'table-wrap' }, el('table', {}, el('thead', {}, el('tr', {}, head.map((h) => el('th', { text: h })))), el('tbody', {}, rows))),
        el('div', { class: 'gains', hidden: true }), // what it brought you (see Game: levels and the season)
        el('div', { class: 'row' },
          el('button', { class: 'btn', onClick: () => { node.remove(); onLeave(); } }, icon('logout'), 'Leave Room'),
          el('button', { class: 'btn primary', id: 'btn-results-lobby', onClick: () => { node.remove(); onContinue(); } }, icon(goesOn ? 'users' : 'play'), goesOn ? 'Watch the others' : 'Back to Lobby')))));
  root.append(node);
  return won;
}
const fmt = (s) => `${Math.floor(s / 60)}m ${String(s % 60).padStart(2, '0')}s`;
