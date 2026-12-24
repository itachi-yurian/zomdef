import {
  COLLECTION, LOOK_KINDS, GENDERS, TONES, HAIRS, DYES, BODY_KINDS, DEFAULT_LOOK, sanitizeLook, lookUnlocked, lookShown, bodyOf, randomBody, hairsFor, seasonAt, levelForXp, xpForLevel, petsBefore, SKILL_GROUPS, readSkillNumbers,
} from '@zd/shared';
import { el, modal, toast, errorText } from './dom.js';
import { icon } from './icons.js';
import { Portrait, faceOf } from './portrait.js';
import { headPicture, kindWord, lookPicture } from './pictures.js';
import { runPreview } from './preview.js';

const LOOK_KEY = 'zd.look';
const XP_KEY = 'zd.xp';
const PROGRESS_KEY = 'zd.progress';

/** What is written in a guest's token (only the server can write one, everybody can read it). */
function readToken(token) {
  try { return JSON.parse(atob(token.split('.')[0].replace(/-/g, '+').replace(/_/g, '/'))); } catch { return null; }
}
/** One from before pets were sold: the server turns the pets of its level into theirs at the next connection. */
function beforePets(token) { const t = readToken(token); return !!t && !t.p; }

/**
 * Unlockable looks. Your level comes from the server: guests carry it in a server-signed token
 * (stored here), signed-in players from their account. The server re-checks every choice, so a
 * locked item picked by editing the page is simply ignored in the match.
 */
export const progress = {
  get xp() { return Math.max(0, Number(localStorage.getItem(XP_KEY)) || 0); },
  get level() { return levelForXp(this.xp); },
  get token() { return localStorage.getItem(PROGRESS_KEY) || undefined; },
  /** Keep the best progress we have been given (a server with a different key would hand out a fresh 0-xp token). */
  save(token, xp) {
    if (!(xp >= this.xp)) return false;
    if (token) localStorage.setItem(PROGRESS_KEY, token);
    localStorage.setItem(XP_KEY, String(xp));
    return true;
  },
  setAccountXp(xp) { this.accountXp = xp; },
  /** What this device earned as a guest is on an account now. */
  forget() { localStorage.removeItem(PROGRESS_KEY); localStorage.removeItem(XP_KEY); },
  get shownXp() { return this.accountXp ?? this.xp; },
  shownLevel() { return levelForXp(this.shownXp); },
  /** Coins and bought shop looks, as the server last said (accounts: from the database; guests: their signed token). */
  get coins() { return Math.max(0, Number(localStorage.getItem('zd.coins')) || 0); },
  get owned() {
    let own = [];
    try { const o = JSON.parse(localStorage.getItem('zd.owned')); if (Array.isArray(o)) own = o; } catch { /* nothing yet */ }
    return this.accountXp === undefined && beforePets(this.token) ? [...new Set([...own, ...petsBefore(this.xp)])] : own;
  },
  setShop(coins, owned) {
    if (Number.isFinite(coins)) localStorage.setItem('zd.coins', String(coins));
    if (Array.isArray(owned)) localStorage.setItem('zd.owned', JSON.stringify(owned));
  },
  /** Your skill tree, {skill: points}: as the server last said (it sends numbers, see shared/skills), and before that as a guest's token does. */
  setSkills(numbers) { this._tree = numbers; },
  get skills() {
    const k = this._tree === undefined ? readToken(this.token)?.k : null;
    return readSkillNumbers(k ? Object.fromEntries(SKILL_GROUPS.map((g, i) => [g, k[i]])) : this._tree);
  },
  /** Best wave cleared (kept by the menu from what the server says): unlocks the milestone looks. */
  get best() { return Math.max(0, Number(localStorage.getItem('zd.best')) || 0); },
};

/**
 * Your look. Whoever has not chosen who they are yet gets a character by chance, and keeps it. Until you choose a pet
 * it is Rusty, but only if he is yours (that is checked wherever it matters).
 */
export function loadLook() {
  let look = { ...DEFAULT_LOOK, pet: 'dog' };
  try { Object.assign(look, JSON.parse(localStorage.getItem(LOOK_KEY))); } catch { /* start afresh */ }
  const body = bodyOf(look);
  if (Object.keys(body).length < Object.keys(BODY_KINDS).length) saveLook(look = { ...look, ...randomBody(Math.random, body) });
  return look;
}
function saveLook(look) { localStorage.setItem(LOOK_KEY, JSON.stringify(look)); }

const KINDS = [['you', 'You'], ['hat', 'Hats', 'cadet'], ['color', 'Shirts', 'shirt'], ['skin', 'Weapons', 'assault_rifle'], ['pet', 'Pets', 'dog'], ['trail', 'Trails', 'boot'], ['name', 'Names', 'nametag'], ['emote', 'Dances', 'dance']];
/** What has to be said about a tab. */
const NOTES = {
  pet: 'A pet fetches loot and goes for zombies. They all help you equally well. In Ranked they are only there for company.',
  trail: 'What you leave behind when you run.',
  name: 'The colours your name is written in, for everybody to see.',
  emote: 'Tap one to see it. In a match, press the dance button (or C).',
};

