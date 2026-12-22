import { seasonAt, seasonOf, seasonTrack, seasonXpFor, seasonRankStart, rankFor, lookItem, bodyOf, DEFAULT_LOOK, MONTHS, SEASON_TIERS, SEASON_EXTRA_XP, SEASON_EXTRA_COINS, SEASON_RANK_COINS } from '@zd/shared';
import { el, modal } from './dom.js';
import { icon } from './icons.js';
import { rankBadge } from './AccountUI.js';
import { loadLook, lookPicture, runPreview } from './Customize.js';

const KEY = 'zd.season';
const KIND = { color: 'Colour', skin: 'Weapon skin', pet: 'Pet', hat: 'Hat' };

/** Your place on the reward track as the server last told it: {n, xp, tier}. Kept on the device so the menu can show it before it is connected. */
export const seasonStore = {
  get view() {
    const { n } = seasonAt();
    try { const v = JSON.parse(localStorage.getItem(KEY)); if (v?.n === n && Number.isFinite(v.xp) && Number.isFinite(v.tier)) return v; } catch { /* nothing kept */ }
    return { n, xp: 0, tier: 0 };
  },
  save(v) { if (v && Number.isFinite(v.n)) localStorage.setItem(KEY, JSON.stringify({ n: v.n, xp: v.xp, tier: v.tier })); },
};

export function timeLeft(ms) {
  const h = Math.max(0, Math.floor(ms / 3600000));
  return h >= 48 ? `${Math.floor(h / 24)} days left` : h >= 24 ? '1 day left' : h >= 1 ? `${h} h left` : 'ends within the hour';
}

/** How far it is to the next step: {tier, from, to, pct, left}. */
export function seasonStep(v) {
  const from = v.tier ? seasonXpFor(v.tier) : 0, to = seasonXpFor(v.tier + 1);
  return { tier: v.tier, from, to, left: Math.max(0, to - v.xp), pct: Math.max(0, Math.min(100, ((v.xp - from) / (to - from)) * 100)) };
}

/** What a step gives, as a picture with a word under it. */
function prize(r, look) {
  if (!r.item) return [icon('coin'), el('b', { text: `+${r.coins}` })];
  const it = lookItem(r.item);
  return [r.kind === 'color' ? el('i', { class: 'swatch-dot', style: `background:${it.value}` }) : lookPicture(r.kind, r.item, look), el('b', { text: it.name }), el('small', { text: KIND[r.kind] })];
}

/** The looks of a season, all worn at once (by you). */
const outfit = (s) => ({ ...DEFAULT_LOOK, ...bodyOf(loadLook()), ...s.looks });

/**
 * The season page. `view` is your place on the track, `rp` your rank points (null for guests),
 * `onCustomize` opens the wardrobe. Returns the dialog with `update(view, rp)`.
 */
export function openSeason({ view, rp = null, signedIn = false, onCustomize }) {
  const body = el('div', { class: 'season' });
  const dialog = modal('Season', body, { wide: true });
  const preview = el('canvas', { class: 'look-preview season-preview', 'aria-label': 'All looks of this season' });
  let s = seasonOf(view.n);
  const render = () => {
    s = seasonOf(view.n);
    const step = seasonStep(view), next = seasonOf(view.n + 1), look = outfit(s), done = view.tier >= SEASON_TIERS;
    body.style.setProperty('--tint', s.tint);
    const rank = rp === null ? null : rankFor(rp);
    body.replaceChildren(
      el('div', { class: 'season-top' },
        preview,
        el('div', { class: 'season-info' },
          el('small', { class: 'season-no', text: `Season ${s.n} · ${MONTHS[s.month]} ${s.year}` }),
          el('h3', { text: s.name }),
          el('span', { class: 'pill' }, icon('clock'), timeLeft(s.end - Date.now())),
          el('p', { class: 'muted', text: 'Every match and challenge moves you along. These looks can only be earned this month and come back in a year.' }),
          el('div', { class: 'season-bar' },
            el('div', { class: 'lvl-badge' }, el('small', { text: 'STEP' }), el('b', { text: String(view.tier) })),
            el('div', { class: 'grow' }, el('div', { class: 'bar xp' }, el('i', { style: `width:${step.pct}%` })),
              el('small', { class: 'muted', text: done ? `${step.left.toLocaleString()} XP to the next ${SEASON_EXTRA_COINS} coins` : `${step.left.toLocaleString()} XP to step ${view.tier + 1}` }))))),
      el('ol', { class: 'season-track', 'aria-label': 'Rewards' }, seasonTrack(view.n).map((r) => {
        const got = r.tier <= view.tier;
        return el('li', { class: `season-step${got ? ' got' : r.tier === view.tier + 1 ? ' next' : ''}${r.item ? ' look' : ''}`, 'data-step': r.tier, title: `Step ${r.tier}: ${r.xp.toLocaleString()} XP${got ? ' (yours)' : ''}` },
          el('span', { class: 'season-num', text: String(r.tier) }), prize(r, look), got ? el('span', { class: 'season-tick' }, icon('check')) : null);
      })),
      el('p', { class: 'hint', text: `After step ${SEASON_TIERS}: ${SEASON_EXTRA_COINS} coins for every ${SEASON_EXTRA_XP.toLocaleString()} XP.` }),
      el('div', { class: 'season-rank' }, icon('trophy'),
        el('div', { class: 'grow' }, el('b', { text: 'Ranked' }),
          el('small', { class: 'muted', text: rank
            ? `Ranks start over on ${MONTHS[next.month]} 1. Finish the month in ${rank.name}: ${SEASON_RANK_COINS[rank.tier]} coins, and you start again at ${rankFor(seasonRankStart(rp)).name}.`
            : `Ranks start over every month, with up to ${SEASON_RANK_COINS.master} coins for the rank you reach. ${signedIn ? '' : 'Sign in to play Ranked.'}`.trim() })),
        rank ? rankBadge(rp) : null),
      el('div', { class: 'row season-end' },
        el('span', { class: 'muted', text: `Next: ${next.name}, from ${MONTHS[next.month]} 1` }),
        el('button', { class: 'btn small', onClick: () => { dialog.close(); onCustomize?.(); } }, icon('shirt'), 'Customize')));
  };
  render();
  requestAnimationFrame(() => runPreview(preview, () => outfit(s), { runner: false }));
  return Object.assign(dialog, { update: (v, points) => { view = v; rp = points; if (dialog.overlay.isConnected) render(); } });
}

/** After a match: how far the season moved and what it gave, for the scoreboard. */
export function seasonGain(view, got) {
  const s = seasonOf(view.n), step = seasonStep(view), look = outfit(s), coins = got.reduce((a, r) => a + (r.coins ?? 0), 0);
  return el('div', { class: 'season-gain', style: `--tint:${s.tint}` },
    el('div', { class: 'season-bar' },
      icon('gift'),
      el('div', { class: 'grow' },
        el('b', { text: `${s.name} · step ${view.tier}` }),
        el('div', { class: 'bar xp' }, el('i', { style: `width:${step.pct}%` })),
        el('small', { class: 'muted', text: `${step.left.toLocaleString()} XP to ${view.tier < SEASON_TIERS ? `step ${view.tier + 1}` : 'more coins'}` }))),
    got.length ? el('div', { class: 'season-got' },
      coins ? el('span', { class: 'season-step got' }, icon('coin'), el('b', { text: `+${coins}` })) : null,
      got.filter((r) => r.item).map((r) => el('span', { class: 'season-step got look' }, prize(r, look)))) : null);
}
