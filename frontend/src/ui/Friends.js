import { el, modal, toast, errorText } from './dom.js';
import { icon } from './icons.js';
import { sound } from '../core/audio/bus.js';
import { openAccount } from './AccountUI.js';
import { MODE_RULES } from '@zd/shared';

const canShare = () => !!navigator.share && matchMedia('(pointer: coarse)').matches;
export const roomLink = (code) => `${location.origin}${location.pathname}?join=${code}`;

export async function copyText(text, done) {
  try { await navigator.clipboard.writeText(text); toast(done, 'good'); } catch { toast(`Copy this: ${text}`, 'warn', 6000); }
}

/** Sends the link of a room: the phone's own share window, or the clipboard on a computer. */
export async function shareRoom(code) {
  const url = roomLink(code);
  if (canShare()) {
    try { await navigator.share({ title: 'Zombie Defense', text: `Join my Zombie Defense lobby: ${code}`, url }); return; } catch (e) { if (e?.name === 'AbortError') return; }
  }
  copyText(url, 'Invite link copied');
}

const PLACE = { menu: 'in the menu', lobby: 'in a lobby', match: 'in a match' };
const ORDER = (f) => (f.status === 'incoming' ? 0 : f.status === 'outgoing' ? 3 : f.online ? 1 : 2);

/**
 * The friends window. In a lobby it is the invite window: send the link to anybody, or call friends in with one
 * tap, also those who are offline (they get it when they open the game). From the menu an invite opens a lobby first.
 */
export function openFriends(app) {
  const room = () => (app.room && !app.game ? app.room : null), here = room();
  const list = el('div', { class: 'friend-list' }), body = el('div', { class: 'stack friends' });
  let timer = null;
  const m = modal(here ? 'Invite friends' : 'Friends', body, { onClose: () => { clearInterval(timer); app.friendsWindow = null; } });
  app.friendsWindow = { close: m.close, draw: () => {} };
  if (here) {
    body.append(el('div', { class: 'invite-link sunk' },
      el('span', { class: 'col grow' }, el('b', { text: 'Send the link' }), el('small', { class: 'muted', text: 'No account needed' })),
      el('button', { class: 'btn info', id: 'invite-share', onClick: () => shareRoom(here.code) }, icon(canShare() ? 'share' : 'copy'), canShare() ? 'Send' : 'Copy link')));
  }
  if (!app.account.signedIn) {
    body.append(
      el('p', { text: here ? 'With an account you can also call your friends in with one tap.' : 'Add players by name, see who is online and invite them into your lobby.' }),
      el('p', { class: 'muted', text: 'Friends are saved on your account. Sign in to use this.' }),
      el('button', { class: 'btn primary block', id: 'friends-signin', onClick: () => { m.close(); openAccount(app); } }, icon('user'), 'Sign in'));
    return m;
  }

  const name = el('input', { class: 'field', id: 'friend-name', placeholder: 'Add by username', maxlength: 16, autocapitalize: 'none', autocomplete: 'off', spellcheck: 'false', enterkeyhint: 'send', 'aria-label': 'Username of a friend' });
  const act = async (event, username) => {
    const r = await app.accountRequest(event, { username });
    app.check(r);
    refresh();
    return r.ok;
  };
  const add = el('form', { class: 'row friend-add' }, name, el('button', { class: 'btn primary', id: 'friend-add', type: 'submit', text: 'Add' }));
  add.addEventListener('submit', async (e) => {
    e.preventDefault();
    const n = name.value.trim();
    if (n && await act('friends:request', n)) { toast(`Asked ${n} to be your friend`, 'good'); name.value = ''; }
  });
  body.append(list, add);
  list.append(el('p', { class: 'muted', text: 'Loading…' }));

  const row = (f) => {
    const now = room(), mine = !!now?.members.some((x) => x.acc && x.name.toLowerCase() === f.username.toLowerCase());
    const friend = f.status === 'friend', sent = !!now && app.invited.has(`${now.code}|${f.username}`);
    const state = f.status === 'incoming' ? 'wants to be friends' : f.status === 'outgoing' ? 'request sent' : mine ? 'in your lobby' : f.online ? PLACE[f.at] ?? 'online' : 'offline';
    const x = el('button', { class: 'btn small icon ghost', 'aria-label': `Remove ${f.username}`, title: 'Remove' }, icon('close'));
    x.addEventListener('click', () => { // twice, so nobody is lost by a slip of the thumb
      if (x.classList.contains('sure')) { act('friends:remove', f.username); return; }
      x.className = 'btn small danger sure'; x.textContent = 'Remove?';
      setTimeout(() => { if (x.isConnected) { x.className = 'btn small icon ghost'; x.replaceChildren(icon('close')); } }, 3000);
    });
    return el('div', { class: 'friend-row' },
      el('span', { class: `dot ${f.online ? 'connected' : ''}` }),
      el('span', { class: 'col grow' }, el('b', { text: f.username }), el('small', { class: 'muted', text: state })),
      f.status === 'incoming' ? el('button', { class: 'btn small primary', 'data-accept': f.username, onClick: () => act('friends:accept', f.username), text: 'Accept' }) : null,
      friend && f.code && !now ? el('button', { class: 'btn small primary', 'data-join': f.username, onClick: () => { m.close(); app.joinRoom(f.code); }, text: 'Join' }) : null,
      friend && !mine ? el('button', { class: `btn small ${f.online ? 'accent' : ''}`, 'data-invite': f.username, disabled: sent, onClick: async (e) => {
        e.currentTarget.disabled = true;
        const was = !!room();
        if (await app.inviteFriend(f) && !was) m.close(); // (a lobby opened for it)
        else draw();
      }, text: sent ? 'Sent' : 'Invite' }) : null,
      x);
  };
  const draw = () => {
    if (list.querySelector('.sure')) return; // (don't pull it away from under a finger)
    const all = [...app.friends].sort((a, b) => ORDER(a) - ORDER(b) || a.username.localeCompare(b.username));
    list.replaceChildren(...(all.length ? all.map(row) : [el('p', { class: 'muted', text: 'No friends yet. Add someone by their username, or tap + next to a player in your lobby.' })]));
  };
  const refresh = async () => { // (it draws when the answer is there)
    const r = await app.loadFriends();
    if (!r.ok && list.isConnected && !app.friends.length) list.replaceChildren(el('p', { text: errorText(r.error) }));
  };
  app.friendsWindow.draw = draw;
  if (app.friends.length) draw();
  refresh();
  timer = setInterval(() => { if (!document.hidden && app.socket.online) refresh(); }, 5000); // who comes and goes
  return m;
}

