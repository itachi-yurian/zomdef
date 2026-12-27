import { el } from './dom.js';
import { sound } from '../core/audio/bus.js';
import { rankBadge } from './AccountUI.js';
import { MODE_RULES, STAGE_MODES, BOT_SKILLS, CLASS_LEVEL, HELI_MODES, hasClasses } from '@zd/shared';
import { lateStart, stagePicker } from './StagePicker.js';
import { mapButton } from './MapPicker.js';
import { classChip } from './ClassPicker.js';
import { pointsText } from './Skills.js';
import { icon } from './icons.js';
import { Portrait, faceOf } from './portrait.js';
import { loadLook } from './Customize.js';
import { nameTag } from './pictures.js';
import { BLOCKED_NAME } from './People.js';

/** Lobby screen: renders the authoritative room state sent by the server (re-rendered on every change). */
export class Lobby {
  constructor(root, api) {
    this.root = root;
    this.api = api; // {onReady, onStart, onLeave, onMode, onStage, onMap, onBots, onInvite, onCopy, onCustomize, onClass, onSkills, points, isFriend, canFriend, onAddFriend, isBlocked, person}
    this.bg = el('div', { class: 'menu-bg lobby-bg' });
    this.main = el('div', { class: 'menu-wrap' });
    root.replaceChildren(this.bg, this.main);
  }

  /** A member's picture (kept between renders, so it never flickers). */
  _face(m, i, mine) {
    this.faces ??= new Map();
    const who = faceOf(mine ? loadLook() : m.look, i);
    let f = this.faces.get(m.id);
    if (!f) { f = new Portrait(who); this.faces.set(m.id, f); } else f.set(who);
    return f.node;
  }

  /** People coming, going and getting ready can be heard. */
  _listen(st, myId) {
    const was = this._was?.code === st.code ? this._was.members : null, now = new Map(st.members.filter((m) => m.connected).map((m) => [m.id, m.ready]));
    this._was = { code: st.code, members: now };
    if (!was) { sound.play('join'); return; }
    if ([...now.keys()].some((id) => !was.has(id))) sound.play('join');
    else if ([...was.keys()].some((id) => !now.has(id))) sound.play('leave');
    else if ([...now].some(([id, ready]) => ready && !was.get(id) && (id !== myId || now.size > 1))) sound.play('ready');
  }

  /** Bots fill the empty spots, if the leader wants them: how many, and how good. Never in ranked. */
  _bots(st, isLeader) {
    const n = st.bots.length, most = st.capacity - st.members.length, skill = BOT_SKILLS[st.botSkill] ? st.botSkill : 'normal';
    const set = (k, s = skill) => this.api.onBots?.(Math.max(0, Math.min(most, k)), s);
    return el('div', { class: `bots-box${n ? ' on' : ''}`, id: 'lobby-bots' },
      icon('bot', 'lg'),
      el('span', { class: 'col' }, el('b', { text: 'Bots' }), el('small', { class: 'muted', text: n ? 'Leave when people join' : isLeader ? 'Fill the empty spots' : 'None' })),
      isLeader
        ? el('div', { class: 'stepper', role: 'group', 'aria-label': 'Number of bots' },
          el('button', { class: 'btn small icon', id: 'btn-bots-less', 'aria-label': 'Fewer bots', disabled: n <= 0, onClick: () => set(n - 1) }, icon('minus')),
          el('b', { id: 'bots-n', 'aria-live': 'polite', text: String(n) }),
          el('button', { class: 'btn small icon', id: 'btn-bots-more', 'aria-label': 'More bots', disabled: n >= most, onClick: () => set(n + 1) }, icon('plus')))
        : el('span', { class: 'pill', text: n ? `${n} · ${BOT_SKILLS[skill].name}` : '0' }),
      isLeader && n ? el('div', { class: 'segmented skill', role: 'group', 'aria-label': 'How good the bots are' }, ...Object.entries(BOT_SKILLS).map(([id, k]) => el('button', {
        class: `seg${id === skill ? ' on' : ''}`, 'data-skill': id, 'aria-pressed': String(id === skill), onClick: () => id !== skill && set(n, id), text: k.name,
      }))) : null);
  }

