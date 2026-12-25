import { el, modal, errorText } from './dom.js';
import { MODE_RULES, STAGE_MODES, SEASON_TIERS, eventAt, hasClasses, mapLevel, mapOpen, nextEvent, seasonOf, xpForLevel } from '@zd/shared';
import { lateStart, stagePicker } from './StagePicker.js';
import { mapButton, mapInfo } from './MapPicker.js';
import { classButton, classStore } from './ClassPicker.js';
import { seasonStore, seasonStep, timeLeft } from './Season.js';
import { levelAt } from './Levels.js';
import { pointsText } from './Skills.js';
import { openSettings } from './Settings.js';
import { newVersions } from './Versions.js';
import { icon } from './icons.js';
import { MenuScene } from './MenuScene.js';
import { Portrait } from './portrait.js';
import { rankBadge } from './AccountUI.js';
import { accountsConfigured } from '../auth/AccountClient.js';
import { VERSIONS } from '../versions.js';
import logoUrl from '../assets/art/logo.webp';

const MODE_IDS = { coop: 'btn-coop', competitive: 'btn-versus', homes: 'btn-homes', brawl: 'btn-brawl', bomb: 'btn-bomb' };
const MODES = Object.fromEntries(['coop', 'homes', 'competitive', 'brawl', 'bomb'].map((m) => [m, { id: MODE_IDS[m], icon: MODE_RULES[m].icon, title: MODE_RULES[m].short, sub: MODE_RULES[m].desc }]));

/**
 * Main menu. Pick a mode, press PLAY (quick match), or set up a private game with friends.
 * Every control here is wired to a real server request. The panels stand around a battle that goes on
 * behind them (MenuScene); the title and PLAY share the open middle with it.
 */
