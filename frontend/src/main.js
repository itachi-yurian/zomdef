import '@fontsource/lilita-one/latin-400.css';
import '@fontsource/nunito/latin-700.css';
import '@fontsource/nunito/latin-800.css';
import '@fontsource/nunito/latin-900.css';
import '../css/main.css';
import '../css/game.css';
import '../css/mobile.css';
import { SocketClient } from './multiplayer/SocketClient.js';
import { ServerWake } from './multiplayer/ServerWake.js';
import { Game } from './core/Game.js';
import { AudioEngine } from './core/audio/AudioEngine.js';
import { sound } from './core/audio/bus.js';
import { initUiSound } from './core/audio/uiSound.js';
import { MainMenu, openBrowser } from './ui/MainMenu.js';
import { Lobby } from './ui/Lobby.js';
import { graphicsLevel, loadSettings, openSettings, setSettingsContext } from './ui/Settings.js';
import { initInstall } from './pwa/install.js';
import { registerServiceWorker } from './pwa/sw-register.js';
import { clearOffers, toast, modal, el, errorText, closeModals, clearNotes } from './ui/dom.js';
import { AccountClient, SOCIAL } from './auth/AccountClient.js';
import { ConnectScreen } from './ui/ConnectScreen.js';
import { LoginScreen } from './ui/LoginScreen.js';
import { openAccount, openProfile, openLeaderboard } from './ui/AccountUI.js';
import { openBinding } from './ui/Binding.js';
import { openFriends, copyText, FriendCards } from './ui/Friends.js';
import { openCustomize, loadLook, progress } from './ui/Customize.js';
import { openClasses, classStore } from './ui/ClassPicker.js';
import { faceOf } from './ui/portrait.js';
import { openChallenges, challengeStore } from './ui/Challenges.js';
import { openSeason, seasonStore } from './ui/Season.js';
import { openLevels, levelGives } from './ui/Levels.js';
import { openSkills, pointsText } from './ui/Skills.js';
import { openVersions } from './ui/Versions.js';
import { openBlocked, openPlayers, personBtn } from './ui/People.js';
import { openOwnerCode, openReports } from './ui/Owner.js';
import { agreeToRules, blockStore, rulesAgreed } from './auth/fairStore.js';
import { openClan, clanMessage, refreshClan } from './ui/Clan.js';
import { trainingSeen, markTrainingSeen, offerTraining } from './ui/Tutorial.js';
import { bodyOf, CLASS_LEVEL, FAIR_RULES, freePoints, isAutoName, isNameAllowed, lookItem, rankFor, sanitizeLook, shopAt, SKILLS, spentPoints, WAVE_REWARDS } from '@zd/shared';

const HOW = 'zd.login'; // how this device came in the last time: 'guest' or 'account'
const FAILS = { // the way to the server: what went wrong, and what about it
  offline: ['You are offline', 'The game needs the internet. It goes on by itself as soon as you are back online.'],
  server_unreachable: ['Cannot reach the server', 'It may be starting again. Try once more in a moment.'],
  invalid_token: ['Signing in did not work', 'The server could not check your account. Try once more in a moment.'],
};
const AGAIN = [4, 8, 15, 30]; // after so many seconds it tries again by itself. Then it waits for a tap: a page somebody forgot must not keep the server awake.

/**
 * App controller: owns the socket, switches between the screens (login, connecting, menu, lobby, game) and
 * reacts to authoritative room state from the server.
 */
