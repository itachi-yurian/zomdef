import { el, modal, errorText } from './dom.js';
import { MODE_RULES, STAGE_MODES, eventAt, nextEvent } from '@zd/shared';
import { stagePicker } from './StagePicker.js';
import { openSettings } from './Settings.js';
import { icon } from './icons.js';
import { MenuScene } from './MenuScene.js';
import { rankBadge } from './AccountUI.js';

export const LOGO = `
<svg viewBox="0 0 120 120" class="logo-mark" aria-hidden="true">
  <circle cx="60" cy="62" r="46" fill="#8fd06b" stroke="#1a2230" stroke-width="6"/>
  <path d="M22 40c8-18 28-26 46-22 14 3 26 13 30 28-14-10-30-12-46-8-12 3-22 2-30 2z" fill="#5aab3c" stroke="#1a2230" stroke-width="5" stroke-linejoin="round"/>
  <circle cx="42" cy="58" r="12" fill="#fff" stroke="#1a2230" stroke-width="5"/><circle cx="78" cy="58" r="10" fill="#fff" stroke="#1a2230" stroke-width="5"/>
  <circle cx="45" cy="60" r="5" fill="#d22" /><circle cx="76" cy="60" r="4" fill="#d22"/>
  <path d="M38 84q22 14 44 0" fill="none" stroke="#1a2230" stroke-width="6" stroke-linecap="round"/>
  <path d="M48 88v8m10-6v9m10-9v8" stroke="#fff" stroke-width="5" stroke-linecap="round"/>
</svg>`;

const MODE_IDS = { coop: 'btn-coop', competitive: 'btn-versus', homes: 'btn-homes', brawl: 'btn-brawl', bomb: 'btn-bomb' };
const MODES = Object.fromEntries(['coop', 'homes', 'competitive', 'brawl', 'bomb'].map((m) => [m, { id: MODE_IDS[m], icon: MODE_RULES[m].icon, title: MODE_RULES[m].short, sub: MODE_RULES[m].desc }]));

/**
 * Main menu. Pick a mode, press PLAY (quick match), or set up a private game with friends.
 * Every control here is wired to a real server request — nothing is decorative.
 */