/**
 * Opens the Customize dialog on `tab`, for somebody called `name`. `onChange(look)` is called with every (server-safe) change;
 * `onBuy(id)` asks the server to buy a shop look ({ok, coins, owned} back);
 * `onSeason()` opens the season page (for a look of this season that you do not have yet), `onLevels()` the levels page.
 */
export function openCustomize({ onChange, onBuy, onSeason, onLevels, tab = 'you', name = '' }) {
  const level = progress.shownLevel(), xp = progress.shownXp;
  const best = progress.best, { month } = seasonAt();
  let look = sanitizeLook(loadLook(), level, best, progress.owned);
  let trying = null; // a shop item being tried on: {kind, it}
  let watching = null; // the dance or gesture you are looking at: its id
  let buying = false;
  let now = look; // what the preview shows
  const hairs = {}; // the hairdo of each gender, for when you change your mind
  const me = new Portrait();
  const preview = el('canvas', { class: 'look-preview', 'aria-label': 'Character preview' });
  const next = xpForLevel(level + 1), cur = xpForLevel(level);
  const head = el('div', { class: 'look-level' },
    el('button', { class: 'lvl-badge', title: 'What every level gives', 'aria-label': `Level ${level}. See what every level gives`, onClick: () => { dialog.close(); onLevels?.(); } }, el('small', { text: 'LEVEL' }), el('b', { text: String(level) })),
    el('div', { class: 'grow' },
      el('div', { class: 'bar xp' }, el('i', { style: `width:${Math.min(100, ((xp - cur) / Math.max(1, next - cur)) * 100)}%` })),
      el('small', { class: 'muted', text: `${(next - xp).toLocaleString()} XP to level ${level + 1}. Trophy: a reward for clearing waves. Gift: part of this month's season.` }),
      el('button', { class: 'link', id: 'btn-all-levels', text: 'What every level gives', onClick: () => { dialog.close(); onLevels?.(); } })),
    el('div', { class: 'coin-badge', id: 'coin-balance', title: 'Coins: earned in every match' }, icon('coin'), el('b', { text: '0' })));
  const buyBar = el('div', { class: 'buy-bar', id: 'buy-bar' });
  const buy = async () => {
    if (!trying || buying) return;
    buying = true;
    const r = await onBuy?.(trying.it.id).catch(() => ({ ok: false, error: 'offline' })) ?? { ok: false, error: 'offline' };
    buying = false;
    if (!r.ok) { toast(errorText(r.error), 'bad'); render(); return; }
    toast(`${trying.it.name} is yours!`, 'good', 3200, null, 'buy');
    if (trying.kind !== 'emote') { look = { ...look, [trying.kind]: trying.it.id }; saveLook(look); onChange?.(look); }
    trying = null;
    render();
  };
  const tabs = () => el('div', { class: 'tabs look-tabs', role: 'tablist' }, KINDS.map(([k, title, ic]) =>
    el('button', { class: `tab${k === tab ? ' on' : ''}`, role: 'tab', 'aria-selected': String(k === tab), 'data-tab': k, onClick: () => { tab = k; watching = null; if (trying?.kind === 'emote') trying = null; render(); } }, k === 'you' ? me.node : icon(ic), el('span', { text: title }))));
  // who you are: all of it free, and it goes with everything
  const be = (part) => { look = { ...look, ...part }; saveLook(look); render(); onChange?.(look); };
  const beTile = (kind, it, part, cls = '') => el('button', {
    class: `look-tile${cls}${look[kind] === it.id ? ' on' : ''}`, role: 'radio', 'aria-checked': String(look[kind] === it.id), 'data-look': `${kind}:${it.id}`, onClick: () => be(part),
  }, headPicture({ ...look, ...part }), el('b', { text: it.name }));
  const beDot = (kind, it) => el('button', {
    class: `look-dot${look[kind] === it.id ? ' on' : ''}`, role: 'radio', 'aria-checked': String(look[kind] === it.id), 'aria-label': it.name, title: it.name, 'data-look': `${kind}:${it.id}`, onClick: () => be({ [kind]: it.id }),
  }, el('i', { class: 'swatch-dot', style: `background:${it.value}` }));
  const group = (title, chosen, cls, nodes) => el('div', { class: 'look-group' }, // what there is to choose from, under a heading with your choice next to it
    el('h4', {}, title, chosen ? el('small', { text: chosen }) : null), el('div', { class: cls, role: 'radiogroup', 'aria-label': title }, nodes));
  const nameOf = (list, kind) => list.find((it) => it.id === look[kind])?.name;
  const you = () => {
    const hairOf = (g) => (g === look.gender ? look.hair : hairs[g] ?? ((HAIRS.find((h) => h.id === look.hair)?.for ?? g) === g ? look.hair : hairsFor(g)[0].id));
    hairs[look.gender] = look.hair;
    return el('div', { class: 'look-section look-you' },
      group('Gender', '', 'look-tiles two', GENDERS.map((g) => beTile('gender', g, { gender: g.id, hair: hairOf(g.id) }, ' big'))),
      group('Skin tone', nameOf(TONES, 'tone'), 'look-dots five', TONES.map((t) => beDot('tone', t))),
      group('Hair', nameOf(HAIRS, 'hair'), 'look-tiles', hairsFor(look.gender).map((h) => beTile('hair', h, { hair: h.id }))),
      group('Hair colour', nameOf(DYES, 'dye'), 'look-dots', DYES.map((d) => beDot('dye', d))),
      el('button', { class: 'btn small', id: 'btn-surprise', onClick: () => be(randomBody()) }, icon('refresh'), 'Surprise me'));
  };
  const section = ([kind, title]) => el('div', { class: 'look-section' },
    NOTES[kind] ? el('p', { class: 'look-note', text: NOTES[kind] }) : null,
    el('div', { class: 'look-tiles', role: 'radiogroup', 'aria-label': title }, COLLECTION[kind].filter((it) => lookShown(it, month, progress.owned)).map((it) => {
      const locked = !lookUnlocked(it, level, best, progress.owned), worn = kind in LOOK_KINDS; // (nobody wears an emote: you only look at it)
      const forSale = locked && !!it.price; // a shop item you can try on and buy...
      const later = forSale && it.level > level; // ...once your level is high enough
      const toEarn = locked && it.season !== undefined; // opens the season page
      const need = it.gift ?? (it.wave ? `Clear wave ${it.wave}` : `Unlocks at level ${it.level}`);
      const on = trying ? trying.it === it : (worn ? look[kind] : watching) === it.id;
      const tile = el('button', {
        class: `look-tile${on ? ' on' : ''}${locked ? ' locked' : ''}${it.price ? ' shop' : ''}${it.season === month ? ' season-look' : ''}${worn ? '' : ' watch'}`, role: 'radio', 'aria-checked': String(on),
        'data-look': `${kind}:${it.id}`, disabled: locked && worn && !forSale && !toEarn, title: forSale ? `${it.name}: ${later ? `level ${it.level} and ` : ''}${it.price} coins` : locked ? need : it.wave ? `${it.name} (wave ${it.wave} reward)` : it.name,
        onClick: () => {
          if (toEarn && worn) { dialog.close(); onSeason?.(); return; }
          watching = worn ? null : it.id;
          if (forSale) { trying = { kind, it }; render(); return; }
          trying = null;
          if (worn) { look = { ...look, [kind]: it.id }; saveLook(look); }
          render();
          if (worn) onChange?.(look);
        },
      },
      lookPicture(kind, it.id, look),
      el('b', { text: it.name }),
      later ? icon('lock', 'later') : null,
      forSale ? el('small', { class: 'price' }, later ? el('span', { text: `Lv ${it.level}` }) : null, icon('coin'), String(it.price))
        : locked ? el('small', {}, icon(it.season === undefined ? 'lock' : 'gift'), it.season !== undefined ? 'Season' : it.gift ? it.short : it.wave ? `Wave ${it.wave}` : `Lv ${it.level}`)
          : it.wave ? el('small', { class: 'wave-reward' }, icon('trophy'), `W${it.wave}`) : it.gift ? el('small', { class: 'wave-reward' }, icon(it.season === undefined ? 'star' : 'gift'), it.short) : it.price ? el('small', { class: 'owned', text: 'Owned' })
            : worn ? null : el('small', { text: kindWord(kind, it.id) }));
      return tile;
    })));
  const body = el('div', { class: 'customize' });
  const render = () => {
    const at = body.contains(document.activeElement) ? document.activeElement.dataset.look : null;
    me.set(faceOf(look, 1));
    head.querySelector('#coin-balance b').textContent = progress.coins.toLocaleString();
    if (trying) {
      const { it } = trying, short = it.price - progress.coins;
      const why = it.level > level ? `From level ${it.level} on, for ${it.price} coins` : short > 0 ? `${short} more coins needed — play matches to earn them` : null;
      buyBar.replaceChildren(el('span', {}, el('small', { text: 'Trying on' }), it.name),
        why ? el('small', { class: 'muted', text: why }) : el('button', { class: 'btn primary', id: 'btn-buy', disabled: buying, onClick: buy }, 'Buy', icon('coin'), String(it.price)),
        el('button', { class: 'btn small icon ghost', 'aria-label': 'Cancel', title: 'Cancel', onClick: () => { trying = null; render(); } }, icon('close')));
    } else buyBar.replaceChildren();
    const shown = { ...look, laps: tab === 'trail', big: tab === 'name' }; // (a trail is seen best when you run round and round)
    if (trying) shown[trying.kind] = trying.it.id; else if (watching) shown.emote = watching;
    shown.loud = !!shown.emote;
    body.replaceChildren(head, el('div', { class: 'look-wrap' }, preview,
      el('div', { class: 'look-lists' }, tabs(), tab === 'you' ? you() : section(KINDS.find(([k]) => k === tab)))), buyBar);
    now = shown;
    if (at) body.querySelector(`[data-look="${at}"]`)?.focus({ preventScroll: true }); // (the tiles are new ones)
  };
  render();
  const dialog = modal('Customize', body, { wide: true });
  requestAnimationFrame(() => runPreview(preview, () => now, { name }));
  return dialog;
}
