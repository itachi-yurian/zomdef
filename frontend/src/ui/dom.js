import { icon, pictured } from './icons.js';
import { sound } from '../core/audio/bus.js';

/** Tiny DOM helpers shared by the UI modules. */
export function el(tag, props = {}, ...children) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (k === 'class') node.className = v;
    else if (k === 'text') node.textContent = v;
    else if (k === 'html') node.innerHTML = v; // only ever used with static, trusted markup
    else if (k.startsWith('on')) node.addEventListener(k.slice(2).toLowerCase(), v);
    else if (v === true) node.setAttribute(k, '');
    else if (v !== false && v != null) node.setAttribute(k, v);
  }
  for (const c of children.flat()) if (c != null) node.append(c);
  return node;
}

let toastHost;
const TOAST_SOUND = { good: 'good', bad: 'bad' };
const inMatch = () => document.body.classList.contains('in-game');
const drop = (t) => { clearTimeout(t.timer); t.classList.add('out'); setTimeout(() => t.remove(), 300); };

/** In a match three messages at most, and only as many as fit there: the oldest make room (never one with a button on it), if there is a choice not one that stands out. */
function makeRoom(older) {
  if (!toastHost) return;
  const room = parseFloat(document.body.style.getPropertyValue('--notes-room')) || Infinity, plain = older.filter((o) => !o.querySelector('button'));
  plain.slice(0, -2).forEach(drop);
  const last = plain.slice(-2).sort((a, b) => a.classList.contains('strong') - b.classList.contains('strong'));
  for (const x of [...toastHost.querySelectorAll('.out'), ...last]) { // (what is fading out goes first)
    if (toastHost.scrollHeight <= room) break;
    clearTimeout(x.timer);
    x.remove();
  }
}

/** There is less room for them than a moment ago. */
export function fitNotes() { if (inMatch() && toastHost?.childElementCount) makeRoom([...toastHost.children].filter((x) => !x.classList.contains('out'))); }

let hushed = false;
/** Nothing new is put up while `fn` runs (what the others are doing, while you read what the match brought you). */
export function hush(fn) { hushed = true; try { fn(); } finally { hushed = false; } }

/**
 * Puts a short message at the edge of the screen: at the top in the menus, small and at the right (under the
 * map) during a match, where only a few fit at a time. The same message again just stays longer.
 * `strong`: stands out more. `sub`: more about it, in smaller letters. `no`: what a small cross next to the button does.
 * Returns whether it is a new one.
 */
export function note(msg, { kind = 'info', ms = 3200, action = null, no = null, strong = false, sub = '' } = {}) {
  if (hushed) return false;
  toastHost ??= document.body.appendChild(el('div', { id: 'toasts', 'aria-live': 'polite' }));
  const live = [...toastHost.children].filter((x) => !x.classList.contains('out'));
  let t = live.find((x) => x.said === msg);
  const fresh = !t;
  if (fresh) {
    const words = pictured(msg);
    if (sub) words.push(el('span', { class: 'more' }, words.pop(), ' ', el('small', { text: sub })));
    t = el('div', { class: `toast ${kind}${strong ? ' strong' : ''}` }, words,
      action ? el('span', { class: 'acts' }, el('button', { class: 'btn small accent', onClick: () => { drop(t); action.onClick(); }, text: action.label }),
        no ? el('button', { class: 'btn small icon no', 'aria-label': 'No', onClick: () => { drop(t); no(); } }, icon('close')) : null) : null);
    t.said = msg;
    toastHost.append(t);
    if (inMatch()) makeRoom(live);
  } else { t.classList.remove('again'); void t.offsetWidth; t.classList.add('again'); }
  clearTimeout(t.timer);
  t.timer = setTimeout(() => drop(t), ms);
  return fresh;
}

/** The messages of a match make room for the scoreboard (the ones with a button stay). `sign`: only those that start with this one go. */
export function clearNotes(sign = null) { for (const t of toastHost?.children ?? []) if (sign ? t.said.startsWith(sign) : !t.querySelector('button')) drop(t); }

/** Messages with a button are offers of the menu ("Open", "Look"): they go when the menu does. */
export function clearOffers() { for (const t of toastHost?.children ?? []) if (t.querySelector('button')) drop(t); }

/** A short message with a sound. `snd`: which one (null: none; left out: one that fits its kind). */
export function toast(msg, kind = 'info', ms = 3200, action = null, snd = undefined) {
  if (note(msg, { kind, ms, action }) && snd !== null) sound.play(snd ?? TOAST_SOUND[kind] ?? 'info', { vol: snd ? 1 : inMatch() ? 0.55 : 0.8 });
}

/** Open or close a panel, with its sound (nothing happens if it already is). */
export function setOpen(node, open) {
  if (node.hidden === !open) return;
  node.hidden = !open;
  sound.play(open ? 'open' : 'close', { vol: 0.7 });
}

/** Modal dialog. Returns {close}. */
const openModals = []; // newest last: Esc closes only the top one