class App {
  constructor() {
    this.socket = new SocketClient();
    this.settings = loadSettings();
    this._sound();
    this.screens = { connect: q('#screen-connect'), login: q('#screen-login'), menu: q('#screen-menu'), lobby: q('#screen-lobby'), game: q('#screen-game') };
    this.link = new ConnectScreen(this.screens.connect);
    this.game = null;
    this.room = null;
    this.myId = null;
    this.account = new AccountClient();
    this.login = new LoginScreen(this.screens.login, this);
    this.friends = []; // the last list from the server
    this.invited = new Set(); // 'CODE|name': called a moment ago
    this.cards = new FriendCards();
    this.hasSkills = true; // (until a server turns out not to know the skill tree)
    this.blocked = new Set(); // the ids of people around us (or who were) whom we have blocked
    this.owner = false; // this account belongs to the owner of the game (see ui/Owner.js)
    initInstall();
    setSettingsContext(this);

    this.menu = new MainMenu(this.screens.menu, {
      settings: this.settings,
      name: localStorage.getItem('zd.name') || '',
      onQuick: (mode, name, ranked, stage = 1, bots = false, map = 'random') => {
        if (ranked && !this.account.signedIn) { this.toLogin({ note: '🏆 Log in to play Ranked. Your rank is saved on your account.', back: true }); return; }
        const play = () => this.act(name, () => this.socket.request('lobby:quick', { mode, ranked: !!ranked, stage, ...(bots && !ranked ? { bots: true } : {}), ...(map !== 'random' ? { theme: map } : {}) }));
        // somebody new? offer the training first, once
        if (!trainingSeen() && !progress.shownXp && this.validName(name)) offerTraining({ onStart: () => this.startTraining(name), onPlay: play }); else play();
      },
      onTraining: (name) => this.startTraining(name),
      onCreate: (mode, isPrivate, name, stage = 1, bots = false, map = 'random') => this.act(name, () => this.socket.request('lobby:create', { mode, isPrivate, stage, ...(bots ? { bots: true } : {}), ...(map !== 'random' ? { theme: map } : {}) })),
      onJoin: (code, name) => this.joinRoom(code, name),
      onBrowse: (name) => this.browse(name),
      onAccount: () => openAccount(this),
      onFriends: () => openFriends(this),
      onLeaderboard: () => openLeaderboard(this),
      onStats: () => openProfile(this),
      onSettings: () => openSettings(this.settings),
      onCustomize: () => this.openCustomize(),
      onChallenges: () => this.openChallenges(),
      onSeason: () => this.openSeason(),
      onLevels: () => this.openLevels(),
      onClan: () => openClan(this),
      onClass: () => this.openClasses(),
      onSkills: () => this.openSkills(),
      onVersions: () => this.openVersions(),
    });
    this.showLevel();
    this.menu.setFace(faceOf(loadLook()));
    this.lobby = new Lobby(this.screens.lobby, {
      onReady: (ready) => this.socket.request('lobby:ready', { ready }).then((r) => this.check(r)),
      onStart: () => this.socket.request('lobby:start').then((r) => this.check(r)),
      onMode: (mode) => this.socket.request('lobby:setMode', { mode }).then((r) => this.check(r)),
      onStage: (stage) => this.socket.request('lobby:setStage', { stage }).then((r) => this.check(r)),
      onMap: (theme) => this.socket.request('lobby:setTheme', { theme }).then((r) => this.check(r)),
      onBots: (n, skill) => this.socket.request('lobby:setBots', { n, skill }).then((r) => this.check(r)),
      onLeave: () => this.leave(),
      onInvite: () => openFriends(this),
      onCopy: copyText,
      onCustomize: () => this.openCustomize(),
      onClass: () => this.openClasses(),
      onSkills: () => this.openSkills(),
      points: () => this.skillPoints ?? 0,
      isFriend: (name) => this.friends.some((f) => f.username.toLowerCase() === name.toLowerCase()), // (or asked)
      canFriend: () => this.account.signedIn,
      onAddFriend: (name) => this.addFriend(name),
      isBlocked: (p) => this.isBlocked(p),
      person: (p, inside, cls) => personBtn(this, p, inside, cls),
    });

    const s = this.socket;
    s.progressToken = () => progress.token; // guests: server-signed progress (level + unlocked looks)
    s.challengeToken = () => challengeStore.token; // everyone: server-signed daily / weekly challenge progress
    s.rules = () => (rulesAgreed() ? FAIR_RULES : undefined); // everyone: they have said yes to these rules
    s.blockList = () => blockStore.words(this.account.signedIn); // whom they have blocked, as far as the database doesn't know it
    s.on('status', (st) => this.menu.setStatus(st === 'connected' ? 'Connected to server' : st === 'offline' ? '' : `Server: ${st}…`, st));
    // wake the (free, sleeping) server right away, and say so if it takes a while
    this.waker = new ServerWake();
    this.waker.on((st) => {
      if (this.socket.online || !navigator.onLine) return;
      if (st === 'waking') this.menu.setStatus('Waking up the server… the first game after a quiet spell takes up to a minute', 'connecting');
      else if (st === 'ready') this.menu.setStatus('Server ready', 'connected');
      else if (st === 'failed') this.menu.setStatus('Cannot reach the game server right now', 'offline');
    });
    if (navigator.onLine) this.waker.wake();
    const net = () => { if (!navigator.onLine) this.menu.setStatus('You are offline — online multiplayer needs an internet connection', 'offline'); else if (!this.socket.online) this.menu.setStatus(''); };
    window.addEventListener('offline', net);
    window.addEventListener('online', () => { net(); if (this.entered) toast('Back online', 'good'); this.goOnline(); });
    net();
    s.on('session', (sess) => {
      // A different id after a reconnect means the server dropped us (grace period expired); no room, that it went on without us.
      if ((this.room || this.game) && ((this.myId && this.myId !== sess.id) || sess.room === null)) {
        toast(this.game ? 'You were away for too long, so the match went on without you.' : 'You were away for a while, and the lobby went on without you.', 'warn', 5000);
        this.toMenu();
      }
      this.myId = sess.id;
      this.owner = !!sess.owner;
      if (sess.signedIn) blockStore.sync(sess.blocked ?? []);
      if (sess.signedIn) { this.account.named(sess.username); this.menu.setAccount(this.account); progress.setAccountXp(sess.xp ?? 0); this.menu.setRank(sess.rp ?? 0); this.rp = sess.rp ?? 0; this.loadFriends(); }
      else { progress.setAccountXp(undefined); progress.save(sess.progress, sess.xp ?? 0); this.menu.setRank(null); this.rp = null; }
      progress.setSkills(sess.skills);
      this.hasSkills = !!sess.skills; // (null: the database did not answer)
      this.showLevel();
      this.menu.setBestStage(sess.stage ?? 0);
      progress.setShop(sess.coins, sess.owned);
      if (sess.moved) { // a new account: it goes on where we were as a guest
        progress.forget();
        const { level, coins } = sess.moved;
        toast(`🎒 Your progress is on your account now${level > 1 || coins ? `: level ${level} and ${coins.toLocaleString()} coins` : ''}`, 'good', 8000, null, 'reward');
      }
      if (sess.levelCoins > 0) toast(`🪙 Levels give coins now: +${sess.levelCoins.toLocaleString()} for the ones you have`, 'good', 9000, { label: 'See', onClick: () => this.openLevels() }, 'reward');
      this.setSeason(sess.season);
      this.sendLook(loadLook());
      this.hasClasses = 'cls' in sess; // (an old server has none)
      this.menu.setClass(this.hasClasses);
      if (sess.cls !== classStore.id) this.sendClass();
      this.tellSkills();
      this.socket.request('challenges:get').then((r) => { if (r?.ok) { challengeStore.save(r.token); this.menu.setChallenges(r); } }).catch(() => {});
    });
    s.on('challenges', (c) => { // after a match: new progress, maybe some finished
      challengeStore.save(c.token);
      this.menu.setChallenges(c);
      (c.done ?? []).forEach((d, i) => setTimeout(() => toast(`✅ Challenge done: ${d.text} · +${d.xp} XP`, 'good', 5000, null, 'reward'), 3800 + i * 1400));
    });
    s.on('progress', (p) => this.onProgress(p));
    s.on('skills', (r) => this.setSkills(r)); // another device of the same player
    s.on('xp:bonus', (b) => { // event / clan bonus xp, added by the server at the end of a match
      const what = (b.list ?? []).map((x) => `${x.label} +${x.pct}%`).join(' · ');
      this.bonus = what; // (for the scoreboard, see onProgress)
      if (!this.game) setTimeout(() => toast(`⭐ Bonus +${b.xp} XP: ${what}`, 'good', 5500), 1800);
    });
    s.on('clan:msg', (m) => { if (!clanMessage(m) && !this.game) toast(`[${m.tag}] ${m.name}: ${m.text}`, 'info', 5000, { label: 'Reply', onClick: () => openClan(this) }); });
    s.on('friends:invited', (inv) => {
      if (this.room?.code === inv.code) return;
      this.cards.invite(inv, () => this.joinRoom(inv.code), () => this.socket.request('friends:decline', { code: inv.code }));
      if (this.game) toast(`🤝 ${inv.from} invites you. Answer after the match`, 'info', 4500);
    });
    s.on('friends:declined', (f) => { if (!this.game) toast(`${f.from} can't come right now`, 'info', 4000); });
    s.on('friends:asked', (f) => { this.cards.ask(f.from, () => this.accountRequest('friends:accept', { username: f.from }).then((r) => { if (this.check(r)) toast(`🤝 ${f.from} is your friend now`, 'good'); this.loadFriends(); })); this.loadFriends(); });
    s.on('friends:new', (f) => { if (!this.game) toast(`🤝 ${f.from} is your friend now`, 'good', 4000); this.loadFriends(); });
    s.on('match:rewards', (r) => { // left a ranked match early: say what it was worth
      if ((!this.game || this.leaving) && r?.rank) toast(`Ranked: ${r.rank.delta >= 0 ? '+' : ''}${r.rank.delta} RP · ${r.rank.name}`, r.rank.delta >= 0 ? 'good' : 'bad', 4500);
    });
    s.on('room:blocked', ({ ids }) => this.onBlockedHere(ids));
    s.on('name:gone', ({ username }) => { this.account.named(username); this.menu.setAccount(this.account); this.nameless = true; if (this.at === 'menu') this._newName(); }); // (the owner of the game took it away)
    s.on('clan:new', ({ tag }) => toast(`🚩 The name of your clan broke the rules. It has a new one now: ${tag}`, 'warn', 9000));
    s.on('session:out', () => this.out());
    s.on('owner:news', ({ n }) => { this.reports = n; if (n && !this.game) toast(`🚩 ${n === 1 ? 'One report waits' : `${n} reports wait`} for you`, 'info', 9000, { label: 'Look', onClick: () => this.openReports() }); });
    s.on('room:state', (st) => this.onRoomState(st));
    s.on('room:left', () => this.toMenu());
    s.on('match:init', (init) => this.onMatchInit(init));
    s.on('session:replaced', () => {
      this.toMenu();
      modal('Session moved', el('p', { text: 'This game was opened in another tab or window, so this one was disconnected.' }));
    });

    this._presence();
    this._arrive();
  }

