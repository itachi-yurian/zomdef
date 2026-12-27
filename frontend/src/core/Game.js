import { rankBadge } from '../ui/AccountUI.js';
import logoUrl from '../assets/art/logo.webp';
import {
  BOSS_VARIANTS, EVENTS, isBossWave, isBigBossWave, generateMap, mapChecksum, TICK_MS, RULES, WEAPON_ORDER, WEAPONS, RES, QUICK_CHAT, isEmojiChat,
  VEHICLES, VEHICLE_ORDER, BOMB, DASH, EMOTE_ENDS, ZOMBIES, ZOMBIE_BY_ID, COMPASS, COMPASS_SHORT, WAVE_ORDER, bossVariantFor, CHILL, THEMES, createRng, randomBody, hasClasses, isEven, starPrice,
} from '@zd/shared';
import { canPay } from '../ui/format.js';
import { getAssets } from './AssetManager.js';
import { Camera } from './Camera.js';
import { Renderer } from './Renderer.js';
import { InputManager } from './InputManager.js';
import { Effects } from './Effects.js';
import { MatchFx } from './MatchFx.js';
import { Companions } from './Companions.js';
import { Emotes } from './Emotes.js';
import { Heli } from './Heli.js';
import { Trading } from './Trading.js';
import { Throwing } from './Throwing.js';
import { BuildMode, TO_BUILD } from './BuildMode.js';
import { Stays } from './Stays.js';
import { MatchAudio } from './audio/MatchAudio.js';
import { LocalCombat } from '../systems/LocalCombat.js';
import { Interpolation, rideAlong } from '../multiplayer/Interpolation.js';
import { Prediction } from '../multiplayer/Prediction.js';
import { ClientPlayer } from '../entities/Player.js';
import { ClientWorld, REASON_TEXT } from '../systems/ClientWorld.js';
import { HUD } from '../ui/HUD.js';
import { BuildMenu, InspectPanel } from '../ui/BuildingMenu.js';
import { BuildBar } from '../ui/BuildBar.js';
import { InventoryUI } from '../ui/InventoryUI.js';
import { TradeView } from '../ui/TradeView.js';
import { showResults } from '../ui/ResultsScreen.js';
import { BLOCKED_NAME } from '../ui/People.js';
import { seasonGain } from '../ui/Season.js';
import { levelGain, levelGives } from '../ui/Levels.js';
import { showTrained } from '../ui/Tutorial.js';
import { chatOffText, clearNotes, hush, note, toast } from '../ui/dom.js';
import { MAP_SIGNS } from '../ui/icons.js';
import { flip, graphicsLevel, lowerAutoQuality, sharpness } from '../ui/Settings.js';
import { LIFT } from './art/looks.js';

const WEAPON_KEYS = ['Digit1', 'Digit2', 'Digit3', 'Digit4', 'Digit5', 'Digit6', 'Digit7', 'Digit8', 'Digit9', 'Digit0'];
const CHAT_LOG_SECONDS = 300; // chat lines stay on the side of the screen for 5 minutes, fading out at the end

/**
 * One match on the client: render loop, input sampling at the server tick rate, client-side
 * prediction for the local player, interpolation for everyone/everything else, and the
 * reliable event stream (buildings, resource nodes, effects, waves). The server decides everything;
 * this class only displays state and sends intent. How events look and sound is up to MatchFx and MatchAudio.
 */
export class Game {
  constructor({ root, socket, init, settings, audio, owned = () => [], onLeave, onContinue, onTrained, onSkills, onPlayers, person, blocked = new Set() }) {
    this.root = root;
    this.socket = socket;
    this.settings = settings;
    this.init = init;
    this.code = init.code;
    this.mode = init.mode;
    this.even = isEven(init.mode, init.ranked); // a level alone makes nobody stronger here
    this.me = init.you;
    this.owned = owned; // the looks and emotes you bought or were given
    this.onLeave = onLeave;
    this.onContinue = onContinue;
    this.onTrained = onTrained;
    this.onSkills = onSkills; // (true: show the skill tree, false: away with it)
    this.person = person; // makes a button of somebody's name (report them, block them)
    this.blocked = blocked; // the ids of whom you have blocked
    this.myTeam = init.players.find((p) => p.id === this.me)?.team;

    // The world is rebuilt locally from the seed; the checksum proves it matches the server's.
    this.map = generateMap(init.seed, init.mode, init.theme, !!init.big);
    this.modeInfo = null; // per-mode HUD info from the server (snap.m): bomb rounds, brawl scores
    this.teams = init.teams ?? null;
    if (mapChecksum(this.map) !== init.checksum) console.warn('[game] map checksum mismatch: client/server worlds differ');
    this.cw = new ClientWorld(this.map);
    this.cw.applyInit(init);
    this.cw.noLoot = init.mode === 'bomb';
    this._setupZones(init);

    const assets = getAssets();
    this.assets = assets;
    this.canvas = root.querySelector('#game-canvas');
    this.renderer = new Renderer(this.canvas, assets, this.map);
    this.camera = new Camera(this.map.size);
    this.effects = new Effects();
    this.effects.onSplat = (x, y, color, size, a) => this.renderer.addSplat(x, y, color, size, a);
    this.audio = new MatchAudio(audio, this);

    this.actions = {
      setWeapon: (id) => this.setWeapon(id),
      spectate: (dir) => this.spectate(dir),
      reload: () => this.reload(),
      toggleBuild: () => this.toggleBuild(),
      openInventory: () => this.toggleInventory(),
      setHeld: (k, v) => { this.btn[k] = v; },
      setAimStick: (a) => { this.input.aimStick = a; },
      chat: (i) => this.chat(i),
      say: (text) => this.say(text),
      skills: () => this.openSkills(),
      players: () => onPlayers?.(),
      startWave: () => this.startWave(),
      ride: () => this.ride(),
      cure: () => this.cure(),
      dash: () => this.dash(),
      emote: (id) => this.emotes.play(id),
      emotes: () => [this.entities.get(this.me), this.you?.level ?? 1, this.owned()],
      moveDown: (by) => this.moveDown(by),
      movePull: (dx, dy) => this.throwing.pull(dx, dy),
      moveUp: (go) => this.moveUp(go),
      moveKey: () => { if (this.moveDown('button')) this.moveUp(true); },
    };
    this.btn = { fire: false, use: false };
    this.hud = new HUD(root, { map: this.map, settings, onLeave, init, actions: this.actions, audio: this.audio });
    this.building = new BuildMode(this); // putting up walls and turrets
    this.buildMenu = new BuildMenu(this.hud.layer, { onPick: (t) => this.building.open(t), assets });
    this.buildBar = new BuildBar(this.hud, this.building, { assets, onAll: () => this.buildMenu.show(), onAssist: () => flip(settings, 'buildAssist') });
    this.inspect = new InspectPanel(this.hud.layer, { onAction: (kind, id) => this.manage(kind, id), assets });
    this.trading = new Trading(this, { open: () => this.openTrade(), done: () => { if (this.inventory.tab === 'trade') this.inventory.hide(); } });
    this.inventory = new InventoryUI(this.hud.layer, {
      onEquip: (id) => this.setWeapon(id), onBuy: (what, item) => this.buy(what, item), onStar: init.stars ? (id) => this.act({ t: 'star', w: id }) : null, // (what you see and hear of it: MatchFx, 'star')
      onBag: () => this.act({ t: 'bag' }).then((r) => { if (r.ok) { toast(`Bag upgraded — level ${r.lv}`, 'good', 1800, null, null); } }),
      onVehicle: (item) => this.act({ t: 'vehicle', what: 'buy', item }).then((r) => { if (r.ok) { toast(`${VEHICLES[item].name} built!`, 'good', 2200, null, null); } }),
      onRide: () => this.ride(),
      onCure: () => this.cure(),
      mods: () => this.lc.mods,
      mode: init.mode,
      trade: new TradeView(this.trading),
    });
    this.hud.windows(this.buildMenu.sheet, this.inspect.node, this.inventory.sheet);

    this.interp = new Interpolation();
    this.input = new InputManager(this.canvas, {
      joystickEl: root.querySelector('#joystick'),
      knobEl: root.querySelector('#joystick .knob'),
      onZoom: (f) => this.camera.setZoom(this.camera.zoom * f),
      onEscape: () => this.escape(),
      onKey: (code) => this.onKey(code),
      onKeyUp: (code) => { if (code === 'KeyF' && this.throwing.by === 'key') this.moveUp(true); else if (code === 'Space' || code === 'KeyZ') this.building.press(null, false); },
      onBlur: () => { this.throwing.cancel(); this.building.finger = null; this.building.press(null, false); },
      walks: (x, y) => this.building.walks(x, y),
      onPointer: (type, p) => this.onPointer(type, p),
      onTap: (x, y) => this.onTap(x, y),
      onTouchMode: (v) => { root.classList.toggle('touch', v); this.hud?.layout(); },
      settings,
    });

    this.entities = new Map(); // id -> ClientPlayer
    this.people = new Map(); // id -> {id, name, lv}: every other person who is in this match, or was
    init.players.forEach((p, i) => this._join(p, i));
    this.humanRows = new Map(); // survivors (interpolated rows)
    this.humanEnts = new Map(); // id -> ClientPlayer used to draw them
    this.humans = [];
    this.chatLog = []; // {id, name, text, at, color}
    this.sampled = new Map();
    this.zombies = new Map();
    this.projectiles = new Map();
    this.rv = new Map();
    this.drawPlayers = [];
    this.you = init.youState ?? null;
    this._youT = 0; // when that came
    this.wave = null;
    this.prediction = null; // created at the first snapshot (needs the spawn position)
    this.resumeSeq = init.resumeSeq ?? 0;
    this.mv = { mx: 0, my: 0 };
    this.localAim = 0;
    this.selected = null;
    this.ended = false;
    this.resultsOpen = false;
    this.acc = 0;
    this.last = 0;
    this.time = 0;
    this.running = false;
    this.fps = 0;
    this._frames = 0;
    this._fpsT = 0;
    this._lastErr = 0;
    this._coarse = window.matchMedia?.('(pointer: coarse)').matches ?? false;
    if (this._coarse) this.input.setTouchMode(true); else this.input.refreshStick();
    this.night = 0; // 0 day … 1 night: night falls while a wave attacks (cosmetic only)
    this.lc = new LocalCombat(this); // your own shots and swings, shown without waiting for the server
    if (this.you) this.lc.sync(this.you);
    this._dashReq = 0; // input steps left that carry the dash flag
    this._calm = !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    this.fx = new MatchFx(this); // what everything that happens looks, sounds and feels like
    this.throwing = new Throwing(this); // the skill bomb, while you aim it
    this._assist = null; // whom the aim assist aims at
    this._assistT = -9;
    this.mates = new Companions(this); // pets, and the loot they fetch
    this.stays = new Stays(this); // healing circles and mini turrets
    this.emotes = new Emotes(this); // who waves or dances
    this.heli = new Heli(this); // the helicopter, and the gas around its landing place
    this.rescued = false; // it has got you
    this.scene = { foe: (p) => this._hostile(p), teams: this.pvp, look: this.fx.look, mates: this.mates, stays: this.stays, heli: this.heli, humans: this.humans, world: this.cw, players: this.drawPlayers, zombies: this.zombies, projectiles: this.projectiles, tracers: this.lc.tracers, effects: this.effects, preview: null, selected: null, localId: this.me, time: 0, showGrid: false };

    this.offs = [
      socket.on('match:snapshot', (s) => this.onSnapshot(s)),
      socket.on('match:events', (evs) => this.onEvents(evs)),
      socket.on('match:you', (y) => { this.you = y; this._youT = this.time; this.lc.sync(y); }),
      socket.on('match:searched', ({ id, t }) => this.cw.markSearched(id, t)),
      socket.on('match:notice', (n) => this.onNotice(n)),
      socket.on('match:trade', (m) => this.trading.heard(m)),
      socket.on('match:end', (r) => this.onEnd(r)),
      socket.on('match:rescued', (r) => this.onRescued(r)),
      socket.on('match:rewards', (r) => this.onRewards(r)),
      socket.on('match:playerLeft', ({ id }) => { if (id === this.me) return; this.entities.delete(id); this.sampled.delete(id); }),
      socket.on('room:state', (st) => this.hud.setRoom(st)),
    ];
    this._onResize = () => this.resize();
    window.addEventListener('resize', this._onResize);
    window.addEventListener('orientationchange', this._onResize);
    window.visualViewport?.addEventListener('resize', this._onResize);
    this._onSettings = () => { this.applyGraphics(); this.input.refreshStick(); };
    window.addEventListener('zd:settings', this._onSettings);
    this.applyGraphics();
    this._portraitTip();
  }