export class MainMenu {
  constructor(root, { onQuick, onCreate, onJoin, onBrowse, onAccount, onFriends, onLeaderboard, onStats, onSettings, onCustomize, onChallenges, onClan, settings, name }) {
    this.root = root;
    this.api = { onQuick, onCreate, onJoin, onBrowse, onAccount, onFriends, onLeaderboard, onStats, onSettings, onCustomize, onChallenges, onClan };
    this.settings = settings;
    this.mode = MODES[localStorage.getItem('zd.mode')] ? localStorage.getItem('zd.mode') : 'coop';
    this.ranked = localStorage.getItem('zd.queue') === 'ranked';
    this.queueBtns = [['classic', 'Classic', 'Just for fun'], ['ranked', 'Ranked', 'Climb the ranks']].map(([q, t, sub]) => el('button', {
      class: `seg queue-${q}`, id: `btn-${q}`, 'data-queue': q, onClick: () => this.setQueue(q === 'ranked'),
    }, el('b', { text: t }), el('small', { text: sub })));
    this.rankEl = el('div', { class: 'menu-rank', id: 'menu-rank', hidden: true });

    this.nameInput = el('input', { id: 'player-name', class: 'field', maxlength: 16, placeholder: 'Enter your name', autocomplete: 'nickname', enterkeyhint: 'go', value: name || '' });
    this.nameInput.addEventListener('keydown', (e) => e.key === 'Enter' && this._play());
    this.codeInput = el('input', { id: 'join-code', class: 'field code-field', maxlength: 6, placeholder: 'CODE', autocapitalize: 'characters', autocomplete: 'off', spellcheck: 'false', enterkeyhint: 'join', 'aria-label': 'Room code' });
    this.codeInput.addEventListener('input', () => { this.codeInput.value = this.codeInput.value.toUpperCase().replace(/[^A-Z0-9]/g, ''); });
    this.codeInput.addEventListener('keydown', (e) => e.key === 'Enter' && this._join());

    this.modeBtns = Object.entries(MODES).map(([m, d]) => el('button', {
      class: `mode-card${m === this.mode ? ' on' : ''}`, id: d.id, 'data-mode': m, 'aria-pressed': String(m === this.mode),
      onClick: () => this.setMode(m),
    }, icon(d.icon), el('b', { text: d.title }), el('small', { text: d.sub })));
    // start wave: any wave you have already cleared (remembered on this device for the menu; the server decides)
    this.bestStage = Math.max(0, Number(localStorage.getItem('zd.best')) || 0);
    this.stage = Math.max(1, Number(localStorage.getItem('zd.stage')) || 1);
    this.stageBox = el('div', { class: 'stage-box', id: 'stage-box' });
    this.chSub = el('small', { class: 'ch-sub', text: 'Daily and weekly goals for bonus XP' });
    this.chBtn = el('button', { class: 'btn block ch-btn', id: 'btn-challenges', onClick: () => this.api.onChallenges?.() },
      icon('star'), el('span', { class: 'col' }, el('b', { text: 'Challenges' }), this.chSub));
    this.eventEl = el('div', { class: 'event-banner', id: 'event-banner', role: 'note' });
    this.playSub = el('small');
    this.playBtn = el('button', { class: 'btn primary big block play-btn', id: 'btn-play', onClick: () => this._play() }, icon('play'), 'PLAY');
    this.createSub = el('small');

    const nav = (id, ic, label, fn) => el('button', { class: 'navbtn', id, onClick: () => fn?.() }, icon(ic), el('span', { text: label }));
    this.accountBtn = nav('btn-account', 'user', 'Account', () => this.api.onAccount?.());
    this.status = el('div', { class: 'conn', id: 'menu-status', role: 'status' });

    this.bg = el('div', { class: 'menu-bg' });
    this.root.replaceChildren(
      this.bg,
      el('div', { class: 'menu-wrap' },
        el('div', { class: 'menu-grid' },
          el('section', { class: 'menu-card panel', 'aria-label': 'Play' },
            el('div', { class: 'brand' }, el('div', { html: LOGO }),
              el('div', {}, el('h1', {}, el('span', { text: 'ZOMBIE' }), el('span', { class: 'accent', text: 'DEFENSE' })),
                el('p', { class: 'slogan', text: 'BUILD. SURVIVE. DEFEND. CONQUER.' }))),
            el('label', { class: 'label', for: 'player-name', text: 'Player name' }), this.nameInput,
            el('div', { class: 'queue-row' }, el('div', { class: 'segmented queue', role: 'group', 'aria-label': 'Classic or ranked' }, this.queueBtns), this.rankEl),
            el('span', { class: 'label', text: 'Game mode' }),
            el('div', { class: 'mode-cards', role: 'group', 'aria-label': 'Game mode' }, this.modeBtns),
            this.stageBox,
            this.eventEl,
            this.playBtn,
            this.chBtn,
            this.status),
          el('section', { class: 'menu-card panel', 'aria-label': 'Play with friends' },
            el('div', { class: 'side-head' }, el('h2', { class: 'section-title' }, icon('users'), 'Play with friends')),
            el('button', { class: 'btn accent block col', id: 'btn-create', onClick: () => this.api.onCreate(this.mode, true, this._name(), this.startStage()) },
              el('span', { class: 'row', style: 'gap:8px' }, icon('lock'), 'Create Private Room'), this.createSub),
            el('div', { class: 'divider', text: 'OR JOIN WITH A CODE' }),
            el('div', { class: 'join-row' }, this.codeInput, el('button', { class: 'btn info', id: 'btn-join', onClick: () => this._join(), text: 'Join' })),
            el('div', { class: 'divider', text: 'OR' }),
            el('button', { class: 'btn block', id: 'btn-browse', onClick: () => this.api.onBrowse(this._name()) }, icon('globe'), 'Browse Public Rooms'),
            el('p', { class: 'muted', style: 'font-size:13px', text: 'Share your room code or invite link — friends can join from any phone or computer.' }))),
        el('nav', { class: 'menu-nav panel glass', 'aria-label': 'More' },
          this.customizeBtn = nav('btn-customize', 'shirt', 'Customize', () => this.api.onCustomize?.()),
          nav('btn-friends', 'users', 'Friends', () => this.api.onFriends?.()),
          nav('btn-clan', 'shield', 'Clan', () => this.api.onClan?.()),
          nav('btn-leaderboard', 'trophy', 'Ranks', () => this.api.onLeaderboard?.()),
          nav('btn-stats', 'chart', 'Profile', () => this.api.onStats?.()),
          nav('btn-settings', 'gear', 'Settings', () => (this.api.onSettings ? this.api.onSettings() : openSettings(this.settings))),
          this.accountBtn)));
    this.setMode(this.mode);
    this.setQueue(this.ranked);
    this.renderEvent();
    setInterval(() => this.renderEvent(), 60000);
    this.scene = null;
    try { this.scene = new MenuScene(this.bg, settings); } catch (e) { console.warn('[menu] backdrop unavailable', e); }
  }