  /** Whom we have blocked: {id} in our lobby or match, {name} anywhere else. */
  isBlocked({ id, name }) { return id ? this.blocked.has(id) : blockStore.named(name); }

  /** Which people around us that are, from the server. Whoever has left stays hidden. */
  onBlockedHere(ids) {
    const here = new Set(this.room?.members.map((m) => m.id));
    this.blocked = new Set([...[...this.blocked].filter((id) => !here.has(id)), ...ids]);
    this.game?.hide(this.blocked);
    if (this.room?.status === 'lobby' && !this.game) this.lobby.render(this.room, this.myId);
  }

  /** We have just blocked somebody (`on`), or not any more. */
  onBlocked({ id }, on) {
    if (id) { this.blocked[on ? 'add' : 'delete'](id); this.game?.hide(this.blocked); }
    if (this.account.signedIn) { this.loadFriends(); refreshClan(); } // (they are no friends any more, and their lines in the clan chat go)
  }

  /** This player may not play any more. */
  out() {
    this.entered = false;
    this._who = undefined;
    closeModals();
    this.stopGame();
    this.room = null;
    this.cards.clear();
    this.socket.disconnect(true);
    this.toLogin({ bad: errorText('shut_out') });
  }

  /** The rules of the game come before everything else, once on every device (and again when they change). */
  _agree() {
    return new Promise((resolve) => {
      this.show('login');
      this.login.open({ page: 'rules', note: localStorage.getItem(HOW) ? '⭐ New in the game: rules for everybody' : '', onAgree: () => { agreeToRules(); resolve(); } });
    });
  }

  /**
   * The page has just opened. Whoever was here before goes straight on to the server: to the menu, or back to the
   * lobby or match they were in (a refresh, or a phone that closed the app). Everybody else logs in first. `invite`
   * is the lobby of the link they opened, `tried` what they have just tried to bind to their account ({way, error}); both
   * wait until they are in.
   */
  async _arrive() {
    const acc = this.account, back = acc.arrival(), asked = new URLSearchParams(location.search).get('join'), how = localStorage.getItem(HOW);
    this.invite = (asked ?? back?.join ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6) || null;
    if (asked) history.replaceState(null, '', location.pathname);
    acc.onChange(() => this.onAccountChange());
    if (!rulesAgreed()) await this._agree();
    if (this.at !== 'login' || back?.code || acc.remembered) this.show('connect');
    const way = SOCIAL[back?.way] ?? 'your account', oops = { bad: /user email/i.test(back?.error) ? `${way} did not tell us an e-mail address. Please pick another way to log in.` : `Signing in with ${way} did not work. Please try again.` };
    if (back?.code || acc.remembered) {
      if (back?.code) this.link.say(`${back.bind ? 'Binding' : 'Signing in with'} ${way}…`, { to: 0.3, sec: 1.5 });
      await acc.init().catch((e) => console.warn('[account] could not load', e.message));
      if (window.__opening?.stuck) return; // (a file of the game did not come: the page starts anew)
      this.tried = back?.bind && (back.code || back.error) ? back : null;
      if (acc.signedIn || (!back?.code && acc.remembered)) return this.enter(); // (remembered, but no answer: that is the network, see _dial)
      return this.toLogin(back?.code ? oops : { note: 'Please log in again.' });
    }
    if (back?.error) return this.toLogin(/access_denied|cancel/i.test(back.error) ? { bad: 'You did not finish signing in. Try again, or pick another way.' } : oops);
    const last = SocketClient.stored();
    if (this.guestName && (how === 'guest' || (last && !last.acc))) return this.enter();
    await Promise.race([acc.loadWays(), new Promise((r) => { setTimeout(r, acc.ways.length ? 0 : 1200); })]); // which buttons there are
    return this.toLogin({ page: this.invite && !this.guestName ? 'guest' : 'start', note: how === 'account' ? 'Please log in again.' : '' });
  }