  /** In competitive mode every other player's spawn zone is protected: mirror the server's rule in the preview. */
  _setupZones(init) {
    if (init.mode !== 'competitive') return;
    const zones = new Map();
    init.players.forEach((p, i) => zones.set(p.id, this.map.spawnZones[i % this.map.spawnZones.length]));
    this.cw.zoneRestriction = (x0, y0, x1, y1) => {
      for (const [owner, z] of zones) {
        if (owner === this.me) continue;
        const nx = Math.max(x0, Math.min(z.x, x1)), ny = Math.max(y0, Math.min(z.y, y1));
        if (Math.hypot(nx - z.x, ny - z.y) < z.radius) return 'protected_spawn_zone';
      }
      return null;
    };
  }

  /** Called when the server re-sends match:init (reconnect / refresh). */
  resync(init) {
    this.init = init;
    this.me = init.you;
    this.resumeSeq = init.resumeSeq ?? 0;
    this.interp.reset();
    this.prediction = null; // rebuilt from the next authoritative snapshot
    this.cw.applyInit(init);
    this.you = init.youState ?? this.you;
    this._youT = this.time;
    if (this.you) this.lc.sync(this.you);
    this.zombies.clear(); this.projectiles.clear(); this.lc.tracers.length = 0; this.lc.due.length = 0;
    this.mates.fill(init.drops);
    this.stays.fill(init.stays);
    for (const p of init.players) if (!this.entities.has(p.id)) this._join(p, this.entities.size);
    this.emotes.fill(init.emotes);
    this.heli.fill(init.heli);
    this.trading.fill(init.trade);
  }

  /** Somebody plays in this match. */
  _join(p, i) {
    const e = new ClientPlayer(p, i);
    this.entities.set(p.id, e);
    if (p.id !== this.me && !p.bot) this.people.set(p.id, { id: p.id, name: p.name, lv: p.lv });
    e.known = { name: e.name, tag: e.tag };
    this._mask(e);
  }

  /** Whom you have blocked has no name here. */
  _mask(e) { const no = this.blocked.has(e.id); e.name = no ? BLOCKED_NAME : e.known.name; e.tag = no ? null : e.known.tag; }

  /** You have blocked somebody (or not any more): `ids` is everybody you have blocked. What they have said goes, too. */
  hide(ids) {
    this.blocked = ids;
    for (const e of this.entities.values()) if (e.known) { this._mask(e); if (ids.has(e.id)) e.chat = null; }
    this.chatLog = this.chatLog.filter((m) => !ids.has(m.id));
    this.hud.renderChatLog?.(this.chatLog, this.time, CHAT_LOG_SECONDS);
    if (this.resultsOpen) this._card();
  }

  /** The other people of this match, those who have left it last. */
  met() { return [...this.people.values()].map((p) => ({ ...p, lv: this.entities.get(p.id)?.lv || p.lv, gone: !this.entities.has(p.id) })).sort((a, b) => a.gone - b.gone); }

  start() {
    this.running = true;
    this._prepare();
    const ev = this.init.special && EVENTS[this.init.special.id];
    if (ev && !this._evShown) { this._evShown = true; setTimeout(() => this.running && toast(`${ev.name}: ${ev.desc}`, 'good', 5000), 2200); }
    this.last = performance.now();
    const loop = (now) => {
      if (!this.running) return;
      this.frame(now);
      this._raf = requestAnimationFrame(loop);
    };
    this._raf = requestAnimationFrame(loop);
  }

  /**
   * The match runs right away, but until its sprites are there and the ground in view is painted a
   * curtain covers it. Usually that is a blink: the menu has fetched the art ahead of time.
   */
  async _prepare() {
    const bank = this.assets.bank, need = this.assets.essentials(this.init.mode, this.map.theme), t0 = performance.now();
    const bar = document.createElement('i'), curtain = document.createElement('div');
    curtain.className = 'curtain';
    curtain.setAttribute('role', 'status');
    const world = THEMES[this.map.theme], [lit, dark] = this.renderer.style.curtain;
    curtain.style.setProperty('--curtain-in', lit); curtain.style.setProperty('--curtain-out', dark);
    curtain.innerHTML = `<img src="${logoUrl}" alt="" width="1116" height="653"><b>${world.name}</b><p>${world.text}</p><div class="bar" aria-label="Loading"></div>`;
    curtain.lastChild.append(bar);
    this.root.append(curtain);
    this.curtain = curtain;
    const limit = new Promise((r) => { setTimeout(r, 25000); }); // on a very slow line: play while the rest arrives
    await Promise.race([limit, bank.load(need, 0, (n, all) => { bar.style.width = `${(n / all) * 100}%`; })]);
    while (this.running && performance.now() - t0 < 30000 && !(this.prediction && this.renderer.settled(this.camera))) await new Promise((r) => { setTimeout(r, 40); });
    curtain.classList.add('open');
    setTimeout(() => curtain.remove(), 450);
    if (this.running && !this.init.tutorial) toast(`${MAP_SIGNS[world.id]} ${world.name}`, 'info', 2600, null, null);
    setTimeout(() => this._firstSteps(), 7000);
    if (this.running) for (const n of this.assets.extras(this.map)) bank.get(n, 5);
  }

