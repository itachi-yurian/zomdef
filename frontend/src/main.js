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
import { toast, modal, el, errorText } from './ui/dom.js';
import { AccountClient } from './auth/AccountClient.js';
import { openAccount, openProfile, openLeaderboard, openFriends } from './ui/AccountUI.js';
import { openCustomize, loadLook, progress } from './ui/Customize.js';
import { faceOf } from './ui/portrait.js';
import { openChallenges, challengeStore } from './ui/Challenges.js';
import { openSeason, seasonStore } from './ui/Season.js';
import { openClan, clanMessage } from './ui/Clan.js';
import { trainingSeen, markTrainingSeen, offerTraining } from './ui/Tutorial.js';
import { isNameAllowed, lookItem, rankFor, sanitizeLook, WAVE_REWARDS } from '@zd/shared';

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
      onJoin: (code, name) => this.act(name, () => this.socket.request('lobby:join', { code })),
      onBrowse: (name) => this.browse(name),
      onAccount: () => openAccount(this),
      onFriends: () => openFriends(this),
      onLeaderboard: () => openLeaderboard(this),
      onStats: () => openProfile(this),
      onSettings: () => openSettings(this.settings),
      onCustomize: () => this.openCustomize(),
      onChallenges: () => this.openChallenges(),
      onSeason: () => this.openSeason(),
      onClan: () => openClan(this),
    });
    this.menu.setLevel(progress.shownLevel());
    this.menu.setFace(faceOf(loadLook()));
    this.lobby = new Lobby(this.screens.lobby, {
      onReady: (ready) => this.socket.request('lobby:ready', { ready }).then((r) => this.check(r)),
      onStart: () => this.socket.request('lobby:start').then((r) => this.check(r)),
      onMode: (mode) => this.socket.request('lobby:setMode', { mode }).then((r) => this.check(r)),
      onStage: (stage) => this.socket.request('lobby:setStage', { stage }).then((r) => this.check(r)),
      onMap: (theme) => this.socket.request('lobby:setTheme', { theme }).then((r) => this.check(r)),
      onBots: (n, skill) => this.socket.request('lobby:setBots', { n, skill }).then((r) => this.check(r)),
      onLeave: () => this.leave(),
      onFriends: () => openFriends(this),
    });

    const s = this.socket;
    s.progressToken = () => progress.token; // guests: server-signed progress (level + unlocked looks)
    s.challengeToken = () => challengeStore.token; // everyone: server-signed daily / weekly challenge progress
    s.on('status', (st) => this.menu.setStatus(st === 'connected' ? 'Connected to server' : st === 'offline' ? '' : `Server: ${st}…`, st));
    // wake the (free, sleeping) server right away, and say so if it takes a while
    this.waker = new ServerWake();
    this.waker.on((st) => {
      if (this.socket.session || !navigator.onLine) return;
      if (st === 'waking') this.menu.setStatus('Waking up the server… the first game after a quiet spell takes up to a minute', 'connecting');
      else if (st === 'ready') this.menu.setStatus('Server ready', 'connected');
      else if (st === 'failed') this.menu.setStatus('Cannot reach the game server right now', 'offline');
    });
    if (navigator.onLine) this.waker.wake();
    const net = () => { if (!navigator.onLine) this.menu.setStatus('You are offline — online multiplayer needs an internet connection', 'offline'); else if (!this.socket.session) this.menu.setStatus(''); };
    window.addEventListener('offline', net);
    window.addEventListener('online', () => { net(); toast('Back online', 'good'); });
    net();
    s.on('session', (sess) => {
      // A different id after a reconnect means the server dropped us (grace period expired).
      if (this.myId && this.myId !== sess.id && (this.room || this.game)) {
        toast('You were disconnected for too long and removed from the room.', 'warn');
        this.toMenu();
      }
      this.myId = sess.id;
      if (sess.signedIn) { progress.setAccountXp(sess.xp ?? 0); this.menu.setRank(sess.rp ?? 0); this.rp = sess.rp ?? 0; }
      else { progress.setAccountXp(undefined); progress.save(sess.progress, sess.xp ?? 0); this.menu.setRank(null); this.rp = null; }
      this.menu.setLevel(progress.shownLevel());
      this.menu.setBestStage(sess.stage ?? 0);
      progress.setShop(sess.coins, sess.owned);
      this.setSeason(sess.season);
      this.sendLook(loadLook());
      this.socket.request('challenges:get').then((r) => { if (r?.ok) { challengeStore.save(r.token); this.menu.setChallenges(r); } }).catch(() => {});
    });
    s.on('challenges', (c) => { // after a match: new progress, maybe some finished
      challengeStore.save(c.token);
      this.menu.setChallenges(c);
      (c.done ?? []).forEach((d, i) => setTimeout(() => toast(`✅ Challenge done: ${d.text} · +${d.xp} XP`, 'good', 5000, null, 'reward'), 3800 + i * 1400));
    });
    s.on('progress', (p) => this.onProgress(p));
    s.on('xp:bonus', (b) => { // event / clan bonus xp, added by the server at the end of a match
      const what = (b.list ?? []).map((x) => `${x.label} +${x.pct}%`).join(' · ');
      setTimeout(() => toast(`⭐ Bonus +${b.xp} XP: ${what}`, 'good', 5500), 1800);
    });
    s.on('clan:msg', (m) => { if (!clanMessage(m) && !this.game) toast(`[${m.tag}] ${m.name}: ${m.text}`, 'info', 5000, { label: 'Reply', onClick: () => openClan(this) }); });
    s.on('friends:invited', (inv) => {
      if (this.game || this.room?.code === inv.code) return;
      toast(`${inv.from} invited you to their room`, 'info', 12000, { label: 'Join', onClick: async () => {
        if (this.room) await this.socket.request('lobby:leave');
        const r = await this.socket.request('lobby:join', { code: inv.code });
        if (this.check(r) && r.room) this.onRoomState(r.room);
      } });
    });
    s.on('match:rewards', (r) => { // left a ranked match early: say what it cost
      if (!this.game && r?.rank) toast(`Ranked: ${r.rank.delta >= 0 ? '+' : ''}${r.rank.delta} RP · ${r.rank.name}`, r.rank.delta >= 0 ? 'good' : 'bad', 4500);
    });
    s.on('room:state', (st) => this.onRoomState(st));
    s.on('room:left', () => this.toMenu());
    s.on('match:init', (init) => this.onMatchInit(init));
    s.on('session:replaced', () => {
      this.stopGame();
      this.toMenu();
      modal('Session moved', el('p', { text: 'This game was opened in another tab or window, so this one was disconnected.' }));
    });

    this.account.init().then(() => this.onAccountChange()).catch((e) => console.warn('[account] init failed', e.message));

    // Refresh during a match/lobby: resume with the stored token.
    const stored = SocketClient.stored();
    if (stored) this.socket.connect(stored.username, null).catch(() => this.socket.disconnect(true));

    const invite = new URLSearchParams(location.search).get('join');
    if (invite) {
      this.menu.prefillCode(invite.toUpperCase().slice(0, 6));
      history.replaceState(null, '', location.pathname);
      if (this.menu._name()) this.menu._join();
      else toast('Enter your name, then press "Join with Code".', 'info', 5000);
    }
  }

  /** One sound engine for the menu, the lobby and the matches. Files are fetched in the order they are needed. */
  _sound() {
    const weak = graphicsLevel(this.settings) === 'low', phone = !!window.matchMedia?.('(pointer: coarse)').matches;
    this.audio = new AudioEngine(this.settings, { rate: weak ? 22050 : phone ? 32000 : 44100, light: weak }); // (phones: less memory)
    sound.play = (name, o) => this.audio.play(name, o);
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
  sendLook(look) {
    if (!this.socket.socket?.connected) return;
    const { pet, ...rest } = sanitizeLook(look, 999, 999, true);
    this.socket.request('look:set', pet === 'dog' ? rest : { ...rest, pet }); // (the dog is what everyone has anyway)
  }

  openCustomize() { openCustomize({ onChange: (look) => { this.sendLook(look); this.menu.setFace(faceOf(look)); }, onBuy: (id) => this.shopBuy(id), onSeason: () => this.openSeason() }); }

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
    const d = openSeason({ view: seasonStore.view, rp: this.rp ?? null, signedIn: this.account.signedIn, onCustomize: () => this.openCustomize() });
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
    if (p.season && this.game) this.game.onSeason(p.season, p.seasonGot ?? []);
    else for (const r of p.seasonGot ?? []) if (r.item) toast(`🎁 Season step ${r.tier}: ${lookItem(r.item)?.name} is yours!`, 'good', 5000, null, 'reward');
    if (p.coinsGained > 0) setTimeout(() => toast(`🪙 +${p.coinsGained} coins — spend them in Customize`, 'good', 4500, null, 'buy'), 3200);
    this.menu.setLevel(progress.shownLevel());
    if (p.stage !== undefined) {
      const was = this.menu.bestStage;
      this.menu.setBestStage(p.stage);
      if (p.stage > was) setTimeout(() => toast(`🏁 Wave ${p.stage} unlocked — you can start there next time`, 'good', 5000, null, 'reward'), 1200);
    }
    const fromWave = WAVE_REWARDS.filter((r) => p.unlocked?.some((u) => u.id === r.id && u.kind === r.kind));
    if (p.level > before) {
      const names = p.unlocked?.filter((u) => !fromWave.some((r) => r.id === u.id && r.kind === u.kind)).map((u) => u.name) ?? [];
      toast(`Level ${p.level}!${names.length ? ` Unlocked: ${names.join(', ')} — open Customize.` : ''}`, 'good', 6000, null, 'reward');
    }
    if (fromWave.length) setTimeout(() => toast(`🏆 Wave reward: ${fromWave.map((r) => r.name).join(', ')} — open Customize.`, 'good', 6500, null, 'reward'), 2600);
  }

  show(name) {
    for (const [k, node] of Object.entries(this.screens)) node.hidden = k !== name;
    this.menu.setVisible(name !== 'game', name === 'lobby' ? this.lobby.bg : undefined);
    document.body.classList.toggle('in-game', name === 'game');
    if (name !== 'game') this.audio.music('menu', { fade: 1.6 });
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

  onAccountChange() {
    this.menu.setAccount(this.account);
    const ident = this.account.signedIn ? this.account.username : '';
    if (this._ident !== undefined && this._ident !== ident) this.socket.disconnect(true); // identity changed (guest <-> account): drop the old session
    this._ident = ident;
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
    if (!this.socket.session) {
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
      join: (code) => this.act(name, () => this.socket.request('lobby:join', { code })),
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
    this.show('game');
    this.game = new Game({ root: this.screens.game, socket: this.socket, init, settings: this.settings, audio: this.audio, onLeave: () => this.leave(), onContinue: () => this.afterResults(), onTrained: (play) => this.afterTraining(play) });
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
    await this.socket.request('lobby:leave');
    this.toMenu();
  }

  toMenu() {
    this.stopGame();
    this.room = null;
    this.show('menu');
  }
}

const q = (s) => document.querySelector(s);
window.__zd = new App(); // handy for debugging & e2e tests
window.__zd.show('menu');
registerServiceWorker();