  /** The name this device plays under as a guest, and what it has earned with it. */
  get guestName() { const n = localStorage.getItem('zd.name') || ''; return this.validName(n) ? n : ''; }
  get guestXp() { return progress.xp; }
  get hadAccount() { return localStorage.getItem('zd.acc') === '1'; }

  /** The login screen (see LoginScreen.open). `back`: with an arrow that leads back to where we are now. */
  toLogin({ back = false, ...more } = {}) {
    this._run = this.tried = null;
    const from = this.at;
    clearOffers();
    this.show('login');
    this.login.open({ room: this.invite, ...more, onBack: back ? () => this.show(from === 'lobby' && !this.room ? 'menu' : from) : null });
  }

  /** From the login screen: play with just a name. Answers with what is wrong with it, or nothing. */
  async enterAsGuest(name) {
    if (!this.validName(name)) return 'name_not_allowed';
    if (this.account.signedIn) await this.account.signOut();
    if (this.room && name !== this.socket.username) { await this.socket.request('lobby:leave'); this.room = null; } // (somebody else now)
    localStorage.setItem('zd.name', name);
    this.enter();
    return null;
  }

  /**
   * To the server, with every step on the screen ("Connecting to server…"), and only then into the game: the menu, the
   * lobby or match we were in, or the lobby of an invite. In a lobby already (somebody logs in there), it keeps its place.
   */
  async enter() {
    const run = this._run = {}, acc = this.account, again = !!localStorage.getItem(HOW);
    this._who = acc.id ?? '';
    this.friends = [];
    this.cards.clear();
    this.menu.setFriendAsks(0);
    this.menu.setAccount(acc);
    const name = acc.remembered ? acc.username : this.guestName, err = await this._reach(again && !isAutoName(name) ? name : '', { other: 'Other ways to log in' });
    if (this._run !== run) return;
    if (err) { // (or they would rather come in another way)
      const asGuest = /^(name_not_allowed|invalid_auth|username_required)$/.test(err);
      this.toLogin({ page: asGuest ? 'guest' : 'start', note: err === 'signed_out' ? 'Please log in again.' : '', bad: /^(signed_out|other)$/.test(err) ? '' : errorText(err) });
      return;
    }
    this.entered = true;
    localStorage.setItem(HOW, acc.signedIn ? 'account' : 'guest');
    if (acc.signedIn) localStorage.setItem('zd.acc', '1');
    if (this.at === 'connect') await this.link.done();
    if (this._run !== run) return;
    if (this.socket.session?.newName) this._askName(); else this._in();
  }

  /** From the login or connect screen into the game: the menu, unless a lobby or a match came back, and the friend's lobby they came for. */
  _in() {
    if (this.at === 'connect' || this.at === 'login') this._home();
    const code = this.invite, { tried } = this;
    this.invite = this.tried = null;
    if (tried) this._bound(tried);
    if (!code || this.room?.code === code) return;
    this.menu.prefillCode(code);
    if (!this.game) this.joinRoom(code);
  }

  /** Back from Google, Apple or Facebook, which was to be bound to the account: how it went, and the window it began in (not over a match). */
  async _bound({ way, error }) {
    const acc = this.account;
    if (!acc.bound.has(way)) await acc.look().catch(() => {}); // (it may have worked although the way back did not)
    const ok = acc.bound.has(way);
    if (ok) toast(`🔗 ${SOCIAL[way]} is bound to your account now`, 'good', 5000);
    if (this.game) return;
    const { overlay } = openBinding(this, ok ? {} : { failed: { way, error } });
    if (window.matchMedia?.('(pointer: coarse)').matches) overlay.querySelector(':focus')?.blur(); // (nobody has touched this page yet: the cross would wear a frame)
  }

  /** The lobby we are in, or the menu. */
  _home() {
    this.show(this.room ? 'lobby' : 'menu');
    if (this.room) this.lobby.render(this.room, this.myId ?? this.socket.session?.id);
  }

  /** The old name broke the rules (`nameless`): an account has to choose another one as soon as it is back in the menu. */
  _newName() {
    if (this.at === 'login') return; // (it is choosing one)
    closeModals();
    this._askName('🚩 Your name broke the rules of the game. Please choose another one.');
  }

  /** An account that came from Google, Apple or Facebook has no name yet. */
  _askName(note = '⭐ Welcome! What should other players call you?') {
    const done = async (name) => {
      const r = await this.socket.request('account:name', { username: name });
      if (!r.ok && r.error !== 'has_a_name') return r.error;
      if (r.ok) this.account.named(r.username);
      this.nameless = false;
      this.menu.setAccount(this.account);
      this._in();
      return null;
    };
    this.show('login');
    this.login.open({ page: 'name', room: this.invite, note, onName: done, empty: this.nameless });
  }