/** Somebody opened an invite link and has no name yet: ask for one, then straight into the lobby. */
export function askName(app, code) {
  const name = el('input', { class: 'field', id: 'invited-name', placeholder: 'Your name', maxlength: 16, autocomplete: 'nickname', spellcheck: 'false', enterkeyhint: 'go', 'aria-label': 'Your name' });
  const form = el('form', { class: 'stack' }, el('p', { text: `A friend is waiting for you in room ${code}. What should we call you?` }), name,
    el('button', { class: 'btn primary big block', id: 'invited-go', type: 'submit' }, icon('play'), 'Join'));
  const m = modal('You are invited!', form);
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    const n = name.value.trim();
    if (!app.validName(n)) { toast(errorText('invalid_auth'), 'bad'); name.focus(); return; }
    m.close();
    app.menu.nameInput.value = n;
    app.menu._join();
  });
  name.focus({ preventScroll: true });
  return m;
}

/**
 * Cards for what friends want from you: come into their lobby, be friends. They stay until you answer; during a
 * match they wait out of sight (see main.css; only a small message says that something came).
 */
export class FriendCards {
  constructor() {
    this.cards = new Map(); // key -> {node, timer}
    this.rang = 0;
    this.host = document.body.appendChild(el('div', { id: 'friend-cards', 'aria-live': 'polite' }));
  }

  invite({ from, code, mode }, onJoin, onNo) { this._add(`room:${code}`, 'users', from, ' invites you', `${MODE_RULES[mode]?.short ?? 'Match'} · Room ${code}`, 'Join', onJoin, onNo, 15 * 60e3); }
  ask(from, onYes) { this._add(`ask:${from}`, 'user', from, '', 'wants to be friends', 'Accept', onYes, null, 15 * 60e3); }

  _add(key, pic, from, rest, sub, yes, onYes, onNo, ms) {
    this.drop(key);
    const node = el('div', { class: 'friend-card panel', role: 'group', 'data-card': key },
      icon(pic, 'lg'),
      el('span', { class: 'col grow' }, el('span', { class: 'who' }, el('b', { text: from }), rest), el('small', { class: 'muted', text: sub })),
      el('button', { class: 'btn small primary yes', onClick: () => { this.drop(key); onYes(); }, text: yes }),
      el('button', { class: 'btn small icon ghost no', 'aria-label': 'Not now', title: 'Not now', onClick: () => { this.drop(key); onNo?.(); } }, icon('close')));
    this.host.prepend(node);
    this.cards.set(key, { node, timer: setTimeout(() => this.drop(key), ms) });
    if (this.cards.size > 3) this.drop(this.cards.keys().next().value); // the oldest one goes
    this.place();
    if (document.body.classList.contains('in-game') || Date.now() - this.rang < 4000) return;
    this.rang = Date.now();
    sound.play('found');
  }

  /** On a narrow screen the short messages start below the cards. */
  place() { document.body.style.setProperty('--cards', this.cards.size && innerWidth < 860 ? `${this.host.offsetHeight + 8}px` : '0px'); }

  clear() { for (const k of [...this.cards.keys()]) this.drop(k); }

  drop(key) {
    const c = this.cards.get(key);
    if (!c) return;
    clearTimeout(c.timer);
    c.node.remove();
    this.cards.delete(key);
    this.place();
  }
}
