import { chatOffText, el, modal, toast, errorText } from './dom.js';
import { icon } from './icons.js';
import { openAccount } from './AccountUI.js';
import { openPerson, personBtn } from './People.js';

/** The open clan dialog's chat log, so new messages can be added while it is open, and the way to load what it shows once more. */
let liveChat = null, again = null;
/** Somebody has been blocked, or not any more: the open dialog shows it, on the page it is on. */
export const refreshClan = () => again?.();
export function clanMessage(msg) {
  if (liveChat?.isConnected) { liveChat.append(liveChat.line(msg)); liveChat.scrollTop = liveChat.scrollHeight; return true; }
  return false;
}
const chatLine = (app, x) => el('div', { class: 'clan-msg' },
  x.name === app.account.username ? el('b', { text: `${x.name}:` }) : el('button', { class: 'who-btn', title: 'Report or block', 'aria-label': `${x.name}: report or block`, onClick: () => openPerson(app, { name: x.name }) }, el('b', { text: `${x.name}:` })), ' ', el('span', { text: x.text }),
  el('small', { class: 'muted', text: new Date(x.t).toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' }) }));

/** Clan dialog: create or join one by its tag, see who's in it, chat, the weekly race, leave. Clans need an account. */
export function openClan(app) {
  const body = el('div', { class: 'stack clan' });
  const m = modal('Clan', body, { onClose: () => { liveChat = null; again = null; } });
  if (!app.account?.signedIn) {
    body.append(
      el('p', { text: 'Team up under a clan tag: it shows next to your name in every match, and clans get their own leaderboard.' }),
      el('p', { class: 'muted', text: 'Clans are saved on your account, so log in first.' }),
      el('button', { class: 'btn primary block', id: 'clan-signin', onClick: () => { m.close(); openAccount(app); } }, icon('user'), 'Log in'));
    return m;
  }
  const act = async (ev, payload, ok) => {
    const r = await app.accountRequest(ev, payload);
    if (!r.ok) { toast(errorText(r.error), 'bad'); return; }
    if (ok) toast(ok, 'good');
    load();
  };
  let tab = 'members';
  const load = async (quiet = false) => {
    if (!quiet) body.replaceChildren(el('p', { class: 'muted', text: 'Loading…' }));
    const r = await app.accountRequest('clan:get');
    if (quiet && !r.ok) return;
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
    const champ = r.champion === c.tag;
    const pane = el('div', { class: 'clan-pane' });
    const tabs = el('div', { class: 'segmented clan-tabs', role: 'tablist' });
    const members = () => [
      el('p', { class: 'muted', text: `Friends join with the tag ${c.tag}. Play together for +15% XP each.` }),
      el('div', { class: 'friend-list' }, c.members.map((x) => el('div', { class: 'friend-row' },
        el('span', { class: `dot ${x.online ? 'connected' : 'offline'}` }),
        x.me ? el('b', { text: `${x.username} (you)` }) : personBtn(app, { name: x.username, blocked: !!x.blocked }),
        x.role === 'owner' ? el('small', { class: 'clan-owner' }, icon('crown'), x.blocked ? 'Leader · blocked' : 'Leader') : el('small', { class: 'muted', text: x.blocked ? 'blocked' : x.online ? 'online' : 'offline' })))),
      leave];
    const chat = () => {
      const log = el('div', { class: 'clan-chat', id: 'clan-chat' }, (r.chat ?? []).map((x) => chatLine(app, x)));
      log.line = (x) => chatLine(app, x);
      const input = el('input', { class: 'field', id: 'clan-chat-input', maxlength: 100, placeholder: 'Message your clan', enterkeyhint: 'send' });
      const send = async () => {
        const text = input.value.trim();
        if (!text) return;
        input.value = '';
        const s = await app.accountRequest('clan:chat', { text });
        if (!s.ok) { toast(s.error === 'chat_off' ? chatOffText(s.until) : errorText(s.error), 'bad', 5000); input.value ||= text; }
      };
      input.addEventListener('keydown', (e) => e.key === 'Enter' && send());
      liveChat = log;
      requestAnimationFrame(() => { log.scrollTop = log.scrollHeight; });
      return [
        r.chat?.length ? log : (log.append(el('p', { class: 'muted', text: 'No messages yet. Say hi! Clanmates who are online see it right away.' })), log),
        el('div', { class: 'row' }, input, el('button', { class: 'btn info', id: 'clan-chat-send', onClick: send, text: 'Send' }))];
    };
    const week = () => {
      const box = el('div', { class: 'stack' }, el('p', { class: 'muted', text: 'Loading…' }));
      app.accountRequest('clan:week').then((w) => {
        if (!box.isConnected) return;
        if (!w.ok) { box.replaceChildren(el('p', { text: errorText(w.error) })); return; }
        box.replaceChildren(
          el('p', { class: 'muted', text: 'XP earned by each clan\'s members this week (Monday to Sunday). The top clan wins a crown by their tag and +10% XP all next week.' }),
          w.champion ? el('div', { class: 'champ-row' }, icon('crown'), el('span', { text: `Last week's champions: [${w.champion.tag}] ${w.champion.name}` })) : null,
          w.rows.length ? el('ol', { class: 'week-list' }, w.rows.map((x, i) => el('li', { class: x.tag === c.tag ? 'me' : '' },
            x.tag === c.tag ? el('b', { text: `${i + 1}. [${x.tag}] ${x.name}` }) : personBtn(app, { clan: x.tag, name: x.name }, el('b', { text: `${i + 1}. [${x.tag}] ${x.name}` })), el('span', { text: `${x.xp.toLocaleString()} XP` }))))
            : el('p', { text: 'No clan has played this week yet — be the first!' }));
      });
      return [box];
    };
    const VIEWS = { members: ['Members', members], chat: ['Chat', chat], week: ['This week', week] };
    const show = (t) => {
      tab = t;
      liveChat = null;
      for (const b of tabs.children) b.classList.toggle('on', b.dataset.tab === t);
      pane.replaceChildren(...VIEWS[t][1]().filter(Boolean));
    };
    tabs.append(...Object.entries(VIEWS).map(([k, [label]]) => el('button', { class: 'seg', 'data-tab': k, id: `clan-tab-${k}`, role: 'tab', onClick: () => show(k), text: label })));
    body.replaceChildren(
      el('div', { class: 'clan-head' }, el('span', { class: 'clan-tag', text: c.tag }), el('div', {}, el('h3', {}, champ ? icon('crown') : null, c.name),
        el('small', { class: 'muted', text: `${c.members.length}/20 members${champ ? ' · champions: +10% XP this week' : ''}` })),
        c.owner ? null : el('button', { class: 'btn small icon ghost clan-flag', id: 'clan-report', title: 'Report the name of this clan', 'aria-label': 'Report the name of this clan', onClick: () => openPerson(app, { clan: c.tag, name: c.name }) }, icon('flag'))),
      tabs, pane);
    show(tab);
  };
  again = () => load(true);
  load();
  return m;
}