  /** Fetch the sprites of the zombies in the coming wave (and of the one after a boss) before they show up. */
  _expect(w) {
    if (this._expected === w.n * 2 + w.ph || !w.c) return;
    this._expected = w.n * 2 + w.ph;
    WAVE_ORDER.forEach((t, i) => { if (w.c[i] > 0) this.assets.expect(ZOMBIE_BY_ID.indexOf(t)); });
    if (w.boss) this.assets.expectBoss(bossVariantFor(w.n));
  }

  stop() {
    this.running = false;
    cancelAnimationFrame(this._raf);
    this.curtain?.remove();
    this.offs.forEach((off) => off());
    this.input.destroy();
    this.audio.destroy();
    this.trading.fill(false);
    this.hud.destroy();
    this.root.querySelector('.results')?.remove();
    window.removeEventListener('resize', this._onResize);
    window.removeEventListener('orientationchange', this._onResize);
    window.visualViewport?.removeEventListener('resize', this._onResize);
    window.removeEventListener('zd:settings', this._onSettings);
    this.root.classList.remove('touch');
  }

  /** Graphics quality is purely cosmetic: resolution, particles and shadows. The simulation is untouched. */
  applyGraphics() {
    const q = graphicsLevel(this.settings);
    this.renderer.quality = q;
    this.renderer.maxDpr = sharpness(this.settings);
    // the Effects/Shadows switches can turn these off at any quality; Low always turns them off
    this.effects.setQuality(q, this.settings.particles !== false);
    this.renderer.shadows = q !== 'low' && this.settings.shadows !== false;
    this.resize();
  }

  _portraitTip() {
    if (!this._coarse || sessionStorage.getItem('zd.tip.landscape')) return;
    if (window.innerHeight > window.innerWidth * 1.2) {
      sessionStorage.setItem('zd.tip.landscape', '1');
      // only while this match is still on screen (a match can end within the delay)
      setTimeout(() => { if (this.running && !this.ended && !this.init.tutorial) toast('Tip: turn your phone sideways for a wider view.', 'info', 4000); }, 1200);
    }
  }

  resize() {
    const w = window.innerWidth, h = window.innerHeight;
    this.camera.resize(w, h);
    this.renderer.resize(w, h);
    this.hud?.layout();
  }

  // ---- network input -----------------------------------------------------------------------
  onSnapshot(s) {
    const now = performance.now();
    this.interp.push(s, now);
    if (s.w) { this.wave = s.w; this._waveIntel(s.w); this._expect(s.w); if (s.w.hd) this.building.horde = s.w.hd; }
    this.modeInfo = s.m ?? null;
    this.heli.getIn = (s.gi ?? 0) / 100;
    this.rv.clear();
    if (s.rv) for (const [id, v] of s.rv) this.rv.set(id, v / 100);
    const row = this.interp.latest?.get(this.me);
    if (!row) return;
    if (!this.prediction) {
      this.prediction = new Prediction(this.cw.move, row[1], row[2], this.resumeSeq);
      this.camera.snapNext = true;
    } else if (row[5] & 256) { // sitting in someone's vehicle: the server moves us, so follow it exactly
      this.prediction.reset(row[1], row[2]);
    } else {
      this.prediction.reconcile(row[1], row[2], s.a[this.me] ?? -1);
    }
  }

  onEvents(evs) {
    if (this.resultsOpen && !this.ended) hush(() => this._events(evs)); else this._events(evs); // (you are out and read what it brought you: the match goes on quietly)
  }

  _events(evs) {
    const cw = this.cw;
    for (const e of evs) {
      switch (e.k) {
        case 'b+': cw.addBuilding(e.b); break;
        case 'b~': { const b = cw.buildings.get(e.id); if (b) this.fx.building(b, e); cw.updateBuilding(e); break; }
        case 'b-':
          if (this.selected?.id === e.id) this.deselect();
          cw.removeBuilding(e.id);
          break;
        case 'n': { const o = cw.objects.get(e.id); if (o) this.fx.node(o, e.hp); cw.setNode(e.id, e.hp); break; }
        case 'wave':
          if (e.team === this.myTeam) {
            const side = (o) => COMPASS_SHORT[COMPASS.indexOf(o.dir)] ?? o.dir;
            const from = [e.horde && `horde from ${side(e.horde)}`, e.raid && `${e.raid.n} raiders from ${side(e.raid)}`].filter(Boolean);
            this.hud.flash(`${e.boss ? '⚠ Boss wave' : '🧟 Wave'} ${e.n}${from.length ? `: ${from.join(', ')}` : ' is here!'}`, e.boss || from.length ? 'bad' : 'warn', from.length ? 5000 : 3000);
            this.fx.waveStarts(!!e.boss, !!e.boss && isBigBossWave(e.n));
            const mk = [];
            if (e.horde) mk.push({ x: e.horde.x, y: e.horde.y, kind: 'horde', until: this.time + 45 });
            if (e.raid) mk.push({ x: e.raid.x, y: e.raid.y, kind: 'raid', until: this.time + 45 });
            this.hud.markers = [...(this.hud.markers ?? []).filter((m) => m.kind === 'surv'), ...mk];
          }
          break;
        case 'clear':
          if (e.team === this.myTeam) {
            this.hud.flash(`✅ Wave ${e.n} cleared! Loot and build`, 'good', 3500);
            this.fx.waveCleared(isBossWave(e.n, EVENTS[this.init.special?.id]?.bossEvery));
            this.heli.cleared(e.n);
          }
          break;
        case 'surv':
          if (e.team === this.myTeam) {
            this.hud.markers = [...(this.hud.markers ?? []), { x: e.x, y: e.y, kind: 'surv', id: e.id, until: this.time + 600 }];
            toast('🆘 A survivor needs help! Look at the map', 'warn', 5000, null, 'found');
          }
          break;
        case 'hjoin': {
          const who = e.by === this.me ? 'You' : this.entities.get(e.by)?.name ?? 'A teammate';
          toast(`🤝 ${who} rescued a survivor!`, 'good', 3000);
          this.hud.markers = (this.hud.markers ?? []).filter((m) => m.id !== e.id);
          break;
        }
        case 'hx': toast('A survivor was killed', 'bad', 2200); this.hud.markers = (this.hud.markers ?? []).filter((m) => m.id !== e.id); break;
        case 'say': this.onSay(e); break;
        case 'strag':
          if (e.team === this.myTeam) toast(`🎯 ${e.n === 1 ? 'Last zombie' : `Last ${e.n} zombies`}: follow the red arrow`, 'warn', 3500);
          break;
        case 'elim': {
          const name = this.entities.get(e.id)?.name ?? 'A player';
          toast(e.id === this.me ? 'You were eliminated!' : `${name} was eliminated`, e.id === this.me ? 'bad' : 'warn');
          break;
        }
        case 'chat': this.onChat(e); break;
        case 'fx': this.onFx(e); break;
        case 'drop': this.mates.drop(e); break;
        case 'dropx': this.mates.gone(e); break;
        case 'petgo': this.mates.go(e); break;
        case 'stay': this.stays.add(e.s); break;
        case 'stayx': this.stays.end(e.id); break;
        case 'heli': this.heli.called(e.at); break;
        case 'rescued': this.heli.got(e.id); break;
        case 'emote': this.emotes.heard(e); break;
        case 'tut': this.hud.coach?.cheer(e.s); this.cancelBuild(); break; // (it stands: back to your weapons)
        case 'turned': {
          const mine = e.id === this.me, name = this.entities.get(e.id)?.name ?? 'A player';
          if (mine) { this.hud.flash('🧟 You turned! Hunt the survivors', 'bad', 4000); this.cancelBuild(); this.buildMenu.hide(); }
          else toast(`🧟 ${name} turned into a zombie!`, 'bad', 3500);
          break;
        }
        case 'cured': {
          const name = this.entities.get(e.id)?.name ?? 'A player';
          if (e.id === this.me) toast('🧍 You are human again', 'good', 3000);
          else toast(`🧍 ${name} is human again`, 'info', 2500);
          break;
        }
        case 'round': this.hud.flash(`Round ${e.n} — ${e.s[0]} : ${e.s[1]}`, 'warn', 2400); this.audio.jingle('j_round', 'versus'); break;
        case 'roundEnd': {
          const mine = e.w === this.myTeam;
          const why = { exploded: 'The bomb exploded', defused: 'The bomb was defused', eliminated: 'Team eliminated', time: 'Time ran out' }[e.why] ?? '';
          this.hud.flash(`${mine ? 'Round won!' : 'Round lost'}${why ? ` — ${why}` : ''}`, mine ? 'good' : 'bad', 3200);
          this.audio.jingle(mine ? 'j_roundwon' : 'j_roundlost', null, 3.4);
          break;
        }
        case 'bomb':
          if (e.s === 'planted') this.hud.flash(`💣 Bomb planted at site ${e.site}!`, 'bad', 3000);
          else if (e.s === 'dropped' && this.myTeam === 't') toast('💣 The bomb was dropped — pick it up!', 'warn', 2500);
          else if (e.s === 'taken' && e.id === this.me) toast('💣 You have the bomb — plant it at site A or B', 'good', 3000);
          break;
        case 'home_lost':
          if (e.id === this.myTeam) this.hud.flash('💔 Your crystal was destroyed!', 'bad', 3500);
          else toast(`💔 ${this.entities.get(e.id)?.name ?? 'A player'} lost their crystal`, 'warn', 3000);
          break;
        default: break; // 'zx' (zombie removed): snapshots already drop them
      }
    }
    this.fx.batchEnd();
  }