  /**
   * On the way to the server until it works (null), or until the player wants to do something else ('other', or what the
   * server says about their name or account). `other`: what the second button says if it fails. `wait`: the screen comes
   * only if it takes longer than that. A few times it tries again by itself.
   */
  async _reach(hello, { other, name, wait = 0 } = {}) {
    if (this.socket.online && this.socket.username === (this.account.id ?? name ?? this.guestName)) return null;
    const run = this._run, from = this.at;
    const show = () => { this.show('connect'); this.link.start(hello); if (this.waker.state === 'waking') this.link.server('waking'); };
    const off = this.waker.on((st) => this.link.server(st)), t = wait && setTimeout(show, wait);
    if (!wait) show();
    try {
      for (let n = 0; ;) {
        const err = await this._dial(name);
        clearTimeout(t);
        if (!err || !(err in FAILS || /^server_/.test(err))) return err;
        if (this._run !== run || (this.at !== 'connect' && this.at !== from)) return 'other'; // (something else has begun)
        if (this.at !== 'connect') show();
        const [text, sub] = FAILS[err] ?? [errorText(err)], again = err === 'offline' ? 0 : AGAIN[n];
        const on = await this.link.failed(text, { sub: again ? 'The game tries again by itself in a moment…' : sub, other, again });
        if (!on || this._run !== run) return 'other';
        n = on === 'self' ? n + 1 : 0;
        this.link.start(hello);
      }
    } finally { off(); clearTimeout(t); }
  }

  /** One try: wakes the server if it sleeps, then connects. Null, or what went wrong. */
  async _dial(name = this.guestName) {
    const acc = this.account;
    if (!navigator.onLine) return 'offline';
    if (acc.remembered && !acc.signedIn) { // no answer from the account service so far
      await acc.again();
      if (!acc.signedIn) return acc.remembered ? 'server_unreachable' : 'signed_out';
      this._who = acc.id;
    }
    for (let slept = false, renewed = false, signed = acc.signedIn; ;) {
      if (!(await this.waker.wake())) return navigator.onLine ? 'server_unreachable' : 'offline';
      try {
        await this._connect(name);
        return null;
      } catch (e) {
        if (e.message === 'server_unreachable' && !slept) { slept = true; this.waker.reset(); continue; } // it went to sleep in the meantime, or this way is closed (the next one is another, see SocketClient)
        if (e.message === 'invalid_token' && !renewed && await acc.renew()) { renewed = true; continue; }
        return signed && !acc.signedIn ? 'signed_out' : e.message;
      }
    }
  }

  /** As the account, or as a guest with this name. */
  _connect(name) { const acc = this.account; return acc.signedIn ? this.socket.connect(acc.id, acc.token) : this.socket.connect(name, null); }

  /**
   * Friends see you online, and can call you into their lobby, while the app is in front of you. In the menu, put
   * away or left alone for a while, it hangs up: the free server may sleep then. The next touch brings it back.
   */
  _presence() {
    let touched = Date.now(), hid = 0;
    const here = () => { touched = Date.now(); if (!this.socket.online) this.goOnline(); };
    for (const ev of ['pointerdown', 'keydown']) window.addEventListener(ev, here, { capture: true, passive: true });
    document.addEventListener('visibilitychange', () => {
      hid = document.hidden ? Date.now() : 0;
      if (!hid) { this.socket.check(); here(); }
    });
    setInterval(() => {
      if (this.room || this.game || !this.socket.socket) return;
      if ((hid && Date.now() - hid > 60e3) || Date.now() - touched > 10 * 60e3) { this.socket.disconnect(false); this.waker.reset(); }
    }, 10e3);
  }

  /** In the menu again after a while: connect without a word (if it doesn't work, the next tap on Play says why). */
  async goOnline() {
    const free = () => this.entered && this.at === 'menu' && !this.socket.socket && !this._busy;
    if (!free() || document.hidden || !navigator.onLine || Date.now() - (this._tried ?? 0) < 5000) return;
    this._tried = Date.now();
    if (!(await this.waker.wake()) || !free()) return;
    try { await this._connect(this.guestName); } catch { this.socket.disconnect(false); this.waker.reset(); }
  }

  /** One sound engine for the menu, the lobby and the matches. Files are fetched in the order they are needed. */
  _sound() {
    const weak = graphicsLevel(this.settings) === 'low', phone = !!window.matchMedia?.('(pointer: coarse)').matches;
    this.audio = new AudioEngine(this.settings, { rate: weak ? 22050 : phone ? 32000 : 44100, light: weak }); // (phones: less memory)
    sound.play = (name, o) => this.audio.play(name, o);
    sound.stop = (v) => this.audio.stop(v);
    sound.dance = (tune, at) => this.audio.demo(tune, at);
    initUiSound();
    setTimeout(() => this.audio.preload(['ui'], 1), 900); // after the pictures of the menu
    setTimeout(() => this.audio.preload(['game', 'world', 'jingles'], 6), 5000);
  }

  /** Buy a shop look: the server checks the coins (account database, or the guest's signed token). */
  async shopBuy(id) {
    const r = await this.accountRequest('shop:buy', { id }, { needSignIn: false });
    if (r.ok) {
      progress.setShop(r.coins, r.owned);
      if (r.progress) progress.save(r.progress, progress.xp);
    }
    return r;
  }

  /** Tell the server which look we want; it checks the level and falls back to defaults for anything locked. */
  async sendLook(look) {
    if (!this.socket.socket?.connected) return;
    const l = sanitizeLook(look, 999, 999, true), who = { hat: l.hat, color: l.color, skin: l.skin, pet: l.pet, ...bodyOf(l) }, more = {};
    for (const k of ['trail', 'name']) if (l[k] !== 'none') more[k] = l[k];
    const r = await this.socket.request('look:set', { ...who, ...more });
    if (r.error === 'invalid_request' && Object.keys(more).length) this.socket.request('look:set', who); // a server that knows no trails and coloured names yet
  }

  /** Tell the server which class we play from the next match on (it checks the level). */
  sendClass() {
    if (this.hasClasses && classStore.id && progress.shownLevel() >= CLASS_LEVEL && this.socket.socket?.connected) this.socket.request('class:set', { id: classStore.id });
  }

  pickClass(id) {
    classStore.set(id);
    this.menu.setClass();
    this.sendClass();
    this.audio.play('perk');
  }

  openClasses() {
    openClasses({ cls: classStore.id, level: progress.shownLevel(), skills: progress.skills, onPick: (id) => this.pickClass(id), onSkills: this.hasSkills ? (cls) => this.openSkills(cls) : null });
  }

