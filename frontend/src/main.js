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
import { toast, modal, el, errorText, closeModals, clearNotes } from './ui/dom.js';
import { AccountClient } from './auth/AccountClient.js';
import { openAccount, openProfile, openLeaderboard } from './ui/AccountUI.js';
import { openFriends, askName, copyText, FriendCards } from './ui/Friends.js';
import { openCustomize, loadLook, progress } from './ui/Customize.js';
import { openClasses, classStore } from './ui/ClassPicker.js';
import { faceOf } from './ui/portrait.js';
import { openChallenges, challengeStore } from './ui/Challenges.js';
import { openSeason, seasonStore } from './ui/Season.js';
import { openLevels, levelGives } from './ui/Levels.js';
import { openSkills, pointsText } from './ui/Skills.js';
import { openClan, clanMessage } from './ui/Clan.js';
import { trainingSeen, markTrainingSeen, offerTraining } from './ui/Tutorial.js';
import { bodyOf, CLASS_LEVEL, freePoints, isNameAllowed, lookItem, rankFor, sanitizeLook, shopAt, SKILLS, spentPoints, WAVE_REWARDS } from '@zd/shared';

/**
 * App controller: owns the socket, switches between menu / lobby / game screens and
 * reacts to authoritative room state from the server.
 */
class App {
  constructor() {
    this.socket = new SocketClient();
    this.settings = loadSettings();
    this._sound();
    this.screens = { menu: q('#screen-menu'), lobby: q('#screen-lobby'), game: q('#screen-game') };
    this.game = null;
    this.room = null;
    this.myId = null;
    this.account = new AccountClient();
    this.friends = []; // the last list from the server
    this.invited = new Set(); // 'CODE|name': called a moment ago
    this.cards = new FriendCards();
    this.hasSkills = true; // (until a server turns out not to know the skill tree)
    initInstall();
    setSettingsContext(this);

    this.menu = new MainMenu(this.screens.menu, {
      settings: this.settings,
      name: localStorage.getItem('zd.name') || '',
      onQuick: (mode, name, ranked, stage = 1, bots = false, map = 'random') => {
        if (ranked && !this.account.signedIn) { toast('Sign in to play Ranked — your rank is saved on your account.', 'info', 3500); openAccount(this); return; }
        const play = () => this.act(name, () => this.socket.request('lobby:quick', { mode, ranked: !!ranked, stage, ...(bots && !ranked ? { bots: true } : {}), ...(map !== 'random' ? { theme: map } : {}) }));
        // somebody new? offer the training first, once
        if (!trainingSeen() && !progress.xp && !this.account.signedIn && this.validName(name)) offerTraining({ onStart: () => this.startTraining(name), onPlay: play }); else play();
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
    });

    const s = this.socket;
    s.progressToken = () => progress.token; // guests: server-signed progress (level + unlocked looks)
    s.challengeToken = () => challengeStore.token; // everyone: server-signed daily / weekly challenge progress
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
    window.addEventListener('online', () => { net(); toast('Back online', 'good'); this.goOnline(); });
    net();
    s.on('session', (sess) => {
      // A different id after a reconnect means the server dropped us (grace period expired); no room, that it went on without us.
      if ((this.room || this.game) && ((this.myId && this.myId !== sess.id) || sess.room === null)) {
        toast(this.game ? 'You were away for too long, so the match went on without you.' : 'You were away for a while, and the lobby went on without you.', 'warn', 5000);
        this.toMenu();
      }
      this.myId = sess.id;
      if (sess.signedIn) { progress.setAccountXp(sess.xp ?? 0); this.menu.setRank(sess.rp ?? 0); this.rp = sess.rp ?? 0; this.loadFriends(); }
      else { progress.setAccountXp(undefined); progress.save(sess.progress, sess.xp ?? 0); this.menu.setRank(null); this.rp = null; }
      progress.setSkills(sess.skills);
      this.hasSkills = !!sess.skills; // (null: the database did not answer)
      this.showLevel();
      this.menu.setBestStage(sess.stage ?? 0);
      progress.setShop(sess.coins, sess.owned);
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
    s.on('room:state', (st) => this.onRoomState(st));
    s.on('room:left', () => this.toMenu());
    s.on('match:init', (init) => this.onMatchInit(init));
    s.on('session:replaced', () => {
      this.stopGame();
      this.toMenu();
      modal('Session moved', el('p', { text: 'This game was opened in another tab or window, so this one was disconnected.' }));
    });

    this._presence();
    this._arrive();
  }

  /**
   * The page has just opened: back to the lobby or match we were in (a refresh, or a phone that closed the app),
   * and into the lobby of an invite link. Whoever is signed in comes back as that, never as a guest.
   */
  async _arrive() {
    const invite = new URLSearchParams(location.search).get('join')?.toUpperCase().slice(0, 6);
    if (invite) { this.menu.prefillCode(invite); history.replaceState(null, '', location.pathname); }
    const resume = () => {
      const last = SocketClient.stored();
      return this.account.signedIn ? this.goOnline() : last && this.socket.connect(last.username, null).catch(() => this.socket.disconnect(true));
    };
    const signed = this.account.remembered;
    const account = this.account.init().catch((e) => console.warn('[account] init failed', e.message)).then(() => { this.account.onChange(() => this.onAccountChange()); this.onAccountChange(); });
    if (signed) await account;
    const back = resume();
    if (!invite) return;
    await back;
    if (this.menu._name()) this.menu._join(); else askName(this, invite);
  }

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

  /** Signed in and here: connect without a word (if it doesn't work, the next tap on Play says why). */
  async goOnline() {
    if (!this.account.signedIn || !this.account.token || this.socket.socket || document.hidden || !navigator.onLine || Date.now() - (this._tried ?? 0) < 5000) return;
    this._tried = Date.now();
    if (!(await this.waker.wake()) || this.socket.socket || !this.account.signedIn) return;
    try { await this.socket.connect(this.account.username || this.menu._name(), this.account.token); } catch { this.socket.disconnect(false); this.waker.reset(); }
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
    for (const [k, node] of Object.entries(this.screens)) node.hidden = k !== name;
    this.menu.setVisible(name !== 'game', name === 'lobby' ? this.lobby.bg : undefined);
    document.body.classList.toggle('in-game', name === 'game');
    this.cards.place();
    if (name === 'game') return;
    this.audio.music('menu', { fade: 1.6 });
    if (this._ident !== undefined && (name === 'menu' || this.room?.status === 'lobby')) this.onAccountChange(); // (signed in or out during the match)
  }

  // used by Settings → Account
  openAccount() { openAccount(this); }
  openProfile() { openProfile(this); }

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
  }

  /** Connects as the signed-in account, or as a guest with the typed name. Returns false (after a toast) on failure. */
  async connectAs(name) {
    const signed = this.account.signedIn && this.account.token;
    if (!signed && !/^[A-Za-z0-9 _-]{2,16}$/.test(name)) { toast(errorText('invalid_auth'), 'bad'); return false; }
    if (!signed && !isNameAllowed(name)) { toast(errorText('name_not_allowed'), 'bad'); return false; }
    if (!signed) localStorage.setItem('zd.name', name);
    if (this._waking) return false; // already waiting for the server: ignore repeated taps
    const connect = () => this.socket.connect(signed ? this.account.username || name : name, signed ? this.account.token : null);
    for (let attempt = 0; attempt < 2; attempt++) {
      if (!(await this.serverAwake())) return false;
      try {
        await connect();
        return true;
      } catch (e) {
        if (e.message === 'server_unreachable' && attempt === 0) { this.waker.reset(); continue; } // it went back to sleep: wake it again
        toast(errorText(e.message), 'bad');
        return false;
      }
    }
    return false;
  }

  /** Waits (with a visible message) until the game server answers. False, after a toast, if it never does. */
  async serverAwake() {
    if (this.socket.socket?.connected || this.waker.state === 'ready') return true;
    this._waking = true;
    const t = setTimeout(() => toast('Waking up the server — you will join automatically in a moment (up to a minute).', 'info', 8000), 1500);
    const ok = await this.waker.wake();
    clearTimeout(t);
    this._waking = false;
    if (!ok) toast(errorText('server_unreachable'), 'bad');
    return ok;
  }

  /** Signed in or out: the connection follows. Signing in keeps your place in a lobby; a running match is played to its end first. */
  onAccountChange() {
    this.menu.setAccount(this.account);
    const ident = this.account.signedIn ? this.account.username || '?' : '', was = this._ident;
    if (was === ident) { if (ident && this.socket.accessToken) this.socket.accessToken = this.account.token; return; } // (renewed every hour: the next reconnect uses it)
    if (this.game) { if (was !== undefined && ident) toast('Signed in: it counts from the next match on', 'info', 4500); return; } // (see show)
    this._ident = ident;
    this.friends = [];
    this.cards.clear();
    this.menu.setFriendAsks(0);
    if (was !== undefined) {
      const enters = !was && ident;
      this.socket.disconnect(!enters);
      if (this.room && !enters) this.toMenu();
    }
    this._tried = 0;
    this.goOnline();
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
    if (!this.socket.online) {
      const name = this.menu._name();
      if (!needSignIn && !this.account.signedIn && !/^[A-Za-z0-9 _-]{2,16}$/.test(name)) { // viewing the leaderboard needs no name
        if (!(await this.serverAwake())) return { ok: false, error: 'offline' };
        try { await this.socket.connect(`Guest${1000 + Math.floor(Math.random() * 9000)}`, null); } catch { return { ok: false, error: 'offline' }; }
      } else if (!(await this.connectAs(name))) return { ok: false, error: 'offline' };
    }
    return this.socket.request(event, payload);
  }

  async browse(name) {
    if (!(await this.connectAs(name))) return;
    openBrowser({
      fetchRooms: (mode) => this.socket.request('lobby:list', mode ? { mode } : undefined),
      join: (code) => this.joinRoom(code, name),
      level: this.menu.level,
    });
  }

  onRoomState(st) {
    this.room = st;
    if (st.status === 'lobby') {
      if (st.tutorial) return; // the training starts by itself and has no lobby
      if (this.game?.resultsOpen) return; // the scoreboard stays up until the player continues
      this.stopGame();
      this.show('lobby');
      this.lobby.render(st, this.myId ?? this.socket.session?.id);
    }
  }

  onMatchInit(init) {
    if (this.game && this.game.code === init.code) return this.game.resync(init);
    this.stopGame();
    closeModals();
    this.show('game');
    this.game = new Game({ root: this.screens.game, socket: this.socket, init, settings: this.settings, audio: this.audio, owned: () => progress.owned, onLeave: () => this.leave(), onContinue: () => this.afterResults(), onTrained: (play) => this.afterTraining(play), onSkills: (open) => { if (open) this.openSkills(); else this.tree?.close(); } });
    this.game.start();
  }

  /** "Back to Lobby" on the results screen: the room has (or will shortly) return to its lobby state. */
  afterResults() {
    this.stopGame();
    if (this.room?.status === 'lobby') { this.show('lobby'); this.lobby.render(this.room, this.myId ?? this.socket.session?.id); }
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
    this.show('menu');
  }
}

const q = (s) => document.querySelector(s);
window.__zd = new App(); // handy for debugging & e2e tests
window.__zd.show('menu');
registerServiceWorker();