export class MainMenu {
  constructor(root, { onQuick, onCreate, onJoin, onBrowse, onAccount, onFriends, onLeaderboard, onStats, onSettings, onCustomize, onChallenges, onSeason, onClan, onTraining, onClass, onLevels, onSkills, onVersions, settings, name }) {
    this.root = root;
    this.api = { onQuick, onCreate, onJoin, onBrowse, onAccount, onFriends, onLeaderboard, onStats, onSettings, onCustomize, onChallenges, onSeason, onClan, onTraining, onClass, onLevels, onSkills, onVersions };
    this.settings = settings;
    this.mode = MODES[localStorage.getItem('zd.mode')] ? localStorage.getItem('zd.mode') : 'coop';
    // who you play with: people only, people and bots, or people on the ladder
    this.queueBtns = [['classic', 'Classic', 'Just for fun'], ['bots', 'With bots', 'Fill empty spots'], ['ranked', 'Ranked', 'Climb the ranks']].map(([q, t, sub]) => el('button', {
      class: `seg queue-${q}`, id: `btn-${q}`, 'data-queue': q, onClick: () => this.setQueue(q),
    }, el('b', { text: t }), el('small', { text: sub })));
    this.rankEl = el('div', { class: 'menu-rank', id: 'menu-rank', hidden: true });

    this.nameInput = el('input', { id: 'player-name', class: 'field', maxlength: 16, placeholder: 'Enter your name', autocomplete: 'nickname', enterkeyhint: 'go', value: name || '' });
    this.nameInput.addEventListener('keydown', (e) => e.key === 'Enter' && this._play());
    this.codeInput = el('input', { id: 'join-code', class: 'field code-field', maxlength: 6, placeholder: 'CODE', autocapitalize: 'characters', autocomplete: 'off', spellcheck: 'false', enterkeyhint: 'join', 'aria-label': 'Room code' });
    this.codeInput.addEventListener('input', () => { this.codeInput.value = this.codeInput.value.toUpperCase().replace(/[^A-Z0-9]/g, ''); });
    this.codeInput.addEventListener('keydown', (e) => e.key === 'Enter' && this._join());

    this.modeBtns = Object.entries(MODES).map(([m, d]) => el('button', {
      class: `mode-card${m === this.mode ? ' on' : ''}`, id: d.id, 'data-mode': m, 'aria-pressed': String(m === this.mode), title: d.sub,
      onClick: () => this.setMode(m),
    }, icon(d.icon), el('span', { class: 'col' }, el('b', { text: d.title }), el('small', { text: d.sub }))));
    this.modeDesc = el('p', { class: 'mode-desc', 'aria-hidden': 'true' }); // small screens: only the chosen mode explains itself
    // start wave: any wave you have already cleared (remembered on this device for the menu; the server decides)
    this.bestStage = Math.max(0, Number(localStorage.getItem('zd.best')) || 0);
    this.stage = Math.max(1, Number(localStorage.getItem('zd.stage')) || 1);
    this.stageBox = el('div', { class: 'stage-box', id: 'stage-box' });
    this.mapBox = el('div', { class: 'map-row' });
    this.level = 1;
    this.classes = true; // (until a server turns out not to know them)
    this.setMap(localStorage.getItem('zd.map'));
    this.chSub = el('small', { class: 'ch-sub', text: 'Daily and weekly goals for bonus XP' });
    this.chBtn = el('button', { class: 'btn block ch-btn', id: 'btn-challenges', onClick: () => this.api.onChallenges?.() },
      icon('star'), el('span', { class: 'col' }, el('b', { text: 'Challenges' }), this.chSub));
    // the season: a button with your progress, and on phones a badge in the corner of the first screen
    this.seasonName = el('b'); this.seasonSub = el('small', { class: 'ch-sub' }); this.seasonBar = el('i'); this.seasonPip = el('b', { class: 'season-pip' });
    this.seasonBtn = el('button', { class: 'btn block ch-btn season-btn', id: 'btn-season', onClick: () => this.api.onSeason?.() },
      icon('gift'), el('span', { class: 'col' }, this.seasonName, el('span', { class: 'bar xp' }, this.seasonBar), this.seasonSub));
    this.seasonBadge = el('button', { class: 'season-badge', id: 'btn-season-mini', onClick: () => this.api.onSeason?.() }, el('span', {}, icon('gift')), this.seasonPip);
    // your level: the same, in the other corner
    this.levelNos = [el('b'), el('b')]; this.levelName = el('b'); this.levelSub = el('small', { class: 'ch-sub' }); this.levelBar = el('i');
    this.levelBtn = el('button', { class: 'btn block ch-btn level-btn', id: 'btn-levels', onClick: () => this.api.onLevels?.() },
      el('span', { class: 'lv-medal' }, this.levelNos[0]), el('span', { class: 'col' }, this.levelName, el('span', { class: 'bar xp' }, this.levelBar), this.levelSub));
    this.levelBadge = el('button', { class: 'season-badge level-badge', id: 'btn-levels-mini', onClick: () => this.api.onLevels?.() }, el('span', {}, el('small', { text: 'LEVEL' }), this.levelNos[1]));
    // the skill tree: beside your level, with the points you have not spent yet (see setPoints)
    this.treeSub = el('small', { class: 'ch-sub' }); this.treePip = el('b', { class: 'season-pip' });
    this.treeBtn = el('button', { class: 'btn block ch-btn tree-btn', id: 'btn-tree', hidden: true, onClick: () => this.api.onSkills?.() }, icon('tree'), el('span', { class: 'col' }, el('b', { text: 'Skills' }), this.treeSub));
    this.treeBadge = el('button', { class: 'season-badge tree-badge', id: 'btn-tree-mini', hidden: true, onClick: () => this.api.onSkills?.() }, el('span', {}, icon('tree')), this.treePip);
    // the versions log: a megaphone, on phones below the season and elsewhere next to the connection. NEW until you have looked
    this.newsBadge = el('button', { class: 'season-badge news-badge', id: 'btn-versions-mini', onClick: () => this.api.onVersions?.() }, el('span', {}, icon('news')), el('b', { class: 'season-pip', text: 'NEW' }));
    this.newsBtn = el('button', { class: 'conn news-btn', id: 'btn-versions', onClick: () => this.api.onVersions?.() }, icon('news'), el('span', {}, el('em', { text: 'Versions log' }), `v${VERSIONS[0].v}`), el('b', { class: 'new-tag', text: 'NEW' }));
    this.setNews(newVersions() > 0);
    this.eventEl = el('div', { class: 'event-banner', id: 'event-banner', role: 'note' });
    this.playText = el('span', { text: 'PLAY' });
    this.playSub = el('small');
    this.playBtn = el('button', { class: 'btn play-btn', id: 'btn-play', onClick: () => this._play() }, this.playText, this.playSub);
    this.createSub = el('small');

    const nav = (id, ic, label, fn) => el('button', { class: 'navbtn', id, onClick: () => fn?.() }, icon(ic), el('span', { text: label }));
    this.accountBtn = nav('btn-account', 'user', accountsConfigured ? 'Log in' : 'Account', () => this.api.onAccount?.());
    this.status = el('div', { class: 'conn', id: 'menu-status', role: 'status' });

    this.face = new Portrait();
    this.faceBtn = el('button', { class: 'face-btn', id: 'btn-face', 'aria-label': 'Customize your survivor', title: 'Customize', onClick: () => this.api.onCustomize?.() }, this.face.node, el('span', { class: 'dress' }, icon('shirt')));

    this.bg = el('div', { class: 'menu-bg' });
    const logo = el('img', { src: logoUrl, alt: '', width: 1116, height: 653, draggable: 'false', fetchpriority: 'high' });
    this.title = el('h1', { class: 'menu-title' }, logo, el('span', { class: 'sr-only', text: 'ZOMBIE DEFENSE' }), el('span', { class: 'slogan', text: 'BUILD. SURVIVE. DEFEND. CONQUER.' }));
    this.modeCard = el('section', { class: 'menu-card panel mode-panel', 'aria-label': 'Game mode' },
      el('h2', { class: 'sign', text: 'Game mode' }),
      el('div', { class: 'mode-cards', role: 'group', 'aria-label': 'Game mode' }, this.modeBtns),
      this.modeDesc,
      el('div', { class: 'queue-row' }, el('div', { class: 'segmented queue', role: 'group', 'aria-label': 'Classic, with bots or ranked' }, this.queueBtns), this.rankEl),
      this.mapBox,
      this.stageBox);
    this.go = el('section', { class: 'menu-go', 'aria-label': 'Play' },
      el('div', { class: 'name-row' }, this.faceBtn, el('label', { class: 'sr-only', for: 'player-name', text: 'Player name' }), this.nameInput,
        el('button', { class: 'btn icon how-btn', id: 'btn-training', title: 'Training: learn to play in two minutes', 'aria-label': 'How to play: start the training', onClick: () => this.api.onTraining?.(this._name()), text: '?' })),
      this.playBtn,
      el('div', { class: 'menu-foot' }, this.status, this.newsBtn));
    this.root.replaceChildren(
      this.bg,
      el('div', { class: 'menu-wrap main-menu' },
        this.seasonBadge,
        this.newsBadge,
        this.levelBadge,
        this.treeBadge,
        this.title,
        this.modeCard,
        this.go,
        el('div', { class: 'menu-side' },
          el('section', { class: 'menu-card panel friends-panel', 'aria-label': 'Play with friends' },
            el('h2', { class: 'sign', text: 'With friends' }),
            el('button', { class: 'btn accent block col', id: 'btn-create', onClick: () => this.create() },
              el('span', { class: 'row', style: 'gap:8px;flex-wrap:nowrap' }, icon('lock'), 'Create Private Room'), this.createSub),
            el('div', { class: 'divider', text: 'OR JOIN WITH A CODE' }),
            el('div', { class: 'join-row' }, this.codeInput, el('button', { class: 'btn info', id: 'btn-join', onClick: () => this._join(), text: 'Join' })),
            el('button', { class: 'btn block', id: 'btn-browse', onClick: () => this.api.onBrowse(this._name()) }, icon('globe'), 'Browse Public Rooms')),
          el('div', { class: 'side-row' }, el('div', { class: 'side-two' }, this.levelBtn, this.treeBtn), this.seasonBtn, this.chBtn),
          this.eventEl),
        el('nav', { class: 'menu-nav panel glass', 'aria-label': 'More' },
          this.customizeBtn = nav('btn-customize', 'shirt', 'Customize', () => this.api.onCustomize?.()),
          this.friendsBtn = nav('btn-friends', 'users', 'Friends', () => this.api.onFriends?.()),
          nav('btn-clan', 'shield', 'Clan', () => this.api.onClan?.()),
          nav('btn-leaderboard', 'trophy', 'Ranks', () => this.api.onLeaderboard?.()),
          nav('btn-stats', 'chart', 'Profile', () => this.api.onStats?.()),
          nav('btn-settings', 'gear', 'Settings', () => (this.api.onSettings ? this.api.onSettings() : openSettings(this.settings))),
          this.accountBtn)));
    this.setMode(this.mode);
    this.setQueue(localStorage.getItem('zd.queue'));
    this.renderEvent();
    this.setSeason();
    setInterval(() => { this.renderEvent(); this.setSeason(); }, 60000);
    this.scene = null;
    try { this.scene = new MenuScene(this.bg, settings); } catch (e) { console.warn('[menu] backdrop unavailable', e); }
    const aim = () => this._aim();
    window.addEventListener('resize', () => { aim(); this.focus?.(); });
    logo.addEventListener('load', aim);
    requestAnimationFrame(aim);
  }

