import { CLAN_REPORTS, REPORTS } from '@zd/shared';
import { el, modal, toast, errorText } from './dom.js';
import { icon } from './icons.js';
import { blockStore } from '../auth/fairStore.js';

/**
 * What you can do about somebody: report them, block them, and not block them any more. Somebody is {id, name} if you
 * have met them in a lobby or a match, {name} if they are an account in a list, {clan, name} if it is a clan.
 */
export const BLOCKED_NAME = 'Blocked player'; // what stands in their place

const meant = (p) => (p.clan ? { clan: p.clan } : p.id ? { id: p.id } : { name: p.name });

/** Somebody's name as a button, with a small flag: it leads to what you can do about them. `inside`: the name (and what stands with it), if it is more than a text. */
export function personBtn(app, p, inside = null, cls = '') {
  return el('button', { class: `who-btn ${cls}`.trim(), type: 'button', 'data-who': p.name, title: 'Report or block', 'aria-label': `${p.name}: report or block`, onClick: () => openPerson(app, p) },
    inside ?? el('b', { text: p.name }), icon('flag'));
}

/** Blocks somebody, or not any more. True if it worked. */
export async function setBlocked(app, p, on) {
  const r = await app.accountRequest('block:set', { ...(p.who ? { who: p.who } : meant(p)), on }, { needSignIn: false });
  if (!app.check(r)) return false;
  blockStore.set(r.who, r.name ?? p.name, on, !app.account.signedIn);
  app.onBlocked(p, on);
  toast(on ? `${p.name} is blocked` : `${p.name} is not blocked any more`, 'good');
  return true;
}

export function openPerson(app, p) {
  if (p.clan) return openReport(app, p);
  const on = p.blocked ?? app.isBlocked(p);
  const block = el('button', { class: `btn${on ? '' : ' danger'} block`, id: 'person-block', onClick: async () => {
    block.disabled = true;
    if (await setBlocked(app, p, !on)) m.close(); else block.disabled = false;
  } }, icon('ban'), on ? 'Unblock' : 'Block');
  const m = modal(p.name, el('div', { class: 'stack person' },
    el('button', { class: 'btn accent block', id: 'person-report', onClick: () => { m.close(); openReport(app, p); } }, icon('flag'), 'Report'),
    block,
    el('p', { class: 'muted', text: on ? 'You have blocked this player.' : 'Block: you see no name and no chat from them. They cannot trade with you, invite you or be your friend.' })));
  return m;
}

/** One tap on what is wrong sends it. The server adds what they have typed lately: nobody has to write anything, and nobody can make it up. */
export function openReport(app, p) {
  const body = el('div', { class: 'stack person' }), m = modal('Report', body);
  const send = async (why) => {
    for (const b of body.querySelectorAll('button')) b.disabled = true;
    const r = await app.accountRequest('report:send', { ...meant(p), why }, { needSignIn: false });
    if (!app.check(r)) { for (const b of body.querySelectorAll('button')) b.disabled = false; return; }
    sent();
  };
  const sent = () => {
    const can = !p.clan && !(p.blocked ?? app.isBlocked(p));
    body.replaceChildren(
      el('p', { class: 'person-thanks', id: 'report-sent' }, icon('check'), el('b', { text: 'Thank you! We will look at it.' })),
      ...(can ? [el('button', { class: 'btn danger block', id: 'report-block', onClick: async (e) => { const b = e.currentTarget; b.disabled = true; if (await setBlocked(app, p, true)) m.close(); else b.disabled = false; } }, icon('ban'), 'Block them, too')] : []),
      el('button', { class: 'btn primary block', id: 'report-done', onClick: () => m.close() }, 'Done'));
  };
  body.append(
    el('p', {}, 'What is wrong with ', el('b', { class: 'person-name', text: p.name }), '?'),
    el('div', { class: 'report-list' }, (p.clan ? CLAN_REPORTS : Object.keys(REPORTS)).map((id) => el('button', { class: 'report-why', 'data-why': id, onClick: () => send(id) }, el('b', { text: REPORTS[id][0] }), el('small', { text: REPORTS[id][1] })))),
    el('p', { class: 'muted', text: p.clan ? 'They do not learn who reported them.' : 'What they typed lately is sent along. They do not learn who reported them.' }));
  return m;
}

/** Everybody you have met in this match, also who has left it: report or block them without leaving the game. */
export function openPlayers(app) {
  const list = el('div', { class: 'friend-list' }), body = el('div', { class: 'stack person' }, list), m = modal('Players', body);
  const draw = () => {
    const all = app.game?.met() ?? [];
    list.replaceChildren(...(all.length ? all.map((p) => {
      const on = app.isBlocked(p);
      return el('div', { class: 'friend-row' },
        el('span', { class: 'col grow' }, el('b', { text: p.name }), el('small', { class: 'muted', text: [on ? 'blocked' : '', p.gone ? 'has left' : p.lv ? `Level ${p.lv}` : ''].filter(Boolean).join(' · ') })),
        el('button', { class: 'btn small', 'data-report': p.name, onClick: () => { m.close(); openReport(app, p); } }, icon('flag'), 'Report'),
        el('button', { class: `btn small${on ? '' : ' danger'}`, 'data-block': p.name, onClick: async (e) => { e.currentTarget.disabled = true; await setBlocked(app, p, !on); draw(); } }, icon('ban'), on ? 'Unblock' : 'Block'));
    }) : [el('p', { class: 'muted', id: 'players-none', text: 'You are the only person in this match. Everybody else is a computer player.' })]));
  };
  draw();
  return m;
}

/** Whom you have blocked, and the way back. */
export function openBlocked(app) {
  const list = el('div', { class: 'friend-list', id: 'blocked-list' }), m = modal('Blocked players', el('div', { class: 'stack person' }, list));
  const guest = !app.account.signedIn;
  const draw = () => list.replaceChildren(...(blockStore.list.length ? blockStore.list.map((b) => {
    const name = b.n || 'A guest';
    return el('div', { class: 'friend-row' }, el('b', { class: 'grow', text: name }), el('button', { class: 'btn small', 'data-unblock': name, onClick: async (e) => {
      e.currentTarget.disabled = true;
      if (guest && !app.socket.online) { blockStore.set(b.k, name, false); toast(`${name} is not blocked any more`, 'good'); } else await setBlocked(app, { who: b.k, name }, false); // (a guest's list is on this device: the server hears of it with the next connection)
      draw();
    }, text: 'Unblock' }));
  }) : [el('p', { class: 'muted', id: 'blocked-none', text: 'You have blocked nobody. Tap a name in the lobby or in the results to do it. In a match: Menu, then Players.' })]));
  draw();
  if (!guest) { // (accounts may have a new name by now)
    app.accountRequest('block:list').then((r) => {
      if (!r.ok) { if (!blockStore.list.length) list.replaceChildren(el('p', { text: errorText(r.error) })); return; }
      const had = new Map(blockStore.list.map((b) => [b.k, b.n]));
      blockStore.sync(r.list.map((b) => b.who));
      for (const b of blockStore.list) b.n = r.list.find((x) => x.who === b.k)?.name ?? had.get(b.k) ?? '';
      if (list.isConnected) draw();
    });
  }
  return m;
}