  /** This week's event (the server uses the same schedule and applies it), or when the next one starts. */
  renderEvent(now = Date.now()) {
    const ev = eventAt(now), nx = ev ? null : nextEvent(now);
    const left = (ms) => { const h = Math.max(1, Math.round(ms / 3600000)); return h >= 24 ? `${Math.floor(h / 24)}d ${h % 24}h` : `${h}h`; };
    const day = (ms) => new Date(ms).toLocaleDateString(undefined, { weekday: 'long', timeZone: 'UTC' });
    this.eventEl.classList.toggle('live', !!ev);
    this.eventEl.replaceChildren(...(ev
      ? [icon(ev.icon), el('span', { class: 'col' }, el('b', { text: `${ev.name} · live now` }), el('small', { text: `${ev.desc} · ends in ${left(ev.ends - now)}` }))]
      : nx ? [icon(nx.icon), el('span', { class: 'col' }, el('b', { text: `Next event: ${nx.name}` }), el('small', { text: `${day(nx.starts)} · ${nx.desc}` }))] : []));
  }

  /** Challenge summary on the menu button; a dot while some are still open. */
  setChallenges(view) {
    this.challenges = view;
    const open = view ? [...view.daily, ...view.weekly].some((c) => !c.done) : false;
    this.chSub.textContent = view ? `${view.daily.filter((c) => c.done).length}/3 daily · ${view.weekly.filter((c) => c.done).length}/3 weekly done` : 'Daily and weekly goals for bonus XP';
    this.chBtn.classList.toggle('has-open', open);
  }