export function modal(title, body, { onClose, wide = false, head = null, bodyClass = '' } = {}) {
  let closed = false;
  const close = () => {
    if (closed) return;
    closed = true;
    overlay.remove();
    openModals.splice(openModals.indexOf(overlay), 1);
    document.removeEventListener('keydown', onKey);
    sound.play('close');
    onClose?.();
  };
  const onKey = (e) => { if (e.key === 'Escape' && overlay.isConnected && openModals[openModals.length - 1] === overlay) { e.stopPropagation(); close(); } };
  const overlay = el('div', { class: 'overlay', onClick: (e) => e.target === overlay && close() },
    el('div', { class: `dialog panel${wide ? ' wide' : ''}`, role: 'dialog', 'aria-modal': 'true', 'aria-label': title },
      el('div', { class: 'dialog-head' }, el('h2', { text: title }),
        el('button', { class: 'btn small icon ghost', 'aria-label': 'Close', onClick: close }, icon('close'))),
      head,
      el('div', { class: `dialog-body ${bodyClass}` }, body)));
  overlay.shut = close;
  document.body.append(overlay);
  sound.play('open');
  openModals.push(overlay);
  document.addEventListener('keydown', onKey);
  overlay.querySelector('.dialog-head .btn').focus({ preventScroll: true });
  return { close, overlay };
}

/** Close whatever is open (a match begins). */
export const closeModals = () => { for (const o of [...openModals]) o.shut(); };

const ERRORS = {
  name_not_allowed: 'Please pick a different name.',
  too_fast: 'Slow down a little.',
  skill_full: 'That skill is full.',
  other_path: 'You have taken the other path. A reset opens both again.',
  above_empty: 'Put a point into the skill above it first.',
  above_not_full: 'Fill the skills above it first.',
  no_points: 'No skill points left.',
  not_in_a_match: 'You can take points back after the match.',
  nothing_to_reset: 'There are no points to take back.',
  room_not_found: 'Room not found. Check the code and try again.',
  room_full: 'That room is full.',
  sign_in_for_ranked: 'Log in to play Ranked: rank points are saved on your account.',
  ranked_is_public: 'Ranked matches use matchmaking, not private rooms.',
  match_in_progress: 'That match has already started.',
  already_in_room: 'You are already in a room.',
  not_leader: 'Only the room leader can do that.',
  no_bots_in_ranked: 'Ranked is for people only.',
  not_enough_players: 'Not enough players to start this mode.',
  players_not_ready: 'Everyone must be ready first.',
  rate_limited: 'Slow down a little!',
  offline: 'You are offline. Reconnecting…',
  timeout: 'The server did not respond.',
  server_busy: 'The server is busy. Try again in a moment.',
  server_unreachable: 'Cannot reach the game server.',
  invalid_request: 'That request was not valid.',
  invalid_auth: 'Invalid name. Use 2–16 letters, numbers, spaces, _ or -.',
  username_required: 'Please enter a name first.',
  already_in_clan: 'You are already in a clan. Leave it first.',
  tag_taken: 'That clan tag is taken.',
  name_taken: 'That clan name is taken.',
  clan_not_found: 'No clan with that tag.',
  clan_full: 'That clan is full (20 players).',
  not_in_clan: 'You are not in a clan.',
  clans_unavailable: 'Clans are being set up on the server — try again soon.',
  not_signed_in: 'Log in to use this.',
  not_enough_coins: 'Not enough coins yet — play matches to earn more.',
  already_owned: 'You already own that.',
  unknown_item: 'That item is not in the shop.',
  shop_unavailable: 'The shop is being set up on the server — try again soon.',
  not_friends: 'You can only invite friends.',
  friend_offline: 'Your friend is offline right now.',
  already_here: 'They are already in your lobby.',
  user_not_found: 'No player with that name.',
  username_taken: 'Somebody already has that name. Try another one.',
  has_a_name: 'You have chosen your name already.',
  after_the_match: 'You can do that after the match.',
  signed_out: 'Please log in again.',
  already_requested: 'Already requested.',
  cannot_friend_self: "That's you!",
  no_request: 'No pending request from that player.',
  not_unlocked: 'Not unlocked yet.',
  level_too_low: 'Your level is too low for that.',
  accounts_unavailable: 'Accounts are not enabled on this server.',
  not_in_room: 'Make or join a room first, then invite.',
  empty: 'Type a message first.',
  rules_first: 'Please close the game, open it again and say yes to the rules first.',
  chat_off: 'Your chat is off, because of what you wrote.',
  that_is_you: "That's you!",
  too_many_reports: 'That is enough for today. Thank you for your help!',
  too_many_blocked: 'Your list is full. Unblock somebody first (Settings, Account).',
  you_blocked_them: 'You have blocked this player. Unblock them first (Settings, Account).',
  wrong_code: 'That is not the code.',
  code_used: 'That code was used already.',
  not_the_owner: 'This is only for the owner of the game.',
  no_report: 'Somebody has taken care of that already.',
  shut_out: 'You cannot play any more, because you broke the rules of the game.',
};
export const errorText = (code) => ERRORS[code] ?? `Something went wrong (${code}).`;

/** Typing is off for them. `until`: when it goes on again (0: never). */
export function chatOffText(until) {
  const when = until && new Date(until).toLocaleString(undefined, { weekday: 'long', hour: '2-digit', minute: '2-digit' });
  return `Your chat is off${when ? ` until ${when}` : ' for good'}, because of what you wrote. The quick phrases still work.`;
}