  /** The battle takes place in the gap the layout leaves open: below the title, above PLAY (or the modes on a phone). */
  _aim() {
    if (!this.scene || this.root.hidden) return;
    const W = window.innerWidth, H = window.innerHeight, at = (n) => ({ x: n.offsetLeft + n.offsetWidth / 2, top: n.offsetTop, end: n.offsetTop + n.offsetHeight });
    const t = at(this.title), stacked = this.modeCard.offsetTop >= t.end - 4, below = at(stacked ? this.modeCard : this.go);
    this.scene.setFocus(t.x / W, Math.max(0.16, Math.min(0.62, (t.end + Math.min(H, below.top)) / 2 / H)), H < 520 ? 1.15 : stacked ? 1.2 : 1.3);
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

  /** Your place on the season's reward track (kept on the device, moved on by the server). */
  setSeason(view = seasonStore.view) {
    const s = seasonOf(view.n), step = seasonStep(view), text = `Step ${view.tier}${view.tier < SEASON_TIERS ? ` of ${SEASON_TIERS}` : ''} · ${timeLeft(s.end - Date.now())}`;
    this.seasonName.textContent = s.name;
    this.seasonSub.textContent = text;
    this.seasonBar.style.width = `${step.pct}%`;
    this.seasonPip.textContent = String(view.tier);
    this.seasonBadge.style.setProperty('--p', `${step.pct}%`);
    for (const b of [this.seasonBtn, this.seasonBadge]) { b.style.setProperty('--tint', s.tint); b.setAttribute('aria-label', `Season ${s.name}: ${text}`); }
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
    this.modeDesc.textContent = MODE_RULES[m].desc;
    this._playLabel();
    this._renderStage();
    this._renderPicks();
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
    this.modeCard?.classList.toggle('waves', show && this.bestStage > 1); // (small screens make room for it)
    if (!show) return;
    const max = Math.max(1, this.bestStage), stage = this.startStage();
    this.stageBox.classList.toggle('only', max <= 1);
    this.stageBox.replaceChildren(
      el('div', { class: `stage-head${max > 1 ? '' : ' only'}${lateStart(stage) ? ' late' : ''}` }, max > 1 ? el('span', { class: 'label', text: 'Start at wave' }) : null,
        el('small', { class: 'muted', text: lateStart(stage) || (this.bestStage ? `Best cleared: wave ${this.bestStage}` : 'Clear waves to unlock later starts') })),
      // (replaceChildren would print a null as text: only pass the picker when there is one)
      ...(max > 1 ? [stagePicker({ stage, max, onPick: (n) => { this.stage = n; localStorage.setItem('zd.stage', String(n)); this._renderStage(); } })] : []));
  }

  /** The map to play on ('random': a surprise every match). What is picked is remembered even while your level is too low for it. */
  setMap(id) {
    this.map = mapInfo(id).id;
    localStorage.setItem('zd.map', this.map);
    this._renderPicks();
  }

  /** The map a new game is played on: the picked one, if your level has opened it. */
  playMap() { return mapOpen(this.map, this.level) ? this.map : 'random'; }

  /** What you play on and as what, side by side. */
  _renderPicks() {
    this.mapBox.classList.toggle('two', this.classes);
    this.mapBox.replaceChildren(mapButton({ id: 'btn-map', theme: this.playMap(), level: this.level, mode: this.mode, onPick: (m) => this.setMap(m) }),
      ...(this.classes ? [classButton({ id: 'btn-class', cls: classStore.id, level: this.level, off: !hasClasses(this.mode), onClick: () => this.api.onClass?.() })] : []));
  }

  /** Another class was picked; `known`: whether the server has classes at all. */
  setClass(known = this.classes) { this.classes = known; this._renderPicks(); }

  setQueue(q) {
    this.queue = ['bots', 'ranked'].includes(q) ? q : 'classic';
    localStorage.setItem('zd.queue', this.queue);
    const ranked = this.queue === 'ranked';
    for (const b of this.queueBtns) { const on = b.dataset.queue === this.queue; b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on)); }
    this.playText.textContent = ranked ? 'PLAY RANKED' : 'PLAY';
    this.playBtn.classList.toggle('ranked', ranked);
    this._playLabel();
  }

  _playLabel() {
    const l = MODE_RULES[this.mode].label, bots = this.queue === 'bots';
    this.playSub.textContent = bots ? `${l} · with bots` : l;
    this.playBtn.title = `Quick match: ${l}`;
    this.createSub.textContent = `${l} · ${bots ? 'friends + bots' : 'invite only'}`;
  }

  /** Your survivor's face next to your name. */
  setFace(who) { this.face.set(who); }

  /** Rank badge next to the queue switch (signed in), or nothing for guests. */
  setRank(rp) {
    this.rankEl.hidden = rp === null || rp === undefined;
    this.rankEl.replaceChildren(...(this.rankEl.hidden ? [] : [rankBadge(rp)]));
  }

  /**
   * The battle behind the menu only runs while it can be seen. The lobby and the screens before the menu show it too
   * (`host`); `spot()` says where on the screen it should take place.
   */
  setVisible(v, host = this.bg, spot = () => [window.innerWidth >= 1000 ? 0.32 : 0.5, 0.5]) {
    if (!this.scene) return;
    this.focus = null;
    if (!v) { this.scene.stop(); return; }
    this.scene.attach(host);
    if (host === this.bg) this._aim(); else (this.focus = () => this.scene.setFocus(...spot(), 1.3))();
    this.scene.start();
  }

  /** Players who want to be your friend: a number on the Friends button. */
  setFriendAsks(n) {
    let b = this.friendsBtn.querySelector('.ask-pip');
    if (!n) { b?.remove(); return; }
    if (!b) { b = el('b', { class: 'ask-pip' }); this.friendsBtn.append(b); }
    b.textContent = String(n);
    b.title = `${n} friend request${n > 1 ? 's' : ''}`;
  }

  /** A private room, with what is picked in the menu. */
  create() { return this.api.onCreate(this.mode, true, this._name(), this.startStage(), this.queue === 'bots', this.playMap()); }

  _name() { return this.nameInput.value.trim(); }
  _play() { this.api.onQuick(this.mode, this._name(), this.queue === 'ranked', this.startStage(), this.queue === 'bots', this.playMap()); }

  /** Reflect the signed-in account: the name comes from the account and can't be edited. */
  setAccount(acc) {
    const label = this.accountBtn.querySelector('span');
    if (acc?.signedIn && acc.username) { this.nameInput.value = acc.username; this.nameInput.disabled = true; label.textContent = acc.username; }
    else { this.nameInput.value = localStorage.getItem('zd.name') || ''; this.nameInput.disabled = false; label.textContent = accountsConfigured ? 'Log in' : 'Account'; }
  }
  _join() { this.api.onJoin(this.codeInput.value.trim(), this._name()); }
  setStatus(text, kind = '') {
    this.status.replaceChildren(...(text ? [el('i', { class: `dot ${kind}` }), el('span', { text })] : []));
  }
  prefillCode(code) { this.codeInput.value = code; }
  /** Your level: the number on the Customize button, and how far it is to the next one. */
  setLevel(level, xp = xpForLevel(level)) {
    let b = this.customizeBtn.querySelector('.lvl-pip');
    if (!b) { b = el('b', { class: 'lvl-pip' }); this.customizeBtn.append(b); }
    b.textContent = `Lv ${level}`;
    this.level = level;
    const at = levelAt(xp), left = `${at.left.toLocaleString()} XP to level ${level + 1}`;
    for (const n of this.levelNos) n.textContent = String(level);
    this.levelName.textContent = `Level ${level}`;
    this.levelSub.textContent = left;
    this.levelBar.style.width = `${at.pct}%`;
    this.levelBadge.style.setProperty('--p', `${at.pct}%`);
    for (const n of [this.levelBtn, this.levelBadge]) n.setAttribute('aria-label', `Level ${level}: ${left}. See what every level gives`);
    this._renderPicks();
  }

  /** Whether there is a version you have not read about: the ways to the log say NEW. */
  setNews(on) {
    for (const b of [this.newsBtn, this.newsBadge]) { b.classList.toggle('new', on); b.lastChild.hidden = !on; b.setAttribute('aria-label', `Versions log${on ? ': there is something new' : ''}`); }
  }

  /** Skill points you can spend (null: there is no tree, or not yet, at level 1). */
  setPoints(n) {
    for (const b of [this.treeBtn, this.treeBadge]) { b.hidden = n === null; b.classList.toggle(b === this.treeBtn ? 'has-open' : 'new', n > 0); b.setAttribute('aria-label', `Skill tree${n ? `: ${pointsText(n)} to spend` : ''}`); }
    this.treePip.hidden = !n;
    this.treePip.textContent = String(n);
    this.treeSub.textContent = n ? pointsText(n, 'point') : 'All used';
  }
}

/** Public-room browser dialog. `fetchRooms()` -> Promise<rooms[]>, `join(code)`. In Ranked you need the level of the map (`level`: yours). */
export function openBrowser({ fetchRooms, join, level = Infinity }) {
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
      el('div', {}, el('b', { text: `${r.ranked ? 'Ranked · ' : ''}${MODE_RULES[r.mode].label}` }), el('small', { text: `Host: ${r.leader}${r.theme && r.theme !== 'random' ? ` · ${mapInfo(r.theme).name}` : ''}${r.stage > 1 ? ` · starts at wave ${r.stage}` : ''}` })),
      el('span', { class: 'pill', title: r.bots ? `${r.players} players, ${r.bots} bots` : '' }, `${r.players}/${r.capacity}`, r.bots ? icon('bot') : null, r.bots ? `+${r.bots}` : null),
      r.ranked && !mapOpen(r.theme, level) ? el('span', { class: 'pill', title: 'You need this level for the map' }, icon('lock'), `Level ${mapLevel(r.theme)}`)
        : el('button', { class: 'btn small primary', disabled: r.players >= r.capacity, onClick: () => { m.close(); join(r.code); }, text: 'Join' }))));
  }
  refresh();
  return m;
}