  /** Quick chat: a speech bubble over the sender, plus a toast if they are off screen. */
  onChat(e) {
    const p = this.entities.get(e.p), text = QUICK_CHAT[e.i];
    if (!p || !text || this.blocked.has(p.id)) return;
    p.chat = { text, until: this.time + 3.2, emoji: isEmojiChat(e.i) };
    this._log(p, text);
    this.audio.play('chat', { vol: 0.7 });
  }

  /** Typed chat: bubble over the sender and a line in the chat log. */
  onSay(e) {
    const p = this.entities.get(e.p);
    if (!p || this.blocked.has(p.id)) return;
    p.chat = { text: e.text, until: this.time + 5, dur: 5, emoji: false };
    this._log(p, e.text);
    this.audio.play('chat', { vol: 0.7 });
  }

  _log(p, text) {
    this.chatLog.push({ id: p.id, name: p.name, text, at: this.time, color: p.color, me: p.id === this.me });
    if (this.chatLog.length > 30) this.chatLog.shift();
    this.hud.renderChatLog?.(this.chatLog, this.time, CHAT_LOG_SECONDS);
  }

  async say(text) {
    const t = String(text ?? '').trim().slice(0, 80);
    if (!t) return false;
    const res = await this.socket.request('game:say', { text: t });
    if (!res?.ok) {
      if (res?.error === 'chat_off') toast(chatOffText(res.until), 'warn', 5000);
      else toast(res?.error === 'too_fast' ? 'Slow down a little' : "Couldn't send that", 'info', 1400);
      return false;
    }
    return true;
  }

  onNotice(n) {
    if (n.k === 'tut_up') this.hud.flash('That was close! Keep your distance and shoot', 'warn', 3000);
    else if (n.k === 'bag_full') toast(`🎒 Bag full: no room for more ${n.res}`, 'warn', 3000);
    else if (n.k === 'infected') {
      this.hud.flash(n.have ? `🦠 Infected! Use an antidote within ${n.t}s` : `🦠 Infected! Find an antidote in ${n.t}s (houses, wrecks)`, 'bad', 5000);
      this.audio.play('bitten');
    } else if (n.k === 'vehicle_broken') { toast('💥 Vehicle broken! Park it and it repairs itself', 'bad', 3500, null, null); this.audio.play('car_break'); }
    else if (n.k === 'boss') note(`${n.kill ? '👑 Boss kill!' : '🤝 Boss assist!'}${n.xp ? ` +${n.xp} XP` : ''}`, { kind: 'good', ms: 5000 }); // (you hear it fall)
  }

  /** Get on / off your vehicle. */
  ride() {
    if (!this.alive) return;
    const v = this.you?.veh;
    if (!v?.seat && !v?.ride && !(v && Object.keys(v.own).length) && !this._driverNear()) { toast('Build a motorcycle or car at a Crafting Station first', 'info', 2400); return; }
    this.cancelBuild();
    this.act({ t: 'vehicle', what: 'ride' });
  }

  /** A teammate driving right next to us with a free seat (the server makes the real check). */
  _driverNear() {
    const me = this.entities.get(this.me);
    if (!me) return null;
    for (const p of this.drawPlayers) {
      if (p.id === this.me || !p.vehicle || p.seated || p.zombie || p.state !== 0) continue;
      if (p.team !== this.myTeam) continue; // teammates only
      if (Math.hypot(p.x - me.x, p.y - me.y) < 70) return p;
    }
    return null;
  }

  cure() {
    if (!this.you?.inf) { toast(REASON_TEXT.not_infected, 'info', 1600); return; }
    this.act({ t: 'cure' }).then((r) => { if (r.ok) { toast('💉 Cured!', 'good', 1800, null, null); this.audio.play('drink'); } });
  }

  async chat(i) {
    const res = await this.socket.request('game:chat', { i });
    if (!res?.ok && res?.error === 'too_fast') toast('Slow down a little', 'info', 1200);
  }

  /** "Start now", or take it back while the others still think about it. */
  async startWave() {
    if (!this.wave?.go || this.you?.st === 3) return;
    const r = await this.act({ t: 'start', on: !this.wave.go[2] }, { silent: true });
    if (r?.ok) this.audio.play('ready');
  }

  /** K, the button with the tree on it, or the menu: your skill tree, in matches where it counts. */
  openSkills() {
    if (this.ended) return;
    if (this.you?.sk) this.onSkills?.(true);
    else if (!hasClasses(this.mode)) note('No classes and skills in Bomb', { ms: 2600 });
  }

  // Your own attacks are shown the moment you make them; the server confirms or corrects (see LocalCombat).
  localShot(id, aim) { this.fx.shot(id, aim); }
  localSwing(aim) { this.fx.swing(aim); }
  tracerHit(t, target) { this.fx.bullet(t, target); }

  /** Dash (Shift / the Dash button): the next few input steps carry the request; the server dashes once. */
  dash() {
    if (!this.alive || this.ended || this.build) return;
    this._dashReq = 3;
  }

  /** Your class's special move: seconds until it is ready again, and seconds it still works (counted down here between two messages). */
  get moveCd() { return Math.max(0, (this.you?.cls?.cd ?? 0) - (this.time - this._youT)); }
  get moveOn() { return Math.max(0, (this.you?.cls?.on ?? 0) - (this.time - this._youT)); }

  /**
   * F, or the button with your class's sign, goes down. Most moves happen at once; a bomb is aimed first.
   * @param {'key' | 'button'} by
   * @returns {boolean} you are aiming now: `moveUp` throws it
   */
  moveDown(by) {
    if (!this.throwing.able || this.moveCd > 0 || this._moveAsked || !this.alive || this.ended || this.you.veh?.ride) { this.special(); return false; }
    this.throwing.begin(by);
    return this.throwing.aiming;
  }

  moveUp(go = true) { if (go) this.throwing.release(); else this.throwing.cancel(); }

  /** Your special move. `at`: {a, d}, for what is thrown (see Throwing). */
  special(at) {
    if (!this.you?.cls || !this.alive || this.ended || this._moveAsked) return;
    if (this.moveCd > 0) { this.audio.play('empty', { vol: 0.7 }); this.hud.notReady(); return; }
    this._moveAsked = true; // one press, one move
    this.act({ t: 'special', ...at }).finally(() => { this._moveAsked = false; });
  }

  /** A heads-up when the build phase starts and the next wave brings a horde or raiders. */
  _waveIntel(w) {
    if (w.ph !== 0 || (!w.hd && !w.rd) || this._intelFor === w.n) return;
    this._intelFor = w.n;
    const parts = [];
    if (w.hd) parts.push(`horde from ${COMPASS_SHORT[w.hd[2]]}`);
    if (w.rd) parts.push(`${w.rd[3]} raiders from ${COMPASS_SHORT[w.rd[2]]}`);
    setTimeout(() => this.running && toast(`🛡 Next wave: ${parts.join(', ')}`, 'info', 5000), 3800);
  }

  /** How something works, the first few times it happens to somebody (counted on this device), and at most once in a while. */
  _hint(id, text, kind, times = 3) {
    if (this.time < (this._hintAt?.[id] ?? 0)) return;
    (this._hintAt ??= {})[id] = this.time + 20;
    const key = `zd.hint.${id}`, n = Number(localStorage.getItem(key)) || 0;
    if (n >= times) return;
    localStorage.setItem(key, String(n + 1));
    this.hud.flash(text, kind, 3600);
  }