  setMode(m) {
    this.mode = m;
    localStorage.setItem('zd.mode', m);
    for (const b of this.modeBtns) { const on = b.dataset.mode === m; b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on)); }
    this.createSub.textContent = `${MODE_RULES[m].label} · invite only`;
    this.playBtn.title = `Quick match: ${MODE_RULES[m].label}`;
    this._renderStage();
  }

  /** Best wave cleared, from the server (account or signed guest progress). */
  setBestStage(best) {
    this.bestStage = Math.max(0, Math.floor(Number(best) || 0));
    localStorage.setItem('zd.best', String(this.bestStage));
    this._renderStage();
  }

  /** The wave a new game starts at (1 in modes without waves). */
  startStage() { return STAGE_MODES.has(this.mode) ? Math.min(this.stage, Math.max(1, this.bestStage)) : 1; }

  _renderStage() {
    const show = STAGE_MODES.has(this.mode);
    this.stageBox.hidden = !show;
    if (!show) return;
    const max = Math.max(1, this.bestStage), stage = this.startStage();
    this.stageBox.replaceChildren(
      el('div', { class: 'stage-head' }, el('span', { class: 'label', text: 'Start at wave' }),
        el('small', { class: 'muted', text: this.bestStage ? `Best cleared: wave ${this.bestStage}` : 'Clear waves to unlock later starts' })),
      // (replaceChildren would print a null as text: only pass the picker when there is one)
      ...(max > 1 ? [stagePicker({ stage, max, onPick: (n) => { this.stage = n; localStorage.setItem('zd.stage', String(n)); this._renderStage(); } })] : []));
  }

  setQueue(ranked) {
    this.ranked = ranked;
    localStorage.setItem('zd.queue', ranked ? 'ranked' : 'classic');
    for (const b of this.queueBtns) { const on = (b.dataset.queue === 'ranked') === ranked; b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on)); }
    this.playBtn.lastChild.textContent = ranked ? 'PLAY RANKED' : 'PLAY';
    this.playBtn.classList.toggle('ranked', ranked);
  }

  /** Rank badge next to the queue switch (signed in), or nothing for guests. */
  setRank(rp) {
    this.rankEl.hidden = rp === null || rp === undefined;
    this.rankEl.replaceChildren(...(this.rankEl.hidden ? [] : [rankBadge(rp)]));
  }

  /** The menu backdrop only animates while the menu is on screen. */
  setVisible(v) { if (v) this.scene?.start(); else this.scene?.stop(); }

  _name() { return this.nameInput.value.trim(); }
  _play() { this.api.onQuick(this.mode, this._name(), this.ranked, this.startStage()); }

  /** Reflect the signed-in account: the name comes from the account and can't be edited. */
  setAccount(acc) {
    const label = this.accountBtn.querySelector('span');
    if (acc?.signedIn && acc.username) { this.nameInput.value = acc.username; this.nameInput.disabled = true; label.textContent = acc.username; }
    else { this.nameInput.disabled = false; label.textContent = 'Account'; }
  }
  _join() { this.api.onJoin(this.codeInput.value.trim(), this._name()); }
  setStatus(text, kind = '') {
    this.status.replaceChildren(...(text ? [el('i', { class: `dot ${kind}` }), el('span', { text })] : []));
  }
  prefillCode(code) { this.codeInput.value = code; }
  /** Level badge on the Customize button. */
  setLevel(level) {
    let b = this.customizeBtn.querySelector('.lvl-pip');
    if (!b) { b = el('b', { class: 'lvl-pip' }); this.customizeBtn.append(b); }
    b.textContent = `Lv ${level}`;
  }
}

/** Public-room browser dialog. `fetchRooms()` -> Promise<rooms[]>, `join(code)`. */
export function openBrowser({ fetchRooms, join }) {
  const list = el('div', { class: 'room-list' });
  let filter = '';
  const body = el('div', {},
    el('div', { class: 'row', style: 'flex-wrap:nowrap' },
      el('select', { class: 'field', id: 'browse-filter', 'aria-label': 'Filter by mode', onChange: (e) => { filter = e.target.value; refresh(); } },
        el('option', { value: '', text: 'All modes' }),
        Object.entries(MODE_RULES).map(([m, r]) => el('option', { value: m, text: r.label }))),
      el('button', { class: 'btn icon', 'aria-label': 'Refresh', onClick: () => refresh() }, icon('refresh'))),
    list);
  const m = modal('Public Rooms', body);
  async function refresh() {
    list.replaceChildren(el('div', { class: 'empty-state' }, el('span', { class: 'btn ghost loading', style: 'color:var(--text)' }, 'Loading')));
    const res = await fetchRooms(filter || undefined);
    if (!res.ok) return list.replaceChildren(el('div', { class: 'empty-state' }, icon('wifi'), el('p', { text: errorText(res.error) })));
    if (!res.rooms.length) return list.replaceChildren(el('div', { class: 'empty-state' }, icon('globe'), el('p', { text: 'No public rooms right now.' }), el('p', { text: 'Press PLAY on the main menu to start one!' })));
    list.replaceChildren(...res.rooms.map((r) => el('div', { class: 'room-item' },
      icon(MODE_RULES[r.mode]?.icon ?? 'swords', 'lg'),
      el('div', {}, el('b', { text: `${r.ranked ? 'Ranked · ' : ''}${MODE_RULES[r.mode].label}` }), el('small', { text: `Host: ${r.leader}${r.stage > 1 ? ` · starts at wave ${r.stage}` : ''}` })),
      el('span', { class: 'pill', text: `${r.players}/${r.capacity}` }),
      el('button', { class: 'btn small primary', disabled: r.players >= r.capacity, onClick: () => { m.close(); join(r.code); }, text: 'Join' }))));
  }
  refresh();
  return m;
}
