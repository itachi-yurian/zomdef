import { seasonAt, seasonOf, seasonTrack, seasonXpFor, seasonRankStart, rankFor, lookItem, bodyOf, DEFAULT_LOOK, MONTHS, SEASON_TIERS, SEASON_STEP_XP, SEASON_EXTRA_COINS, SEASON_RANK_COINS } from '@zd/shared';
import { el, modal } from './dom.js';
import { icon } from './icons.js';
import { rankBadge } from './AccountUI.js';
import { loadLook } from './Customize.js';
import { kindWord, lookPicture } from './pictures.js';
import { runPreview } from './preview.js';

const KEY = 'zd.season';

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
  return [lookPicture(r.kind, r.item, look), el('b', { text: lookItem(r.item).name }), el('small', { text: kindWord(r.kind, r.item) })];
}

/** You in the looks of a season: a track has a shirt, a weapon skin and a pet twice, so there are two outfits. */
function outfits(s) {
  const l = s.looks, first = { ...DEFAULT_LOOK, ...bodyOf(loadLook()), hat: l.hat, color: l.color, skin: l.skin, pet: l.pet, trail: l.trail, name: l.name };
  return [first, { ...first, color: l.shirt, skin: l.gear, pet: l.pal }];
}
const TURN = 5200; // ms: how long the stage of the season page shows one thing

/**
 * The season page. `view` is your place on the track, `rp` your rank points (null for guests), `name` what you are
 * called, `onCustomize` opens the wardrobe. Returns the dialog with `update(view, rp)`.
 */
export function openSeason({ view, rp = null, signedIn = false, name = '', onCustomize }) {
  const body = el('div', { class: 'season' });
  const dialog = modal('Season', body, { wide: true });
  const preview = el('canvas', { class: 'look-preview season-preview', 'aria-label': 'All looks of this season' });
  const label = el('small', { class: 'season-shown' });
  let s = seasonOf(view.n), since = performance.now(), chosen = null; // the step whose look you want to see
  /** What the stage shows: the look you tapped, or one after the other the outfits, the trail and the dance. */
  const shown = () => {
    const [a, b] = outfits(s), now = Math.floor((performance.now() - since) / TURN) % 4;
    if (!chosen) return [a, { ...a, laps: true }, b, { ...b, emote: s.looks.dance }][now];
    const o = Object.values(b).includes(chosen.item) && !Object.values(a).includes(chosen.item) ? b : a;
    return chosen.kind === 'emote' ? { ...b, emote: chosen.item, loud: true } : chosen.kind === 'trail' ? { ...o, laps: true } : o;
  };
  const show = (r) => {
    chosen = chosen === r ? null : r;
    since = performance.now();
    label.textContent = chosen ? lookItem(chosen.item).name : '';
    for (const n of body.querySelectorAll('button.season-step')) n.classList.toggle('on', n.dataset.item === chosen?.item);
    if (chosen) preview.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  };
  const render = () => {
    s = seasonOf(view.n);
    const step = seasonStep(view), next = seasonOf(view.n + 1), [look] = outfits(s), done = view.tier >= SEASON_TIERS;
    body.style.setProperty('--tint', s.tint);
    const rank = rp === null ? null : rankFor(rp);
    body.replaceChildren(
      el('div', { class: 'season-top' },
        el('div', { class: 'season-stage' }, preview, label),
        el('div', { class: 'season-info' },
          el('small', { class: 'season-no', text: `Season ${s.n} · ${MONTHS[s.month]} ${s.year}` }),
          el('h3', { text: s.name }),
          el('span', { class: 'pill' }, icon('clock'), timeLeft(s.end - Date.now())),
          el('p', { class: 'muted', text: `Every match and challenge moves you along: ${SEASON_TIERS} steps this month. Tap a look to see it on you. They come back in a year.` }),
          el('div', { class: 'season-bar' },
            el('div', { class: 'lvl-badge' }, el('small', { text: 'STEP' }), el('b', { text: String(view.tier) })),
            el('div', { class: 'grow' }, el('div', { class: 'bar xp' }, el('i', { style: `width:${step.pct}%` })),
              el('small', { class: 'muted', text: done ? `${step.left.toLocaleString()} XP to the next ${SEASON_EXTRA_COINS} coins` : `${step.left.toLocaleString()} XP to step ${view.tier + 1}` }))))),
      el('ol', { class: 'season-track', 'aria-label': 'Rewards' }, seasonTrack(view.n).map((r) => {
        const got = r.tier <= view.tier, props = { class: `season-step${got ? ' got' : r.tier === view.tier + 1 ? ' next' : ''}${r.item ? ' look' : ''}`, 'data-step': r.tier, title: `Step ${r.tier}: ${r.xp.toLocaleString()} XP${got ? ' (yours)' : ''}` };
        const inside = [el('span', { class: 'season-num', text: String(r.tier) }), ...prize(r, look), got ? el('span', { class: 'season-tick' }, icon('check')) : null];
        return r.item ? el('li', {}, el('button', { ...props, 'data-item': r.item, onClick: () => show(r) }, inside)) : el('li', props, inside);
      })),
      el('p', { class: 'hint', text: `After step ${SEASON_TIERS}: ${SEASON_EXTRA_COINS} coins for every ${SEASON_STEP_XP.toLocaleString()} XP.` }),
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
  requestAnimationFrame(() => runPreview(preview, shown, { runner: false, name }));
  return Object.assign(dialog, { update: (v, points) => { view = v; rp = points; if (dialog.overlay.isConnected) render(); } });
}

/** After a match: how far the season moved and what it gave, for the scoreboard. */
export function seasonGain(view, got) {
  const s = seasonOf(view.n), step = seasonStep(view), [look] = outfits(s), coins = got.reduce((a, r) => a + (r.coins ?? 0), 0);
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