  /** Click: nothing left for the gun in your hand. Where there is more. */
  noAmmo() {
    this.audio.play('empty');
    if (this.init.mode === 'bomb' || this.you?.zombie) return;
    this._hint('no_ammo', this.nearCrafting() ? '🎒 No ammo left! Buy more: Bag, then Shop' : '🎒 No ammo left! Look in crates, or buy it at a Crafting Station', 'warn', 5);
  }

  /** The first matches: what to do with the time before the zombies come. */
  _firstSteps() {
    if (!this.running || this.ended || this.init.tutorial || !this.alive || this.wave?.ph !== 0 || this.building.used) return;
    for (const b of this.cw.buildings.values()) if (b.team === this.myTeam && b.type !== 'core') return;
    if ([...this.cw.buildings.values()].some((b) => b.type === 'core' && b.team === this.myTeam)) this._hint('first_walls', `🔨 They want your crystal! ${this.input.touchMode || this._coarse ? 'Tap Build' : 'Press B'} and put walls around it`, 'info', 3);
  }

  /** Something happened in the world. MatchFx makes it seen and heard; what has to be put in words is said here. */
  onFx(e) {
    this.fx.on(e);
    switch (e.f) {
      case 'level': {
        const pl = this.entities.get(e.p), from = pl?.lv ?? e.l - 1;
        if (pl) pl.lv = e.l;
        if (e.p === this.me) note(`⭐ Level ${e.l}!`, { kind: 'good', ms: 6500, sub: levelGives(e.l, { from: Math.min(from, e.l - 1), even: this.even }) }); // (its sound comes with the confetti)
        break;
      }
      case 'boss': {
        const v = BOSS_VARIANTS[e.v ?? 0];
        this.hud.flash(v?.big ? `⚠ ${v.name}: ${v.attack.toLowerCase()}` : `⚠ ${v?.name ?? 'A boss'} approaches!`, 'bad', v?.big ? 5500 : 4000);
        break;
      }
      case 'ignited': if (e.p === this.me) this._hint('fire', '🔥 On fire! Dash to put it out', 'bad'); break;
      case 'fall': if (this.fx.near(e.x, e.y, 420)) this._hint('drowned', '🍄 Not dead yet! Shoot it in the mud', 'warn'); break;
      case 'novawarn': if (this.fx.near(e.x, e.y)) this.hud.flash('⚡ Shock nova: get close or far away!', 'warn', 2200); break;
      case 'scream': // several screamers: say it once
        if (!this.fx.near(e.x, e.y) || this.time < this._screamT) break;
        this._screamT = this.time + 12;
        this.hud.flash(this.zombies.get(e.z)?.row[1] === 4 ? '🐺 Its howl calls runners!' : '😱 A screamer makes the horde faster!', 'warn', 2400);
        break;
      case 'loot':
        if (e.p !== this.me) break; // what someone else found is their business
        if (e.item === 'antidote') toast('💉 Found an antidote!', 'good', 2400, null, null);
        else if (e.item === 'medkit') toast('🩹 Found a medkit: +35 HP', 'good', 2000, null, null);
        else if (e.item) { const name = WEAPONS[e.item]?.name ?? e.item; toast(`🎁 Found ${/^(A|SMG)/.test(name) ? 'an' : 'a'} ${name}!`, 'good', 2600, null, null); }
        else if (!(e.found ?? []).length) toast('Nothing useful (or your bag is full)', 'info', 1800, null, null);
        break;
      default: break;
    }
  }

  onEnd(results) {
    if (this.ended) return;
    this.ended = true;
    this._last = results;
    this._tidy();
    if (results.tutorial) {
      this.trained = showTrained(this.root, { face: this.hud.face.who, gift: this.rewards?.gift, onPlay: () => this.onTrained?.(true), onMenu: () => this.onTrained?.(false) });
      this.fx.over(true);
      return;
    }
    if (!this.heli.leaving) this._card(); // (else as soon as you have seen it fly away)
  }

  /** You are in the helicopter, and have won: it takes off with you. Then you see what that was worth, and can watch the others. */
  onRescued(results) {
    if (this.ended || this.rescued) return;
    this.rescued = true;
    this._last = results;
    this._tidy();
    clearNotes();
    this.heli.leave(() => this._card());
  }

  /** It is over for you: everything you had open or held down goes. */
  _tidy() {
    this.resultsOpen = true;
    this.onSkills?.(false);
    this.hud.toggleEmotes(false);
    this.hud.toggleChat(false);
    this.hud.togglePause(false);
    this.btn.fire = this.btn.use = false;
    this.cancelBuild();
    this.buildMenu.hide(); this.inventory.hide(); this.deselect();
    this.trading.fill(false);
  }

  /** The scoreboard: of the whole match once that is over, before that only what you did in it. */
  _card() {
    const again = !!this.root.querySelector('.results'); // (yours is still open, and the match has just ended)
    const won = showResults(this.root, this._last, {
      me: this.me, face: this.hud.face.who, goesOn: !this.ended, person: this.person, blocked: this.blocked,
      onContinue: () => { this.resultsOpen = false; if (this.ended) this.onContinue?.(); else this._watchOn(); },
      onLeave: () => { this.resultsOpen = false; this.onLeave?.(); },
    });
    if (!again) this.fx.over(won);
    clearNotes();
    this._showGain();
    this._showRewards();
    this._showSeason();
  }

  /** From the helicopter back to those who are still down there. */
  _watchOn() {
    this.heli.back();
    this.camera.snapNext = true;
    this.audio.goOn();
  }

  /** The xp and coins of this match, and the levels you reached with them (may come before the scoreboard is open). */
  onGain(gain) { this.gain = gain; this._showGain(); }

  _showGain() {
    const box = this.root.querySelector('.results-card .gains');
    if (!this.gain || !box || box.querySelector('.level-gain')) return;
    box.hidden = false;
    box.prepend(levelGain(this.gain));
    if (!this.gain.heard) this.audio.play('reward', { delay: 1.8 }); // (after the fanfare has begun)
    this.gain.heard = true;
  }

  /** What the account got for the match: the rank goes onto the scoreboard (xp and coins: see onGain). */
  onRewards(r) {
    this.rewards = r;
    if (r?.gift) this.trained?.show(r.gift); else this._showRewards();
  }

  /** How far the match moved you along the season's reward track (may come before the scoreboard is open). */
  onSeason(view, got) { this.season = { view, got }; this._showSeason(); }

  _showSeason() {
    const box = this.root.querySelector('.results-card .gains');
    if (!this.season || !box || box.querySelector('.season-gain:not(.level-gain)')) return;
    box.hidden = false;
    box.append(seasonGain(this.season.view, this.season.got));
    if (this.season.got.length && !this.season.heard) this.audio.play('reward', { delay: 2.4 });
    this.season.heard = true;
  }

  _showRewards() {
    const r = this.rewards;
    const card = this.root.querySelector('.results-card');
    if (!r?.applied || !r.rank || !card || card.querySelector('.reward-rank')) return;
    const d = r.rank.delta;
    const line = document.createElement('p');
    line.className = 'reward-rank';
    line.append(rankBadge(r.rank.rp));
    const n = document.createElement('span');
    n.className = d >= 0 ? 'up' : 'down';
    n.textContent = `${d >= 0 ? '+' : ''}${d} RP${r.rank.name !== r.rank.before ? (d >= 0 ? ' — RANK UP!' : ' — rank down') : ''}`;
    line.append(n);
    card.querySelector('.table-wrap').after(line);
  }

  // ---- spectating while dead ------------------------------------------------------------------------
  /** Same choice as the server: living teammates first, otherwise anyone still alive. */
  _watchable() {
    const alive = this.drawPlayers.filter((p) => p.id !== this.me && (p.state === 0 || p.state === 1));
    const mates = alive.filter((p) => p.team === this.myTeam);
    return mates.length ? mates : alive;
  }
  _watch(id) { this.specId = id; this.act({ t: 'spectate', p: id }, { silent: true }); }
  spectate(dir) {
    const list = this._watchable();
    if (!list.length) return;
    const i = list.findIndex((p) => p.id === this.specId);
    this._watch(list[(i + dir + list.length) % list.length].id);
  }

  // ---- player commands ----------------------------------------------------------------------------
  async act(payload, { silent = false } = {}) {
    if (EMOTE_ENDS.has(payload.t)) this.emotes.stop();
    const res = await this.socket.request('game:action', payload);
    if (!res?.ok) {
      if (!silent) toast(REASON_TEXT[res?.error] ?? `Can't do that (${res?.error ?? 'error'})`, 'bad', 2200, null, null);
      this.audio.play('error');
    }
    return res;
  }

  get alive() { return !this.you || this.you.st === 0; }

