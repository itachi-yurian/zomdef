import { el, modal, toast, errorText } from './dom.js';
import { icon } from './icons.js';
import { openAccount } from './AccountUI.js';

/** Clan dialog: create or join one by its tag, see who's in it, leave. Clans need an account. */
export function openClan(app) {
  const body = el('div', { class: 'stack clan' });
  const m = modal('Clan', body);
  if (!app.account?.signedIn) {
    body.append(
      el('p', { text: 'Team up under a clan tag: it shows next to your name in every match, and clans get their own leaderboard.' }),
      el('p', { class: 'muted', text: 'Clans are saved on your account, so sign in first.' }),
      el('button', { class: 'btn primary block', id: 'clan-signin', onClick: () => { m.close(); openAccount(app); } }, icon('user'), 'Sign in'));
    return m;
  }
  const act = async (ev, payload, ok) => {
    const r = await app.accountRequest(ev, payload);
    if (!r.ok) { toast(errorText(r.error), 'bad'); return; }
    if (ok) toast(ok, 'good');
    load();
  };
  const load = async () => {
    body.replaceChildren(el('p', { class: 'muted', text: 'Loading…' }));
    const r = await app.accountRequest('clan:get');
    if (!r.ok) { body.replaceChildren(el('p', { text: errorText(r.error) })); return; }
    if (!r.clan) {
      const name = el('input', { class: 'field', id: 'clan-name', placeholder: 'Clan name', maxlength: 20 });
      const tag = el('input', { class: 'field tag-field', id: 'clan-tag', placeholder: 'TAG', maxlength: 4 });
      const joinTag = el('input', { class: 'field tag-field', id: 'clan-join-tag', placeholder: 'TAG', maxlength: 4 });
      for (const f of [tag, joinTag]) f.addEventListener('input', () => { f.value = f.value.toUpperCase().replace(/[^A-Z0-9]/g, ''); });
      body.replaceChildren(
        el('p', { class: 'muted', text: "You're not in a clan yet. Make one, or join a friend's with their tag." }),
        el('h3', { text: 'Create a clan' }),
        el('div', { class: 'row' }, name, tag),
        el('button', { class: 'btn primary block', id: 'clan-create', onClick: () => act('clan:create', { name: name.value.trim(), tag: tag.value }, 'Clan created!') }, icon('plus'), 'Create'),
        el('div', { class: 'divider', text: 'OR' }),
        el('h3', { text: 'Join a clan' }),
        el('div', { class: 'row' }, joinTag, el('button', { class: 'btn info', id: 'clan-join', onClick: () => act('clan:join', { tag: joinTag.value }, 'Joined!'), text: 'Join' })));
      return;
    }
    const c = r.clan;
    let sure = false;
    const leave = el('button', { class: 'btn danger block', id: 'clan-leave', text: 'Leave clan',
      onClick: () => { if (!sure) { sure = true; leave.textContent = c.members.length === 1 ? 'Tap again: the clan closes' : 'Tap again to leave'; return; } act('clan:leave', undefined, 'You left the clan'); } });
    body.replaceChildren(
      el('div', { class: 'clan-head' }, el('span', { class: 'clan-tag', text: c.tag }), el('div', {}, el('h3', { text: c.name }), el('small', { class: 'muted', text: `${c.members.length}/20 members` }))),
      el('p', { class: 'muted', text: `Friends join with the tag ${c.tag}. It shows as [${c.tag}] before your name in matches.` }),
      el('div', { class: 'friend-list' }, c.members.map((x) => el('div', { class: 'friend-row' },
        el('span', { class: `dot ${x.online ? 'connected' : 'offline'}` }),
        el('b', { text: x.username + (x.me ? ' (you)' : '') }),
        x.role === 'owner' ? el('small', { class: 'clan-owner' }, icon('crown'), 'Leader') : el('small', { class: 'muted', text: x.online ? 'online' : 'offline' })))),
      leave);
  };
  load();
  return m;
}