  /** What the server says is in your skill tree now ({skills, coins}, and a guest's new token). */
  setSkills(r) {
    progress.setSkills(r.skills);
    progress.setShop(r.coins);
    if (r.progress) progress.save(r.progress, progress.xp);
    this.showLevel();
  }

  /** One more point in the skill `id`, or all points back. The server decides; in a match a new point counts at once. */
  async askSkills(event, data) {
    const r = await (this.game ? this.socket.request(event, data) : this.accountRequest(event, data, { needSignIn: false }));
    if (!r.ok) return r;
    this.setSkills(r);
    this.audio.play(data ? 'perk' : 'buy');
    if (data && SKILLS[data.id].cls && !classStore.id) this.pickClass(SKILLS[data.id].cls); // the first class skill of somebody who plays no class yet
    return r;
  }

  /** The skill tree, from the menu, the lobby, or in the middle of a match (`cls`: the class to show first). */
  openSkills(cls = null) {
    const game = this.game;
    if (this.tree || !this.hasSkills) { this.tree?.close(); return; } // (K again: away with it)
    localStorage.setItem('zd.tree', '1');
    clearNotes('🌳');
    this.tree = openSkills({
      cls,
      now: () => ({ skills: progress.skills, level: Math.max(progress.shownLevel(), game?.you?.level ?? 0), coins: progress.coins, cls: game ? game.you?.cls?.id ?? null : classStore.id }),
      onLearn: (id) => this.askSkills('skills:learn', { id }),
      onReset: game ? null : () => this.askSkills('skills:reset'),
      onClass: game ? null : (id) => this.pickClass(id),
      onClose: () => { this.tree = null; game?.hud.treeSeen(game.you?.level); },
    });
  }

  /** Said once: there is a tree now, and you have points for it. */
  tellSkills() {
    if (!this.skillPoints || this.game || localStorage.getItem('zd.tree') || spentPoints(progress.skills)) return;
    localStorage.setItem('zd.tree', '1');
    toast(`🌳 New: the skill tree! You have ${pointsText(this.skillPoints, 'point')} to spend`, 'good', 9000, { label: 'Open', onClick: () => this.openSkills() }, 'reward');
  }

  openCustomize(tab) { this.audio.preload(['emotes'], 5); openCustomize({ tab, name: this.menu._name(), onChange: (look) => { this.sendLook(look); this.menu.setFace(faceOf(look)); }, onBuy: (id) => this.shopBuy(id), onSeason: () => this.openSeason(), onLevels: () => this.openLevels() }); }

  /** Your level and your skill points, wherever the menu and the lobby show them. */
  showLevel() {
    const level = progress.shownLevel();
    this.skillPoints = this.hasSkills && level > 1 ? freePoints(progress.skills, level) : null; // (null: nothing to see yet)
    this.menu.setLevel(level, progress.shownXp);
    this.menu.setPoints(this.skillPoints);
    if (this.room?.status === 'lobby' && !this.game) this.lobby.render(this.room, this.myId);
  }
  openLevels() { openLevels({ xp: progress.shownXp, coins: progress.coins, onCustomize: () => this.openCustomize(), onSkills: this.hasSkills ? () => this.openSkills() : null }); }

  /** Your place in the season, from the server ({n, xp, tier}, plus `rank` when your rank started over this month: told once). */
  setSeason(s) {
    if (!s) return; // (a server that knows no seasons yet)
    seasonStore.save(s);
    this.menu.setSeason();
    if (s.rank && localStorage.getItem('zd.rankSeason') !== String(s.n)) {
      localStorage.setItem('zd.rankSeason', String(s.n));
      toast(`🏆 New season! You finished in ${rankFor(s.rank.from).name}${s.rank.coins ? `: +${s.rank.coins} coins` : ''}. You start again in ${rankFor(s.rank.to).name}.`, 'good', 9000, null, 'reward');
    }
  }

  async openSeason() {
    const d = openSeason({ view: seasonStore.view, rp: this.rp ?? null, signedIn: this.account.signedIn, name: this.menu._name(), onCustomize: () => this.openCustomize() });
    const r = await this.accountRequest('season:get', undefined, { needSignIn: false });
    if (!r?.ok || !r.season) return; // offline: what the device remembers
    this.setSeason(r.season);
    this.rp = r.rp;
    d.update(seasonStore.view, r.rp);
  }

  /** Guest xp after a match (computed by the server): keep the new signed token and announce unlocks. */
  onProgress(p) {
    const before = progress.shownLevel();
    if (p.account) { progress.setAccountXp(p.xp); this.menu.setRank(p.rp ?? 0); this.rp = p.rp ?? 0; } // signed in: the account's xp (saved in the database)
    else if (!progress.save(p.token, p.xp)) return;
    if (p.coins !== undefined) progress.setShop(p.coins, p.owned);
    this.setSeason(p.season);
    const board = this.leaving ? null : this.game; // whose scoreboard shows what the match gave (nobody sees one who leaves early)
    if (p.season && board) board.onSeason(p.season, p.seasonGot ?? []);
    else for (const r of p.seasonGot ?? []) if (r.item) toast(`🎁 Season step ${r.tier}: ${lookItem(r.item)?.name} is yours!`, 'good', 5000, null, 'reward');
    this.showLevel();
    const onBoard = board && p.gained > 0; // the scoreboard shows the xp, the coins and what a new level gave
    const bonus = this.bonus;
    this.bonus = '';
    if (onBoard) board.onGain({ from: before, xp: p.xp, gained: p.gained, coins: p.coinsGained ?? 0, levelCoins: p.levelCoins, bonus });
    else if (p.coinsGained > 0) setTimeout(() => toast(`🪙 +${p.coinsGained} coins — spend them in Customize`, 'good', 4500, null, 'buy'), 3200);
    if (p.stage !== undefined) {
      const was = this.menu.bestStage;
      this.menu.setBestStage(p.stage);
      if (p.stage > was) setTimeout(() => toast(`🏁 Wave ${p.stage} unlocked — you can start there next time`, 'good', 5000, null, 'reward'), 1200);
    }
    const fromWave = WAVE_REWARDS.filter((r) => p.unlocked?.some((u) => u.id === r.id && u.kind === r.kind));
    if (p.level > before && !onBoard) toast(`⭐ Level ${p.level}! ${levelGives(p.level, { from: before })}`, 'good', 7000, { label: 'See', onClick: () => this.openLevels() }, 'reward');
    if (this.hasClasses && before < CLASS_LEVEL && p.level >= CLASS_LEVEL) {
      if (classStore.id) this.sendClass();
      else setTimeout(() => toast('⭐ You can play a class now', 'good', 9000, { label: 'Pick one', onClick: () => this.openClasses() }, 'reward'), 4300);
    }
    const pets = [];
    for (let l = before + 1; l <= p.level; l++) pets.push(...shopAt(l).filter((it) => it.kind === 'pet' && !progress.owned.includes(it.id)));
    if (pets.length) setTimeout(() => toast(`🐾 New in the shop: ${pets.map((it) => it.name).join(' and ')}`, 'good', 9000, { label: 'Look', onClick: () => this.openCustomize('pet') }, 'buy'), 5600);
    if (fromWave.length) setTimeout(() => toast(`🏆 Wave reward: ${fromWave.map((r) => r.name).join(', ')} — open Customize.`, 'good', 6500, null, 'reward'), 2600);
  }