  setWeapon(id) {
    if (!this.alive || !this.you?.owned.includes(id) || this.you.cur === id) return;
    this.lc.switching(id);
    this.act({ t: 'weapon', w: id }, { silent: true });
    this.audio.switched();
  }

  reload() { if (this.alive) { this.lc.reloadAsked(); this.act({ t: 'reload' }, { silent: true }); } }

  buy(what, item) { return this.act({ t: 'buy', what, item }).then((r) => { if (r.ok) this.audio.play('buy'); }); }

  manage(kind, id) {
    if (kind === 'guns') { this.deselect(); this.inventory.show('shop'); return null; } // (from a Crafting Station)
    return this.act({ t: kind, id }).then((r) => { if (r.ok && kind === 'demolish') this.deselect(); });
  }

  // ---- UI state: build mode, selection, sheets -------------------------------------------------------
  /** What build mode shows, or null while you are not building (see BuildMode.view). */
  get build() { return this.building.on ? this.building.view : null; }

  toggleBuild() {
    if (this.ended) return;
    if (this.building.on || this.buildMenu.open) this.cancelBuild(); else this.building.open();
  }

  cancelBuild() { this.building.close(); this.buildMenu.hide(); }

  toggleInventory() {
    if (this.ended) return;
    this.cancelBuild();
    if (this.inventory.open) this.inventory.hide(); else this.inventory.show();
  }

  /** The page for trading, in front of everything else you had open. */
  openTrade() {
    if (this.ended || !this.trading.on) return;
    this.cancelBuild(); this.deselect();
    this.hud.toggleEmotes(false);
    this.inventory.show('trade');
  }

  select(b) {
    this.selected = b;
    this.inspect.show(b);
    this.buildMenu.hide(); this.inventory.hide();
  }

  deselect() { this.selected = null; this.inspect.hide(); }

  escape() {
    if (this.resultsOpen) return;
    if (this.throwing.aiming) { this.throwing.cancel(); return; }
    if (this.building.on) { if (this.buildMenu.open) this.buildMenu.hide(); else this.cancelBuild(); return; }
    if (!this.hud.chatPanel.hidden) { this.hud.toggleChat(false); return; }
    if (this.hud.emotes.open) { this.hud.toggleEmotes(false); return; }
    if (this.buildMenu.open || this.inventory.open || this.inspect.open) { this.buildMenu.hide(); this.inventory.hide(); this.deselect(); return; }
    this.hud.togglePause();
  }

  onKey(code) {
    if (this.ended || this.resultsOpen) return false;
    const wi = WEAPON_KEYS.indexOf(code);
    if (wi >= 0 && this.hud.emotes.open) { this.hud.emotes.pick(wi); return true; }
    if (wi >= 0 && this.building.on) { this.building.pick(TO_BUILD[wi]); return true; }
    if (wi >= 0) { const id = this.you?.owned?.[wi]; if (id) this.setWeapon(id); return true; } // number keys pick from the weapons you own
    if (this.building.on) switch (code) {
      case 'Space': this.building.press('place'); return true;
      case 'KeyR': this.building.turn(); return true;
      case 'KeyZ': this.building.press('undo'); return true;
      case 'KeyH': this.building.mend(); return true;
      default: break;
    }
    switch (code) {
      case 'KeyR': this.reload(); return true;
      case 'KeyB': this.toggleBuild(); return true;
      case 'KeyI': case 'Tab': this.toggleInventory(); return true;
      case 'KeyT': this.hud.toggleChat(); return true;
      case 'KeyC': this.hud.toggleEmotes(); return true;
      case 'Enter': this.hud.focusChatInput?.(); return true;
      case 'KeyV': this.ride(); return true;
      case 'KeyG': this.startWave(); return true;
      case 'KeyF': this.moveDown('key'); return true;
      case 'KeyK': this.openSkills(); return true;
      case 'KeyX': if (this.inventory.open && this.inventory.tab === 'trade') this.inventory.hide(); else this.trading.key(); return true;
      case 'ShiftLeft': case 'ShiftRight': this.dash(); return true;
      default: return false;
    }
  }

  onPointer(type, p) {
    if (this.ended || this.resultsOpen) return;
    if (this.throwing.aiming && type === 'down' && !p.touch && p.button === 2) { this.throwing.cancel(); return; }
    if (this.building.on) { this.building.pointer(type, p); return; }
    const wx = this.camera.screenToWorldX(p.x), wy = this.camera.screenToWorldY(p.y);
    if (type === 'down' && !p.touch && p.button === 2) {
      const b = this.cw.buildingAt(wx, wy + LIFT) ?? this.cw.buildingAt(wx, wy); // what you see stands above its footprint
      if (b) this.select(b); else this.deselect();
    }
  }

  onTap(sx, sy) {
    if (this.ended || this.resultsOpen || this.building.on) return;
    const wx = this.camera.screenToWorldX(sx), wy = this.camera.screenToWorldY(sy);
    const b = this.cw.buildingAt(wx, wy + LIFT) ?? this.cw.buildingAt(wx, wy);
    if (b) this.select(b); else this.deselect();
  }

  canManage(b) { return b.team === this.myTeam; }

  /** The best Crafting Station of your team that you stand close enough to, or null. */
  station() {
    const me = this.entities.get(this.me);
    let best = null;
    if (me) for (const b of this.cw.buildings.values()) {
      if (b.type === 'crafting_station' && b.team === this.myTeam && Math.hypot(b.x - me.x, b.y - me.y) <= RULES.craftRange && !(best?.lv >= b.lv)) best = b;
    }
    return best;
  }

  /** Can you buy something here and now? */
  nearCrafting() { return this.init.mode === 'bomb' ? (this.modeInfo?.buy ?? 0) > 0 : !!this.station(); }

  /** You stand at a Crafting Station with enough on you to make one of your guns stronger (looked at now and then). */
  _starTip() {
    if (!this.init.stars || this.time < (this._starAt ?? 6) || !this.running || this.ended || this.init.tutorial || !this.alive || this.wave?.ph === 1 || !this.you) return;
    this._starAt = this.time + 1.5;
    if (this.inventory.open) return;
    const lv = this.station()?.lv ?? 0, id = lv && this.you.owned.find((g) => { const n = this.you.stars?.[g] ?? 0; return n < lv && starPrice(g, n) && canPay(this.you.res, starPrice(g, n)); });
    if (id) this._hint('gun_stars', `⭐ You can upgrade your ${WEAPONS[id].name} here! Open Bag, then Shop`, 'good');
  }

  // ---- frame ---------------------------------------------------------------------------------------------
  frame(now) {
    const dtMs = Math.min(100, now - this.last);
    this.last = now;
    const dt = dtMs / 1000;
    this.time += dt;

    // Sample input and run the local simulation at exactly the server tick rate.
    this.acc += dtMs;
    let steps = 0;
    while (this.acc >= TICK_MS && steps < 5) {
      this.acc -= TICK_MS;
      steps++;
      this._inputStep();
    }
    if (steps === 5) this.acc = 0;

    this.interp.sample(now, this.sampled);
    this.interp.sampleChannel(now, 'z', this.zombies, 2, 3, 6);
    this.interp.sampleChannel(now, 'pr', this.projectiles, 2, 3, 4);
    this.interp.sampleChannel(now, 'h', this.humanRows, 1, 2, 3);
    this._updateHumans(dt);
    for (const pr of this.projectiles.values()) {
      if (pr.seen) continue;
      pr.seen = true;
      if (pr.row[5] === 1 || pr.row[1] === 4) continue; // ours, or thrown
      pr.x0 = pr.x + Math.cos(pr.aim) * 11; pr.y0 = pr.y + Math.sin(pr.aim) * 11; // it leaves the gun, not the body
      this.fx.launched(pr);
    }
    this._updateEntities(dt);
    this.emotes.update();
    this.trading.update();
    this.mates.update(dt);
    this.stays.update(dt);
    this.heli.update(dt);
    this.effects.update(dt);
    this.lc.update(dt);
    for (const b of this.cw.buildings.values()) if (b.hit > 0) b.hit -= dt;

    // camera: the local player, or (while dead / eliminated) the teammate being watched
    const local = this.entities.get(this.me);
    let focus = local;
    if (this.heli.eye) { focus = this.heli.eye; this.hud.setSpectating(null); } // it flies off with you
    else if (this.you && (this.you.st === 2 || this.you.st === 3)) {
      const list = this._watchable();
      let t = list.find((p) => p.id === this.specId);
      if (!t && list.length) { t = list[0]; this._watch(t.id); }
      focus = t ?? local;
      this.hud.setSpectating(t ? (t.tag ? `[${t.tag}] ${t.name}` : t.name) : null, list.length > 1);
    } else if (this.specId) { this.specId = null; this.hud.setSpectating(null); }
    if (focus && this.prediction) this.camera.follow(focus.x + this.building.look.x, focus.y + this.building.look.y, dt);

    // build preview / panels
    this.building.update();
    const res = this.you?.res ?? {}, thrift = this.lc.mods.build;
    this.buildMenu.update(res, thrift);
    this.inspect.update(res, this.selected ? this.canManage(this.selected) : false, thrift, this.init.stars && this.selected?.type === 'crafting_station' ? !!this.station() : undefined);
    this.inventory.update(this.you, this.nearCrafting(), this.inventory.open ? this.station()?.lv ?? 0 : 0);
    this._starTip();
    this.buildBar.update(this.input.touchMode || this._coarse);

    // mood: night falls while a wave attacks, a red edge when nearly dead
    this.night += ((this.init.special?.night ? 0.92 : this.wave?.ph === 1 && !this.audio.pvp ? 1 : 0) - this.night) * (1 - Math.exp(-dt * 0.7));
    this.fx.frame(dt);
    this.audio.frame(dt);
    this.throwing.update();
    const sc = this.scene;
    sc.aim = this.throwing.view;
    sc.sight = this._sight(local);
    sc.mark = this._mark();
    sc.time = this.time;
    sc.preview = this.build;
    sc.selected = this.selected;
    sc.showGrid = !!this.build;
    sc.night = this.night;
    sc.mode = this.modeInfo;
    sc.lowHp = !!this.you && this.you.st === 0 && this.you.hp / (this.you.maxHp || 100) < 0.3;
    this.renderer.showNames = this.settings.showNames;
    // shake, recoil and leaning in move the camera for this frame only
    const cam = this.camera, scale = cam.scale, { dx, dy } = this.fx;
    cam.x += dx; cam.y += dy; cam.scale = scale * this.fx.scale;
    this.renderer.render(cam, sc);
    cam.x -= dx; cam.y -= dy; cam.scale = scale;

    this._frames++;
    this._fpsT += dt;
    if (this._fpsT >= 0.5) { this.fps = Math.round(this._frames / this._fpsT); this._frames = 0; this._fpsT = 0; this._watchFps(); }
    this.hud.update(this, dt);
    this._useHint();
  }

