import { el, toast } from './dom.js';
import { MODE_RULES } from '@zd/shared';

/** Lobby screen: renders the authoritative room state sent by the server. */
export class Lobby {
  constructor(root, { onReady, onStart, onLeave, onMode }) {
    this.root = root;
    this.api = { onReady, onStart, onLeave, onMode };
  }

  render(st, myId) {
    const me = st.members.find((m) => m.id === myId);
    const isLeader = st.leaderId === myId;
    const allReady = st.members.every((m) => m.ready && m.connected);
    const enoughPlayers = st.members.filter((m) => m.connected).length >= st.minPlayers;

    const copy = (text, msg) => navigator.clipboard?.writeText(text).then(() => toast(msg, 'good'), () => toast(`Copy failed — ${text}`, 'warn'));
    const link = `${location.origin}${location.pathname}?join=${st.code}`;

    const modeSel = el('div', { class: 'segmented' }, ...Object.entries(MODE_RULES).map(([m, r]) => el('button', {
      class: `seg ${st.mode === m ? 'on' : ''}`, disabled: !isLeader, onClick: () => this.api.onMode(m), text: m === 'coop' ? 'Co-op' : 'Versus', title: r.label,
    })));

    const members = st.members.map((m) => el('li', { class: `member ${m.connected ? '' : 'offline'}` },
      el('span', { class: 'avatar', text: m.name.slice(0, 1).toUpperCase() }),
      el('span', { class: 'mname' }, m.name, m.id === st.leaderId ? el('em', { class: 'crown', text: ' 👑 Leader' }) : null, m.id === myId ? el('em', { class: 'you', text: ' (you)' }) : null),
      el('span', { class: `pill ${m.connected ? (m.ready ? 'good' : '') : 'bad'}`, text: !m.connected ? 'Disconnected' : m.ready ? 'Ready' : 'Not ready' })));
    for (let i = st.members.length; i < st.capacity; i++) members.push(el('li', { class: 'member empty' }, el('span', { class: 'avatar', text: '+' }), el('span', { class: 'mname muted', text: 'Waiting for player…' })));

    let startHint = '';
    if (isLeader) startHint = !enoughPlayers ? `Need at least ${st.minPlayers} players` : !allReady ? 'Waiting for everyone to be ready' : '';

    this.root.replaceChildren(
      el('div', { class: 'menu-bg' }),
      el('div', { class: 'menu-card lobby' },
        el('div', { class: 'lobby-head' },
          el('div', {}, el('small', { class: 'label', text: st.isPrivate ? 'PRIVATE ROOM' : 'PUBLIC ROOM' }),
            el('div', { class: 'room-code', id: 'room-code', title: 'Click to copy', onClick: () => copy(st.code, 'Room code copied') , text: st.code })),
          el('div', { class: 'cap pill', text: `${st.members.length}/${st.capacity} players` })),
        el('div', { class: 'row' }, el('span', { class: 'label', text: 'Mode' }), modeSel),
        el('ul', { class: 'members', id: 'members' }, members),
        el('div', { class: 'row' },
          el('button', { class: 'btn', id: 'btn-invite', onClick: () => copy(link, 'Invite link copied'), text: '🔗 Invite Friends' }),
          el('button', { class: 'btn danger', id: 'btn-leave', onClick: () => this.api.onLeave(), text: 'Leave Room' })),
        isLeader
          ? el('button', { class: 'btn primary big', id: 'btn-start', disabled: !(enoughPlayers && allReady), onClick: () => this.api.onStart() }, el('b', { text: 'START MATCH' }), startHint ? el('small', { text: startHint }) : null)
          : el('button', { class: `btn big ${me?.ready ? '' : 'primary'}`, id: 'btn-ready', onClick: () => this.api.onReady(!me?.ready) }, el('b', { text: me?.ready ? 'Not Ready' : 'Ready!' }))));
  }
}