  show(name) {
    this.at = name;
    const { __opening: page } = window; // (see index.html: once they are in, or have touched the login screen, the page never starts anew by itself)
    if (name === 'login') for (const ev of ['pointerdown', 'keydown']) window.addEventListener(ev, () => page?.done(), { once: true, capture: true });
    else if (name !== 'connect') page?.done();
    for (const [k, node] of Object.entries(this.screens)) node.hidden = k !== name;
    const { lobby, login, link } = this;
    this.menu.setVisible(name !== 'game', { lobby: lobby.bg, login: login.bg, connect: link.bg }[name], { login: () => login.focus(), connect: () => link.focus() }[name]);
    document.body.classList.toggle('in-game', name === 'game');
    this.cards.place();
    if (name === 'game') return;
    this.audio.music('menu', { fade: 1.6 });
    if (this.entered && (name === 'menu' || this.room?.status === 'lobby')) this.onAccountChange(); // (signed out during the match)
  }

  /** What every version brought: from the menu, the login screen and the settings. */
  openVersions() { openVersions(); this.menu.setNews(false); }

  // used by Settings and the match
  openAccount() { openAccount(this); }
  openProfile() { openProfile(this); }
  openBlocked() { openBlocked(this); }
  openPlayers() { openPlayers(this); }
  openReports() { openReports(this); }
  openOwnerCode() { openOwnerCode(this); }

  check(res) {
    if (!res.ok) toast(errorText(res.error), 'bad');
    return res.ok;
  }

  validName(name) { return /^[A-Za-z0-9 _-]{2,16}$/.test(name) && isNameAllowed(name); }

  /** The training match: starts right away (the server sends match:init). */
  startTraining(name) {
    markTrainingSeen();
    return this.act(name, () => this.socket.request('lobby:tutorial'));
  }

  /** After the training: a real match with bots, or the menu. */
  async afterTraining(play) {
    await this.leave();
    if (!play) return;
    this.menu.setMode('coop');
    this.menu.setQueue('bots');
    this.menu._play();
  }

  /** Into a lobby by its code: from the menu, or out of the lobby we are in (a friend's invite, an invite link). */
  async joinRoom(code, name = this.menu._name()) {
    if (!(await this.connectAs(name))) return;
    let r = await this.socket.request('lobby:join', { code });
    if (r.error === 'already_in_room') r = await this.socket.request('lobby:join', { code, move: true });
    if (this.check(r) && r.room) this.onRoomState(r.room);
    if (this.at === 'connect') this._home(); // (the room is gone, or full)
  }

  /** Call a friend into your lobby. From the menu, a private one opens first. True if the invite is on its way. */
  async inviteFriend({ username }) {
    if (!this.room) await this.menu.create();
    if (!this.room || this.game) return false;
    const r = await this.accountRequest('friends:invite', { username });
    if (!this.check(r)) return false;
    const key = `${this.room.code}|${username}`;
    this.invited.add(key);
    setTimeout(() => this.invited.delete(key), 9000); // then you may call them again
    toast(r.online === false ? `${username} is offline: the invite waits for them` : `Invite sent to ${username}`, 'good');
    return true;
  }

  async addFriend(username) {
    const r = await this.accountRequest('friends:request', { username });
    if (this.check(r)) toast(r.status === 'friend' ? `🤝 ${username} is your friend now` : `Asked ${username} to be your friend`, 'good');
    await this.loadFriends();
  }

  /** The friends list, for the friends window, the lobby and the number on the menu's Friends button. */
  async loadFriends() {
    const r = await this.accountRequest('friends:list');
    if (!r.ok) return r;
    this.friends = r.friends.filter((f) => f.username);
    this._friendsChanged();
    return r;
  }

  _friendsChanged() {
    this.menu.setFriendAsks(this.friends.filter((f) => f.status === 'incoming').length);
    this.friendsWindow?.draw();
    if (this.room?.status === 'lobby' && !this.game) this.lobby.render(this.room, this.myId);
  }

  /** Connect with the entered name (validated server-side), run `fn`, handle the result. */
  async act(name, fn) {
    if (!(await this.connectAs(name))) return;
    const res = await fn();
    if (this.check(res) && res.room) this.onRoomState(res.room);
    if (this.at === 'connect' && this.room?.status !== 'starting') this._home(); // (it led nowhere)
  }