  render(st, myId) {
    this._listen(st, myId);
    const bots = st.bots ?? [];
    const me = st.members.find((m) => m.id === myId);
    const isLeader = st.leaderId === myId;
    const allReady = st.members.every((m) => m.ready || !m.connected); // (who is away doesn't hold up the others)
    const connected = st.members.filter((m) => m.connected).length;
    const enoughPlayers = connected + bots.length >= st.minPlayers;
    const readyCount = st.members.filter((m) => m.ready && m.connected).length;

    const copy = () => this.api.onCopy?.(st.code, 'Room code copied'), invite = () => this.api.onInvite?.();

    const modeSel = el('div', { class: 'segmented', role: 'group', 'aria-label': 'Game mode' }, ...Object.entries(MODE_RULES).map(([m, r]) => el('button', {
      class: `seg ${st.mode === m ? 'on' : ''}`, disabled: !isLeader, 'aria-pressed': String(st.mode === m), onClick: () => this.api.onMode(m), text: r.short, title: `${r.label} — ${r.desc}`,
    })));

    // tap your own face to dress up (the others see it at once); the face of somebody you could be friends with has a + on it
    const face = (m, i) => {
      const pic = this._face(m, i, m.id === myId);
      if (m.id === myId) return el('button', { class: 'face-btn', id: 'btn-my-look', title: 'Customize', 'aria-label': 'Customize your survivor', onClick: () => this.api.onCustomize?.() }, pic, el('span', { class: 'dress' }, icon('shirt')));
      if (!m.acc || !this.api.canFriend?.() || this.api.isFriend?.(m.name) || this.api.isBlocked?.(m)) return pic;
      return el('button', { class: 'add-friend', 'data-add': m.name, title: `Be friends with ${m.name}`, 'aria-label': `Be friends with ${m.name}`, onClick: (e) => { e.currentTarget.disabled = true; this.api.onAddFriend?.(m.name); } }, pic, icon('plus'));
    };
    // a tap on somebody else's name leads to reporting and blocking them
    const who = (m, ...more) => {
      const name = m.id === myId ? nameTag(m.name, loadLook().name) : this.api.isBlocked?.(m) ? el('span', { class: 'muted', text: BLOCKED_NAME }) : nameTag(m.name, m.look?.name);
      const all = [el('span', {}, name), ...more.filter(Boolean)];
      return m.id === myId || !this.api.person ? el('span', { class: 'mname' }, all) : this.api.person({ id: m.id, name: m.name }, all, 'mname');
    };
    const members = st.members.map((m, i) => el('li', { class: `member ${m.connected ? '' : 'offline'}` },
      face(m, i),
      who(m,
        m.lv ? el('em', { text: `Lv ${m.lv}` }) : null,
        m.id === st.leaderId ? el('em', { class: 'crown', title: 'Room leader' }, icon('crown'), 'Leader') : null,
        m.rp !== undefined && m.rp !== null ? rankBadge(m.rp, 'small') : null,
        m.id === myId ? el('em', { class: 'you', text: '(you)' }) : null),
      m.id === myId && m.cls !== undefined && m.lv >= CLASS_LEVEL ? classChip(m.cls, () => this.api.onClass?.()) : classChip(m.cls),
      el('span', { class: `pill ${m.connected ? (m.ready ? 'good' : '') : 'bad'}`, text: !m.connected ? 'Offline' : m.ready ? 'Ready' : 'Not ready' })));
    bots.forEach((b, i) => members.push(el('li', { class: 'member bot' }, this._face(b, st.members.length + i, false), el('span', { class: 'mname' }, el('span', { text: b.name })), icon('bot'))));
    for (let i = st.members.length + bots.length, first = i; i < st.capacity; i++) {
      members.push(el('li', { class: 'member empty' }, el('button', { class: 'seat', onClick: invite }, el('span', { class: 'avatar', text: '+' }), el('span', { class: 'mname', text: i === first ? 'Invite a friend' : 'Open seat' }))));
    }

    const points = hasClasses(st.mode) ? this.api.points?.() ?? 0 : 0; // skill points to spend, where they count
    const starting = st.status === 'starting'; // (others are playing: the server makes our map in between, that takes a moment)
    let startHint = '';
    if (isLeader) startHint = !enoughPlayers ? (st.bots ? 'Invite someone or add bots' : `Need at least ${st.minPlayers} players`) : !allReady ? 'Waiting for everyone to be ready' : 'Everyone is ready!';

    this.main.replaceChildren(
      el('section', { class: 'menu-card panel lobby-card lobby', 'aria-label': 'Lobby' },
        el('h2', { class: 'sign', text: st.isPrivate ? 'Private room' : 'Public room' }),
        el('div', { class: 'lobby-side' }, // (two columns on a phone held sideways, one everywhere else)
        el('div', { class: 'lobby-head' },
          el('div', { class: 'stack', style: 'gap:6px' },
            el('div', { class: 'row', style: 'gap:6px' },
              el('span', { class: 'pill info' }, icon(MODE_RULES[st.mode]?.icon ?? 'shield'), MODE_RULES[st.mode].label),
              st.ranked ? el('span', { class: 'pill ranked', id: 'lobby-ranked' }, icon('trophy'), 'Ranked') : null,
              el('span', { class: 'pill cap', text: `${st.members.length}/${st.capacity} players${bots.length ? ` + ${bots.length} bot${bots.length > 1 ? 's' : ''}` : ''}` }))),
          el('div', { class: 'code-box sunk' },
            el('div', {}, el('span', { class: 'label', text: 'Room code' }),
              el('div', { class: 'room-code', id: 'room-code', role: 'button', tabindex: '0', title: 'Copy room code', onClick: copy, text: st.code })),
            el('button', { class: 'btn small icon', 'aria-label': 'Copy room code', onClick: copy }, icon('copy')))),
        el('div', { class: 'stack mode-pick', style: 'gap:6px' }, el('span', { class: 'label', text: isLeader ? 'Mode (you lead)' : 'Mode (leader picks)' }), modeSel),
        st.theme ? mapButton({ id: 'lobby-map', theme: st.theme, level: st.mapLv, worlds: st.forestOnly ? 0 : st.worlds, mode: st.mode, onPick: isLeader ? (m) => this.api.onMap?.(m) : null,
          hint: st.forestOnly && st.theme !== 'forest' ? 'Somebody has an old version: this match is in the Green Forest'
            : st.small ? `Somebody has an old version: small map${HELI_MODES.has(st.mode) ? ', no helicopter' : ''}`
            : isLeader && st.ranked ? 'Ranked: maps everyone has opened' : '' }) : null,
        STAGE_MODES.has(st.mode) ? el('div', { class: 'stage-box', id: 'lobby-stage' },
          el('div', { class: 'stage-head' }, el('span', { class: 'label', text: `Start at wave ${st.stage}` }),
            el('small', { class: 'muted', text: lateStart(st.stage) || (isLeader ? (st.stageMax > 1 ? (st.ranked ? 'Ranked: waves everyone has cleared' : 'Waves you have cleared') : 'Clear waves to unlock later starts') : 'The leader picks') })),
          isLeader && st.stageMax > 1 ? stagePicker({ stage: st.stage, max: st.stageMax, onPick: (n) => n !== st.stage && this.api.onStage?.(n) }) : null) : null,
        st.bots ? this._bots(st, isLeader) : null),
        el('div', { class: 'lobby-side' },
        el('div', { class: 'row crew-head', style: 'justify-content:space-between' },
          el('span', { class: 'label', text: 'Players' }),
          points ? el('button', { class: 'cls-chip can tree-chip', id: 'btn-my-tree', title: 'Skill tree', onClick: () => this.api.onSkills?.() }, icon('tree'), el('span', { text: pointsText(points) })) : null,
          el('span', { class: 'label', text: `${readyCount}/${connected} ready` })),
        el('ul', { class: 'members', id: 'members' }, members),
        el('div', { class: 'row lobby-acts' },
          el('button', { class: 'btn accent', id: 'btn-invite', onClick: invite }, icon('users'), 'Invite friends'),
          el('button', { class: 'btn danger', id: 'btn-leave', onClick: () => this.api.onLeave() }, icon('logout'), 'Leave'))),
        el('div', { class: 'lobby-go' }, starting
          ? el('button', { class: 'btn primary big block col', id: 'btn-starting', disabled: true }, el('span', { text: 'STARTING…' }), el('small', { text: 'Making the map' }))
          : isLeader
          ? el('button', { class: 'btn primary big block col', id: 'btn-start', disabled: !(enoughPlayers && allReady), onClick: () => this.api.onStart() }, el('span', { text: 'START MATCH' }), el('small', { text: startHint }))
          : el('button', { class: `btn big block col ${me?.ready ? '' : 'primary'}`, id: 'btn-ready', 'aria-pressed': String(!!me?.ready), onClick: () => this.api.onReady(!me?.ready) },
            el('span', { text: me?.ready ? 'Not Ready' : 'Ready!' }), el('small', { text: me?.ready ? 'Waiting for the leader to start' : 'Tap when you are set' })))));
    if (starting) for (const b of this.main.querySelectorAll('button:not(#btn-leave)')) b.disabled = true;
  }
}