  /**
   * Auto graphics: if the game keeps running slowly (3 s under 42 fps), step down one quality level.
   * A steady ~30 fps is left alone: that is iOS Low Power Mode capping the frame rate, not the load.
   */
  _watchFps() {
    if (this.settings.quality !== 'auto' || this.renderer.quality === 'low' || this.time < 8 || document.hidden) { this._slow = 0; return; }
    const capped = this.fps >= 27 && this.fps <= 33;
    this._slow = this.fps < 42 && !capped ? (this._slow ?? 0) + 1 : 0;
    const was = this.renderer.quality;
    if (this._slow >= 6 && lowerAutoQuality(this.settings)) {
      this._slow = 0;
      this.applyGraphics();
      toast(this.renderer.quality === was ? 'Picture a little softer for smoother play' : `Graphics lowered to ${this.renderer.quality} for smoother play`, 'info', 3500);
    }
  }

  _inputStep() {
    const pred = this.prediction;
    if (!pred) return;
    // other standing players block us like on the server, so walking into someone does not rubber-band
    const others = (pred.others ??= []);
    others.length = 0;
    for (const p of this.drawPlayers) if (p.id !== this.me && p.state === 0) others.push(p);
    const alive = this.alive;
    this.input.getMove(this.mv);
    const seated = !!this.you?.veh?.seat;
    if (!alive || this.ended || seated || this._frozen()) { this.mv.mx = 0; this.mv.my = 0; }
    const local = this.entities.get(this.me);
    const sx = this.camera.worldToScreenX(local.x), sy = this.camera.worldToScreenY(local.y - LIFT); // guns are held above the ground, and so are shots
    this.localAim = this.input.getAim(sx, sy, this.mv, this.localAim);
    const throwing = this.throwing.facing; // you look where you throw
    if (throwing !== null) this.localAim = throwing;

    // riding: vehicles move faster (the server applies the same multiplier)
    pred.pos.speedMult = this.you?.veh?.ride ? VEHICLES[this.you.veh.ride].speed : (this.you?.zombie ? RULES.zombieSpeed : this.lc.mods.speed) * (this.you?.cold ? CHILL.mult : 1);
    this.cw.autoGates(pred.pos, this.myTeam);
    const k = this.input.keys;
    const wantFire = alive && !this.ended && !this.building.on && (this.input.mouse.down || this.btn.fire || k.has('Space'));
    const wantUse = alive && !this.ended && (this.btn.use || k.has('KeyE'));
    if (wantFire && this.input.touchMode && this.settings.aimAssist !== false && this.input.aimStick === null && !this.input.aimTouch.active) { // touch: aim assist at the nearest zombie
      const best = this._assist = this._assistTarget(local);
      if (best) this.localAim = this._aimAt(local, best);
      if (best && !best.kind) {
        if (this.time - this._assistT > 1) this._assistSince = this.time;
        this._assistT = this.time;
        if (this.time - this._assistSince > 2.5) this._hint('pull_attack', '🎯 Pull the Attack button to aim yourself', 'good', 2);
      }
    }
    const riding = !!this.you?.veh?.ride;
    if (local.move && (this.mv.mx || this.mv.my || wantFire || wantUse || this._dashReq > 0 || riding || seated || !alive)) this.emotes.stop();
    const dash = this._dashReq > 0 && alive && !this.ended && !seated && !riding && !this._frozen();
    if (this._dashReq > 0) this._dashReq--;
    pred.pos.riding = riding;
    if (!alive) pred.pos.dashT = 0; // the server ends a dash when you go down
    const aim = Math.round(this.localAim * 100) / 100;
    const cmd = pred.apply(this.mv.mx, this.mv.my, aim, dash);
    if (pred.dashed) { // shown now; the server dashes on the same input
      this._dashReq = 0;
      const a = Math.atan2(pred.pos.dashY, pred.pos.dashX);
      local.dashA = a; local.dashUntil = this.time + 0.3;
      this.fx.dash(local.x, local.y, a, local, true);
    }
    if (wantFire) cmd.fire = true;
    if (wantUse) cmd.use = true;
    this.socket.sendInput(cmd);
    this.lc.step(wantFire, local.x, local.y, aim); // from where you are drawn (a passenger rides with the driver)
  }

  /** Bomb mode: everyone stands still in the freeze before a round. Planting/defusing also roots you. */
  _frozen() {
    const m = this.modeInfo;
    return !!m && m.k === 'bomb' && m.ph === 1;
  }

  /** Do players fight each other here? */
  get pvp() { return this.init.mode === 'competitive' || this.init.mode === 'brawl' || this.init.mode === 'bomb'; }

  /** Players we can hurt: other teams in PvP modes, and anyone on the other side of a zombie bite. */
  _hostile(p) {
    if (p.id === this.me || p.state !== 0) return false;
    const meZ = !!this.you?.zombie;
    if (meZ || p.zombie) return meZ !== !!p.zombie;
    return this.pvp && p.team !== this.myTeam;
  }

  /**
   * Aim assist (touch only, client-side aim — the server still validates every hit).
   * Guns: the nearest zombie in range with nothing in the way; it stays with one of them for as long as that makes sense.
   * Melee weapons and tools: a zombie right next to you first, otherwise the nearest resource node this weapon can
   * actually harvest (axe → trees, pickaxe → rock/iron).
   */
  _assistTarget(me) {
    const w = this.lc.gun(this.you?.cur) ?? WEAPONS.pistol;
    const far = (o) => Math.hypot(o.x - me.x, o.y - me.y) * (o === this._assist ? 0.8 : 1);
    const nearest = (iter, maxD, ok = () => true) => {
      let best = null, bd = maxD;
      for (const o of iter) { if (!ok(o)) continue; const d = far(o); if (d < bd) { bd = d; best = o; } }
      return best;
    };
    const targets = [];
    if (!this.you?.zombie) for (const z of this.zombies.values()) if (z.row[5] !== 6) targets.push(z); // (6: under the ground)
    for (const p of this.drawPlayers) if (this._hostile(p)) targets.push(p);
    if (w.type === 'ranged') {
      const most = Math.min(520, w.range), near = targets.map((o) => [far(o), o]).filter(([d]) => d < most).sort((a, b) => a[0] - b[0]);
      return (near.slice(0, 6).find(([, o]) => this._clear(me, o)) ?? near[0])?.[1] ?? null;
    }
    const z = nearest(targets, w.range + 46);
    if (z && !w.tool) return z;
    if (w.gather) {
      const node = nearest(this.cw.nodes.near(me.x, me.y, w.range + 80), w.range + 40, (o) => w.gather[o.kind] && !this.cw.isDead(o.id));
      if (node) return node;
    }
    return z;
  }