  /**
   * Connects as the signed-in account, or as a guest with the typed name. If the server takes a moment, "Connecting to
   * server…" comes back (`quiet`: only a message, for the windows of the menu). False if it doesn't work.
   */
  async connectAs(name, { quiet = false } = {}) {
    const signed = this.account.signedIn;
    if (!signed && !/^[A-Za-z0-9 _-]{2,16}$/.test(name)) { toast(errorText('invalid_auth'), 'bad'); return false; }
    if (!signed && !isNameAllowed(name)) { toast(errorText('name_not_allowed'), 'bad'); return false; }
    if (!signed) localStorage.setItem('zd.name', name);
    if (this.socket.online && this.socket.username === (signed ? this.account.id : name)) return true;
    if (this._busy) return false; // already on the way: ignore repeated taps
    this._busy = true;
    const t = quiet && setTimeout(() => toast('Waking up the server. This can take up to a minute.', 'info', 8000), 1800);
    const err = await (quiet ? this._dial(name) : this._reach('', { other: 'Back', name, wait: 700 }));
    clearTimeout(t);
    this._busy = false;
    if (!err) return true;
    if (err === 'signed_out') { this.leaveAccount('Please log in again.'); return false; }
    if (this.at === 'connect') this._home();
    if (err !== 'other') toast(errorText(err), 'bad');
    return false;
  }

  /** Signed out here, in another tab or because the account is gone (or in, in another tab). A match is played to its end first (see show). */
  onAccountChange() {
    const acc = this.account, who = acc.id ?? '';
    if (who === this._who) { if (who && this.socket.accessToken) this.socket.accessToken = acc.token; return; } // (renewed every hour: the next reconnect uses it)
    if (this.game || !this.entered || this.at === 'login' || this.at === 'connect') return; // (the login screen goes on by itself)
    if (who) this.enter(); else this.leaveAccount(acc.left ? '' : 'Please log in again.'); // (signed out by themselves, or on another device)
  }

  /** Nothing of the account stays: back to the login screen. */
  leaveAccount(note = '') {
    this.entered = false;
    this._who = undefined;
    localStorage.removeItem(HOW);
    closeModals();
    this.stopGame();
    if (this.room) this.socket.request('lobby:leave');
    this.room = null;
    this.friends = [];
    this.cards.clear();
    this.menu.setFriendAsks(0);
    this.socket.disconnect(true);
    progress.setAccountXp(undefined);
    this.menu.setAccount(this.account);
    this.toLogin({ note });
  }

  async openChallenges() {
    const had = this.menu.challenges;
    const d = openChallenges(had);
    const r = await this.accountRequest('challenges:get', undefined, { needSignIn: false });
    if (!r?.ok) { if (!had) { d.close(); toast(errorText(r?.error ?? 'offline'), 'bad'); } return; }
    challengeStore.save(r.token);
    this.menu.setChallenges(r);
    if (!had && d.overlay.isConnected) { d.close(); openChallenges(r); } // it opened before the server answered
  }

  /** Request for account features (profile, friends, leaderboard). Connects first if needed. */
  async accountRequest(event, payload, { needSignIn = true } = {}) {
    if (needSignIn && !this.account.signedIn) return { ok: false, error: 'not_signed_in' };
    if (!this.socket.online && !this.game) { // (in a match the connection comes back by itself)
      const name = this.menu._name();
      const guest = this.validName(name) ? name : this.guestName; // (viewing the leaderboard needs no name)
      if (!(await this.connectAs(guest, { quiet: true }))) return { ok: false, error: 'offline' };
    }
    return this.socket.request(event, payload);
  }

  async browse(name) {
    if (!(await this.connectAs(name, { quiet: true }))) return;
    openBrowser({
      fetchRooms: (mode) => this.socket.request('lobby:list', mode ? { mode } : undefined),
      join: (code) => this.joinRoom(code, name),
      level: this.menu.level,
    });
  }

  onRoomState(st) {
    const was = this.room;
    this.room = st;
    if (st.tutorial) { // the training starts by itself and has no lobby
      if (st.status === 'starting') { this.show('connect'); this.link.start(); this.link.say('Making the map…', { to: 0.9, sec: 2 }); }
      else if (was?.status === 'starting' && st.status === 'lobby') this.leave(); // (it didn't work)
      return;
    }
    if (st.status === 'lobby' || st.status === 'starting') {
      if (this.game?.resultsOpen) return; // the scoreboard stays up until the player continues
      this.stopGame();
      if (this.at !== 'login' || was?.code !== st.code) this.show('lobby'); // (somebody logs in without leaving the lobby)
      this.lobby.render(st, this.myId ?? this.socket.session?.id);
    }
  }

  onMatchInit(init) {
    if (this.game && this.game.code === init.code) return this.game.resync(init);
    this.stopGame();
    closeModals();
    this.show('game');
    this.game = new Game({ root: this.screens.game, socket: this.socket, init, settings: this.settings, audio: this.audio, owned: () => progress.owned, onLeave: () => this.leave(), onContinue: () => this.afterResults(), onTrained: (play) => this.afterTraining(play), onSkills: (open) => { if (open) this.openSkills(); else this.tree?.close(); }, onPlayers: () => this.openPlayers(), person: (p, inside) => personBtn(this, p, inside), blocked: this.blocked });
    this.game.start();
  }

  /** "Back to Lobby" on the results screen: the room has (or will shortly) return to its lobby state. */
  afterResults() {
    this.stopGame();
    if (this.room?.status === 'lobby' || this.room?.status === 'starting') { this.show('lobby'); this.lobby.render(this.room, this.myId ?? this.socket.session?.id); }
    else this.show('lobby');
  }

  stopGame() {
    this.game?.stop();
    this.game = null;
  }

  async leave() {
    this.leaving = true;
    try { await this.socket.request('lobby:leave'); } finally { this.leaving = false; }
    this.toMenu();
  }

  toMenu() {
    this.stopGame();
    if (this.room) this.friendsWindow?.close();
    this.room = null;
    if (this.nameless) this._newName(); else this.show('menu');
  }
}

const q = (s) => document.querySelector(s);
if (!window.__opening?.stuck) { // (its look is missing: the page starts anew in a moment, see index.html)
  window.__zd = new App(); // handy for debugging & e2e tests
  registerServiceWorker();
}