  /** Is there no tree, rock or house between us? */
  _clear(me, o) {
    const dx = o.x - me.x, dy = o.y - me.y, d = Math.hypot(dx, dy);
    for (let q = 16; q < d - 10; q += 14) if (this.cw.shotBlocked(me.x + (dx * q) / d, me.y + (dy * q) / d)) return false;
    return true;
  }

  /** The direction that hits `o`: a bullet needs a moment, and they walk on. */
  _aimAt(me, o) {
    const w = this.lc.gun(this.you?.cur), t = w?.type === 'ranged' && o.row ? Math.hypot(o.x - me.x, o.y - me.y) / w.speed : 0, v = (n) => Math.max(-150, Math.min(150, n || 0));
    return Math.atan2(o.y + v(o.vy) * t - me.y, o.x + v(o.vx) * t - me.x);
  }

  /** Whom the aim assist has picked, for a mark around their feet. */
  _mark() {
    const o = this._assist;
    if (!o || o.kind || this.time - this._assistT > 0.15) return null;
    const m = (this._markAt ??= {});
    m.x = o.x; m.y = o.y; m.r = (o.row ? ZOMBIES[ZOMBIE_BY_ID[o.row[1]]]?.radius ?? 12 : 17) + 7;
    return m;
  }

  /** You aim your gun yourself with a finger: the way its bullets take. */
  _sight(me) {
    const i = this.input, w = this.lc.gun(this.you?.cur);
    if (!me || !i.touchMode || !this.alive || this.ended || this.building.on || this.throwing.aiming || w?.type !== 'ranged' || this.you.veh?.ride) return null;
    if (i.aimStick === null && !(i.aimTouch.active && performance.now() - i.aimTouch.t0 > 160)) return null; // (a tap on the map is no aiming)
    const c = Math.cos(this.localAim), s = Math.sin(this.localAim), most = Math.min(w.range, 640), l = (this._line ??= { from: 42 }); // (where the barrel ends)
    let to = l.from;
    while (to < most && !this.cw.shotBlocked(me.x + c * to, me.y + s * to)) to += 12;
    l.x = me.x; l.y = me.y; l.a = this.localAim; l.to = Math.min(to, most); l.stop = to < most;
    return l;
  }

  /** "Use" prompt next to an unsearched crate or a survivor waiting for help. */
  _useHint() {
    const me = this.entities.get(this.me);
    let text = '', share = 0;
    if (me && this.alive && !this.building.on) {
      const key = this.input.touchMode ? 'Use' : 'E';
      const m = this.modeInfo;
      const crate = this.you?.zombie ? null : this.cw.crateNear(me.x, me.y, RULES.interactRange);
      if (this.heli.atHand(me)) { share = this.heli.getIn; text = share ? 'Getting in…' : `Hold ${key}: get in the helicopter`; }
      else if (m?.k === 'bomb' && m.pr > 0) text = `${this.myTeam === 't' ? 'Planting' : 'Defusing'}… ${m.pr}%`;
      else if (m?.k === 'bomb' && this.you?.bomb && this.map.sites?.some((st) => Math.hypot(st.x - me.x, st.y - me.y) < BOMB.siteRadius)) text = `Hold ${key}: plant the bomb`;
      else if (m?.k === 'bomb' && this.myTeam === 'ct' && m.b === 'planted' && m.bx !== null && Math.hypot(m.bx - me.x, m.by - me.y) < BOMB.defuseRange) text = `Hold ${key}: defuse the bomb`;
      else if (this.humans.some((h) => h.stranded && Math.hypot(h.x - me.x, h.y - me.y) < 90)) text = `${key}: rescue survivor`;
      else if (crate) text = `${key}: ${crate.kind === 'wreck' ? 'search wreck' : 'search crate'}`;
      else if (!this.you?.veh?.ride && !this.you?.veh?.seat && !this.you?.zombie && this._driverNear()) text = `${key}: hop in`;
    }
    this.hud.setHint(text, share);
  }

  /** Survivors: drawn like players, from their interpolated snapshot rows. */
  _updateHumans(dt) {
    const out = this.humans;
    out.length = 0;
    for (const [id, h] of this.humanRows) {
      let ent = this.humanEnts.get(id);
      if (!ent) {
        ent = new ClientPlayer({ id: `h${id}`, name: 'Survivor', color: '#8a9aa8', hat: id % 2 ? 'bandana' : 'cap', ...randomBody(createRng(id).next) }, id);
        ent.human = true;
        this.humanEnts.set(id, ent);
      }
      ent.x = h.x; ent.y = h.y; ent.aim = h.aim;
      ent.hpPct = h.row[4];
      ent.stranded = h.row[5] === 0;
      ent.name = ent.stranded ? 'Survivor — help!' : 'Survivor';
      ent.state = 0;
      if (h.row[6]) ent.attacked(false);
      ent.animate(dt);
      out.push(ent);
    }
    for (const id of this.humanEnts.keys()) if (!this.humanRows.has(id)) this.humanEnts.delete(id);
  }

  _updateEntities(dt) {
    const list = this.drawPlayers;
    list.length = 0;
    const alpha = this.acc / TICK_MS;
    const latest = this.interp.latest;
    for (const [id, ent] of this.entities) {
      if (id === this.me) {
        const pr = this.prediction;
        if (!pr) continue;
        pr.decayError(dt);
        ent.x = pr.prev.x + (pr.pos.x - pr.prev.x) * alpha + pr.errX;
        ent.y = pr.prev.y + (pr.pos.y - pr.prev.y) * alpha + pr.errY;
        ent.aim = this.localAim;
        const row = latest?.get(id);
        if (row) { ent.hp = row[4]; ent.connected = (row[5] & 1) === 1; ent.state = (row[5] >> 2) & 3; }
        if (row) this._flags(ent, row[5]);
        if (this.you) {
          ent.state = this.you.st; ent.hp = this.you.hp; ent.maxHp = this.you.maxHp; ent.wi = WEAPON_ORDER.indexOf(this.you.cur); ent.stars = this.you.stars?.[this.you.cur] ?? 0; ent.vehicle = this.you.veh?.ride ? VEHICLE_ORDER.indexOf(this.you.veh.ride) + 1 : 0;
          ent.zombie = !!this.you.zombie; ent.infected = this.you.inf > 0; ent.cold = !!this.you.cold; ent.hot = !!this.you.hot; ent.seated = !!this.you.veh?.seat; ent.bomb = !!this.you.bomb; ent.armor = !!this.you.armor;
        }
        if (ent.seated) { const s = this.sampled.get(id); if (s) { ent.x = s.x; ent.y = s.y; } } // a passenger goes where the driver goes
        ent.dashing = pr.pos.dashT > 0;
        if (ent.dashing) ent.dashA = Math.atan2(pr.pos.dashY, pr.pos.dashX);
        ent.dashCharge = 1 - Math.max(0, pr.pos.dashCd ?? 0) / DASH.cooldownTicks;
      } else {
        const s = this.sampled.get(id);
        if (!s) continue;
        ent.x = s.x; ent.y = s.y; ent.aim = s.aim; ent.hp = s.hp;
        ent.connected = (s.flags & 1) === 1;
        ent.state = (s.flags >> 2) & 3;
        ent.vehicle = (s.flags >> 4) & 3;
        this._flags(ent, s.flags);
        ent.dashing = (s.flags & 2048) !== 0 || this.time < (ent.dashUntil ?? 0) - 0.15;
        if (ent.dashing && ent.dashA === undefined) ent.dashA = ent.aim;
        const row = latest?.get(id);
        if (row) { ent.wi = row[6] ?? 0; ent.stars = row[7] ?? 0; }
      }
      ent.revive = this.rv.get(id) ?? 0;
      ent.animate(dt);
      list.push(ent);
    }
    const mine = this.entities.get(this.me), was = this.sampled.get(this.me);
    if (mine?.vehicle && !mine.seated && was) for (const p of list) if (p.seated && p !== mine) rideAlong(p, was, mine);
    // passengers are drawn after (on top of) the vehicle they sit in
    list.sort((a, b) => (a.seated ? 1 : 0) - (b.seated ? 1 : 0));
  }

  _flags(ent, f) {
    ent.zombie = (f & 64) !== 0; ent.infected = (f & 128) !== 0; ent.cold = (f & 4096) !== 0; ent.hot = (f & 65536) !== 0; ent.seated = (f & 256) !== 0; ent.bomb = (f & 512) !== 0; ent.armor = (f & 1024) !== 0;
    ent.shield = (f & 8192) !== 0; ent.covers = (f & 32768) !== 0; ent.rage = (f & 16384) !== 0; // a special move is on
  }
}

export { WEAPONS, RES };
