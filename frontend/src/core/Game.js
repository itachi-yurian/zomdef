import { rankBadge } from '../ui/AccountUI.js';
import logoUrl from '../assets/art/logo.webp';
import {
  BOSS_VARIANTS, EVENTS, isBigBossWave, generateMap, mapChecksum, TICK_MS, WORLD_SIZE, TILE_SIZE, MAP_TILES, BUILDINGS, buildingSize, RULES, WEAPON_ORDER, WEAPONS, RES, QUICK_CHAT, isEmojiChat, PERKS,
  VEHICLES, VEHICLE_ORDER, MODE_RULES, BOMB, SEARCH_KINDS, ZOMBIE_MODES, DASH, ZOMBIES, ZOMBIE_BY_ID, COMPASS, WAVE_ORDER, bossVariantFor,
} from '@zd/shared';
import { getAssets } from './AssetManager.js';
import { Camera } from './Camera.js';
import { Renderer } from './Renderer.js';
import { InputManager } from './InputManager.js';
import { Effects } from './Effects.js';
import { AudioManager, SHOT_SOUND } from './AudioManager.js';
import { LocalCombat } from '../systems/LocalCombat.js';
import { Interpolation, rideAlong } from '../multiplayer/Interpolation.js';
import { Prediction } from '../multiplayer/Prediction.js';
import { ClientPlayer } from '../entities/Player.js';
import { ClientWorld, REASON_TEXT } from '../systems/ClientWorld.js';
import { HUD } from '../ui/HUD.js';
import { BuildMenu, InspectPanel } from '../ui/BuildingMenu.js';
import { InventoryUI } from '../ui/InventoryUI.js';
import { showResults } from '../ui/ResultsScreen.js';
import { toast } from '../ui/dom.js';
import { graphicsLevel, lowerAutoQuality } from '../ui/Settings.js';
import { LIFT, TURRET_BARREL } from './art/looks.js';

const WEAPON_KEYS = ['Digit1', 'Digit2', 'Digit3', 'Digit4', 'Digit5', 'Digit6', 'Digit7', 'Digit8', 'Digit9', 'Digit0'];
const NO_FLASH = new Set(['crossbow', 'grenade', 'flamethrower', 'rocket_launcher']); // weapons without a muzzle flash
const CHAT_LOG_SECONDS = 300; // chat lines stay on the side of the screen for 5 minutes, fading out at the end
const RES_COLOR = { wood: '#e8b36a', stone: '#dfe6ee', iron: '#ffb067', gold: '#ffd34d' };
const CHIPS = { wood: 'wood', stone: 'stone', iron: 'metal', gold: 'stone' }; // what flies off when gathering
// camera kick per shot (world units, away from where you aim) and the shell each gun throws out
const KICK = { pistol: 3, smg: 1.6, assault_rifle: 2.2, shotgun: 7, sniper_rifle: 9, crossbow: 3, flamethrower: 0.5, rocket_launcher: 10, grenade: 1.5 };
const CASING = { pistol: { size: 0.85 }, smg: { size: 0.85 }, assault_rifle: { size: 1 }, sniper_rifle: { size: 1.3 }, shotgun: { shell: true, size: 1.1 } };
const COMBO_TIER = ['#ffffff', '#ffd34d', '#ff9a3c', '#ff5a5f', '#c77dff'];
const CALLOUT = { 5: 'RAMPAGE!', 10: 'UNSTOPPABLE!', 15: 'MASSACRE!', 20: 'GODLIKE!', 30: 'LEGENDARY!', 50: 'ZOMBIE BANE!' };

/**
 * One match on the client: render loop, input sampling at the server tick rate, client-side
 * prediction for the local player, interpolation for everyone/everything else, and the
 * reliable event stream (buildings, resource nodes, effects, waves). The server decides everything;
 * this class only displays state and sends intent.
 */
export class Game {
  constructor({ root, socket, init, settings, onLeave, onContinue }) {
    this.root = root;
    this.socket = socket;
    this.settings = settings;
    this.init = init;
    this.code = init.code;
    this.mode = init.mode;
    this.me = init.you;
    this.onLeave = onLeave;
    this.onContinue = onContinue;
    this.myTeam = init.players.find((p) => p.id === this.me)?.team;

    // The world is rebuilt locally from the seed; the checksum proves it matches the server's.
    this.map = generateMap(init.seed, init.mode);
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
    this.camera = new Camera();
    this.effects = new Effects();
    this.audio = new AudioManager(settings);

    this.actions = {
      setWeapon: (id) => this.setWeapon(id),
      spectate: (dir) => this.spectate(dir),
      reload: () => this.reload(),
      toggleBuild: () => this.toggleBuildMenu(),
      openInventory: () => this.toggleInventory(),
      setHeld: (k, v) => { this.btn[k] = v; },
      setAimStick: (a) => { this.input.aimStick = a; },
      rotate: () => this.rotate(),
      placeAtPreview: () => this.placeAtPreview(),
      cancelBuild: () => this.cancelBuild(),
      chat: (i) => this.chat(i),
      say: (text) => this.say(text),
      pickPerk: (id) => this.pickPerk(id),
      ride: () => this.ride(),
      cure: () => this.cure(),
      dash: () => this.dash(),
    };
    this.btn = { fire: false, use: false };
    this.hud = new HUD(root, { map: this.map, settings, onLeave, init, actions: this.actions, audio: this.audio });
    this.buildMenu = new BuildMenu(this.hud.layer, { onPick: (t) => this.startBuild(t), assets });
    this.inspect = new InspectPanel(this.hud.layer, { onAction: (kind, id) => this.manage(kind, id), assets });
    this.inventory = new InventoryUI(this.hud.layer, {
      onEquip: (id) => this.setWeapon(id), onBuy: (what, item) => this.buy(what, item),
      onBag: () => this.act({ t: 'bag' }).then((r) => { if (r.ok) { toast(`Bag upgraded — level ${r.lv}`, 'good', 1800); this.audio.play('upgrade'); } }),
      onVehicle: (item) => this.act({ t: 'vehicle', what: 'buy', item }).then((r) => { if (r.ok) { toast(`${VEHICLES[item].name} built!`, 'good', 2200); this.audio.play('upgrade'); } }),
      onRide: () => this.ride(),
      onCure: () => this.cure(),
      mode: init.mode,
    });

    this.interp = new Interpolation();
    this.input = new InputManager(this.canvas, {
      joystickEl: root.querySelector('#joystick'),
      knobEl: root.querySelector('#joystick .knob'),
      onZoom: (f) => this.camera.setZoom(this.camera.zoom * f),
      onEscape: () => this.escape(),
      onKey: (code) => this.onKey(code),
      onPointer: (type, p) => this.onPointer(type, p),
      onTap: (x, y) => this.onTap(x, y),
      onTouchMode: (v) => { root.classList.toggle('touch', v); this.hud?.layout(); },
      settings,
    });

    this.entities = new Map(); // id -> ClientPlayer
    init.players.forEach((p, i) => this.entities.set(p.id, new ClientPlayer(p, i)));
    this.humanRows = new Map(); // survivors (interpolated rows)
    this.humanEnts = new Map(); // id -> ClientPlayer used to draw them
    this.humans = [];
    this.chatLog = []; // {name, text, at, color}
    this.sampled = new Map();
    this.zombies = new Map();
    this.projectiles = new Map();
    this.rv = new Map();
    this.drawPlayers = [];
    this.you = init.youState ?? null;
    this.wave = null;
    this.prediction = null; // created at the first snapshot (needs the spawn position)
    this.resumeSeq = init.resumeSeq ?? 0;
    this.mv = { mx: 0, my: 0 };
    this.localAim = 0;
    this.build = null; // {type, rot, tx, ty, w, h, ok, reason}
    this.pv = { x: 0, y: 0 };
    this.dragTile = -1;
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
    this.hurtFlash = 0; // red screen edge when the local player is hit
    this.shake = 0; // screen shake strength, 0..1
    this.kickX = 0; this.kickY = 0; // recoil: the view jolts away from where you shoot
    this.lc = new LocalCombat(this); // your own shots and swings, shown without waiting for the server
    if (this.you) this.lc.sync(this.you);
    this._dashReq = 0; // input steps left that carry the dash flag
    this._nums = new Map(); // zombie id -> its latest damage number (hits landing together add up)
    this._batchKills = 0;
    this._calm = !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    this.scene = { humans: this.humans, world: this.cw, players: this.drawPlayers, zombies: this.zombies, projectiles: this.projectiles, tracers: this.lc.tracers, effects: this.effects, preview: null, selected: null, localId: this.me, time: 0, showGrid: false };

    this.offs = [
      socket.on('match:snapshot', (s) => this.onSnapshot(s)),
      socket.on('match:events', (evs) => this.onEvents(evs)),
      socket.on('match:you', (y) => { this.you = y; this.lc.sync(y); }),
      socket.on('match:searched', ({ id, t }) => this.cw.markSearched(id, t)),
      socket.on('match:notice', (n) => this.onNotice(n)),
      socket.on('match:end', (r) => this.onEnd(r)),
      socket.on('match:rewards', (r) => this.onRewards(r)),
      socket.on('match:playerLeft', ({ id }) => { this.entities.delete(id); this.sampled.delete(id); }),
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
    if (this.you) this.lc.sync(this.you);
    this.zombies.clear(); this.projectiles.clear(); this.lc.tracers.length = 0;
    for (const p of init.players) if (!this.entities.has(p.id)) this.entities.set(p.id, new ClientPlayer(p, this.entities.size));
  }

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
    const bank = this.assets.bank, need = this.assets.essentials(this.init.mode), t0 = performance.now();
    const bar = document.createElement('i'), curtain = document.createElement('div');
    curtain.className = 'curtain';
    curtain.setAttribute('role', 'status');
    curtain.innerHTML = `<img src="${logoUrl}" alt="" width="1116" height="653"><b>Getting ready…</b><div class="bar"></div>`;
    curtain.lastChild.append(bar);
    this.root.append(curtain);
    this.curtain = curtain;
    const limit = new Promise((r) => { setTimeout(r, 25000); }); // on a very slow line: play while the rest arrives
    await Promise.race([limit, bank.load(need, 0, (n, all) => { bar.style.width = `${(n / all) * 100}%`; })]);
    while (this.running && performance.now() - t0 < 30000 && !(this.prediction && this.renderer.settled(this.camera))) await new Promise((r) => { setTimeout(r, 40); });
    curtain.classList.add('open');
    setTimeout(() => curtain.remove(), 450);
    if (this.running) for (const n of this.assets.extras()) bank.get(n, 5);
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
    this.renderer.maxDpr = q === 'low' ? 1 : q === 'medium' ? 1.5 : 2;
    // the Effects/Shadows switches can turn these off at any quality; Low always turns them off
    this.effects.low = q === 'low' || this.settings.particles === false;
    this.renderer.shadows = q !== 'low' && this.settings.shadows !== false;
    this.resize();
  }

  _portraitTip() {
    if (!this._coarse || sessionStorage.getItem('zd.tip.landscape')) return;
    if (window.innerHeight > window.innerWidth * 1.2) {
      sessionStorage.setItem('zd.tip.landscape', '1');
      // only while this match is still on screen (a match can end within the delay)
      setTimeout(() => { if (this.running && !this.ended) toast('Tip: turn your phone sideways for a wider view.', 'info', 4000); }, 1200);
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
    if (s.w) { this.wave = s.w; this._waveIntel(s.w); this._expect(s.w); }
    this.modeInfo = s.m ?? null;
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
    const cw = this.cw;
    for (const e of evs) {
      switch (e.k) {
        case 'b+': cw.addBuilding(e.b); break;
        case 'b~': cw.updateBuilding(e); break;
        case 'b-':
          if (this.selected?.id === e.id) this.deselect();
          cw.removeBuilding(e.id);
          break;
        case 'n': cw.setNode(e.id, e.hp); break;
        case 'wave':
          if (e.team === this.myTeam) {
            this.hud.flash(e.boss ? `⚠ BOSS WAVE ${e.n}!` : `Wave ${e.n} incoming!`, e.boss ? 'bad' : 'warn');
            this.audio.play('wave');
            const mk = [];
            if (e.horde) { mk.push({ x: e.horde.x, y: e.horde.y, kind: 'horde', until: this.time + 45 }); setTimeout(() => this.running && toast(`🧟 A horde of ${e.horde.n} is coming from the ${e.horde.dir}!`, 'bad', 5000), 1600); }
            if (e.raid) { mk.push({ x: e.raid.x, y: e.raid.y, kind: 'raid', until: this.time + 45 }); setTimeout(() => this.running && toast(`🔫 Raiders attack from the ${e.raid.dir}! ${e.raid.n} armed humans`, 'bad', 5000), e.horde ? 3400 : 1600); }
            this.hud.markers = [...(this.hud.markers ?? []).filter((m) => m.kind === 'surv'), ...mk];
          }
          break;
        case 'clear':
          if (e.team === this.myTeam) {
            this.hud.flash(`Wave ${e.n} cleared!`, 'good'); this.audio.play('clear');
            if (e.ability) setTimeout(() => this.running && toast('⭐ Boss down! Pick a wave ability', 'good', 3500), 900);
          }
          break;
        case 'surv':
          if (e.team === this.myTeam) {
            this.hud.markers = [...(this.hud.markers ?? []), { x: e.x, y: e.y, kind: 'surv', id: e.id, until: this.time + 600 }];
            toast('🆘 A survivor is fighting for their life! Find them on the map.', 'warn', 5500);
            this.audio.play('wave');
          }
          break;
        case 'hjoin': {
          const who = e.by === this.me ? 'You' : this.entities.get(e.by)?.name ?? 'A teammate';
          toast(`🤝 ${who} rescued a survivor — they fight with you now!`, 'good', 3500);
          this.hud.markers = (this.hud.markers ?? []).filter((m) => m.id !== e.id);
          break;
        }
        case 'hx': toast('A survivor was killed', 'bad', 2200); this.hud.markers = (this.hud.markers ?? []).filter((m) => m.id !== e.id); break;
        case 'say': this.onSay(e); break;
        case 'strag':
          if (e.team === this.myTeam) toast(`🎯 ${e.n === 1 ? 'The last zombie is' : `The last ${e.n} zombies are`} hunting you — follow the red arrow or the map.`, 'warn', 4000);
          break;
        case 'elim': {
          const name = this.entities.get(e.id)?.name ?? 'A player';
          toast(e.id === this.me ? 'You were eliminated!' : `${name} was eliminated`, e.id === this.me ? 'bad' : 'warn');
          break;
        }
        case 'chat': this.onChat(e); break;
        case 'fx': this.onFx(e); break;
        case 'turned': {
          const mine = e.id === this.me, name = this.entities.get(e.id)?.name ?? 'A player';
          if (mine) { this.hud.flash('🧟 YOU TURNED! Hunt the survivors', 'bad', 4000); this.cancelBuild(); this.buildMenu.hide(); }
          else toast(`🧟 ${name} turned into a zombie — watch out!`, 'bad', 3500);
          this.audio.play('boss');
          break;
        }
        case 'cured': {
          const name = this.entities.get(e.id)?.name ?? 'A player';
          if (e.id === this.me) toast(e.by ? '🧍 You were put down — you are human again' : '🧍 The infection wore off — you are human again', 'good', 3000);
          else toast(`🧍 ${name} is human again`, 'info', 2500);
          break;
        }
        case 'round': this.hud.flash(`Round ${e.n} — ${e.s[0]} : ${e.s[1]}`, 'warn', 2400); this.audio.play('wave'); break;
        case 'roundEnd': {
          const mine = e.w === this.myTeam;
          const why = { exploded: 'The bomb exploded', defused: 'The bomb was defused', eliminated: 'Team eliminated', time: 'Time ran out' }[e.why] ?? '';
          this.hud.flash(`${mine ? 'Round won!' : 'Round lost'}${why ? ` — ${why}` : ''}`, mine ? 'good' : 'bad', 3200);
          this.audio.play(mine ? 'clear' : 'down');
          break;
        }
        case 'bomb':
          if (e.s === 'planted') { this.hud.flash(`💣 Bomb planted at site ${e.site}!`, 'bad', 3000); this.audio.play('boss'); }
          else if (e.s === 'dropped' && this.myTeam === 't') toast('💣 The bomb was dropped — pick it up!', 'warn', 2500);
          else if (e.s === 'taken' && e.id === this.me) toast('💣 You have the bomb — plant it at site A or B', 'good', 3000);
          break;
        case 'home_lost':
          if (e.id === this.myTeam) { this.hud.flash('💔 Your crystal was destroyed!', 'bad', 3500); this.audio.play('down'); }
          else toast(`💔 ${this.entities.get(e.id)?.name ?? 'A player'} lost their crystal`, 'warn', 3000);
          break;
        default: break; // 'zx' (zombie removed): snapshots already drop them
      }
    }
    if (this._batchKills >= 2) this._multiKill(this._batchKills);
    this._batchKills = 0;
  }

  /** Quick chat: a speech bubble over the sender, plus a toast if they are off screen. */
  onChat(e) {
    const p = this.entities.get(e.p), text = QUICK_CHAT[e.i];
    if (!p || !text) return;
    p.chat = { text, until: this.time + 3.2, emoji: isEmojiChat(e.i) };
    this._log(p, text);
    this.audio.play('click');
  }

  /** Typed chat: bubble over the sender and a line in the chat log. */
  onSay(e) {
    const p = this.entities.get(e.p);
    if (!p) return;
    p.chat = { text: e.text, until: this.time + 5, dur: 5, emoji: false };
    this._log(p, e.text);
    this.audio.play('click');
  }

  _log(p, text) {
    this.chatLog.push({ name: p.name, text, at: this.time, color: p.color, me: p.id === this.me });
    if (this.chatLog.length > 30) this.chatLog.shift();
    this.hud.renderChatLog?.(this.chatLog, this.time, CHAT_LOG_SECONDS);
  }

  async say(text) {
    const t = String(text ?? '').trim().slice(0, 80);
    if (!t) return false;
    const res = await this.socket.request('game:say', { text: t });
    if (!res?.ok) { toast(res?.error === 'too_fast' ? 'Slow down a little' : "Couldn't send that", 'info', 1400); return false; }
    return true;
  }

  onNotice(n) {
    if (n.k === 'bag_full') toast(`🎒 Bag full — no room for more ${n.res}. Upgrade your bag in the inventory.`, 'warn', 3000);
    else if (n.k === 'infected') {
      this.hud.flash('🦠 You got bitten — you are infected!', 'bad', 3000);
      toast(n.have ? `Use an antidote within ${n.t}s or you turn!` : `Find an antidote within ${n.t}s (houses, car wrecks) or you turn!`, 'bad', 5000);
      this.audio.play('hurt');
    } else if (n.k === 'vehicle_broken') { toast('💥 Your vehicle broke down! It repairs slowly while parked.', 'bad', 3000); this.audio.play('error'); }
  }

  /** Get on / off your vehicle. */
  ride() {
    if (!this.alive) return;
    const v = this.you?.veh;
    if (!v?.seat && !v?.ride && !(v && Object.keys(v.own).length) && !this._driverNear()) { toast('Build a motorcycle or car at a Crafting Station first — or hop in a friend\'s', 'info', 2400); return; }
    this.cancelBuild();
    this.act({ t: 'vehicle', what: 'ride' }).then((r) => { if (r.ok) this.audio.play(r.riding || r.seat ? 'build' : 'click'); });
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
    this.act({ t: 'cure' }).then((r) => { if (r.ok) { toast('💉 Cured!', 'good', 1800); this.audio.play('revive'); } });
  }

  async chat(i) {
    const res = await this.socket.request('game:chat', { i });
    if (!res?.ok && res?.error === 'too_fast') toast('Slow down a little', 'info', 1200);
  }

  async pickPerk(id) {
    const r = await this.act({ t: 'perk', id });
    if (r?.ok) { toast(`Ability: ${PERKS[id].name}`, 'good', 1800); this.audio.play('level'); }
  }

  _near(x, y, r = 700) {
    return Math.abs(x - this.camera.x) < r && Math.abs(y - this.camera.y) < r;
  }

  /**
   * Turrets send no fx of their own: a new projectile that starts just in front of a turret's
   * barrel was fired by it, so the turret gets its recoil, aim and muzzle flash.
   */
  _turretShot(pr) {
    const c = Math.cos(pr.aim), s = Math.sin(pr.aim);
    let best = null, bestAlong = 1e9;
    for (const b of this.cw.buildings.values()) {
      if (!BUILDINGS[b.type].turret) continue;
      const dx = pr.x - b.x, dy = pr.y - b.y, along = dx * c + dy * s;
      if (along < 8 || along > 120 || along >= bestAlong || Math.abs(dy * c - dx * s) > 9) continue;
      best = b; bestAlong = along;
    }
    if (!best) return;
    for (const p of this.drawPlayers) { // a player's bullet that merely lines up with a turret
      const dx = pr.x - p.x, dy = pr.y - p.y, along = dx * c + dy * s;
      if (along > 0 && along < bestAlong && Math.abs(dy * c - dx * s) < 10) return;
    }
    best.fired = this.time; best.aim = best.aimT = pr.aim;
    const barrel = TURRET_BARREL[best.type][0];
    pr.x0 = best.x + c * barrel; pr.y0 = best.y + s * barrel;
    if (pr.row[1] === 0 && this._near(best.x, best.y)) this.effects.add('flash', best.x, best.y, 0.08, { a: pr.aim, w: best.type });
  }

  /** Shake the screen, more when (x, y) is close to the camera. Off with reduced motion or in Settings. */
  _shakeAt(x, y, amount) {
    if (this._calm || this.settings.shake === false) return;
    const k = amount * Math.max(0, 1 - Math.hypot(x - this.camera.x, y - this.camera.y) / 650);
    if (k > this.shake) this.shake = Math.min(1, k);
  }

  /** Volume for a sound at (x, y): full next to the camera, fading with distance (never silent while near). */
  _volAt(x, y) { return Math.max(0.25, 1 - Math.hypot(x - this.camera.x, y - this.camera.y) / 750); }

  /** Recoil: jolt the view away from where you aim. Off with reduced motion or screen shake off. */
  _kick(aim, k) {
    if (this._calm || this.settings.shake === false || !k) return;
    this.kickX -= Math.cos(aim) * k; this.kickY -= Math.sin(aim) * k;
    const m = Math.hypot(this.kickX, this.kickY);
    if (m > 14) { this.kickX *= 14 / m; this.kickY *= 14 / m; }
  }

  // ---- your own attacks (shown instantly; the server confirms or corrects) ------------------------------
  /** A shot of ours: muzzle flash on our gun, the gun's sound, a spent shell and recoil. */
  localShot(id, aim) {
    const me = this.entities.get(this.me);
    if (!me) return;
    me.attacked(false);
    const fx = this.effects;
    if (!NO_FLASH.has(id)) fx.add('flash', me.x, me.y, 0.09, { a: aim, w: id, ent: me });
    else if (id === 'rocket_launcher') fx.add('dust', me.x - Math.cos(aim) * 18, me.y - Math.sin(aim) * 18, 0.6, { r: 22, lift: LIFT, seed: this.time });
    this.audio.play(SHOT_SOUND[id] ?? 'shot', { rate: 0.95 + Math.random() * 0.1 });
    const shell = CASING[id];
    if (shell) {
      const side = aim + Math.PI / 2 + (Math.random() - 0.5) * 0.7;
      fx.add('casing', me.x + Math.cos(aim) * 10, me.y + Math.sin(aim) * 10, 0.9, { a: side, v: 60 + Math.random() * 50, r0: Math.random() * 6, spin: 14 + Math.random() * 10, shell: shell.shell, size: shell.size });
    }
    this._kick(aim, KICK[id] ?? 2);
  }

  /** A melee swing of ours: the swing arc, its whoosh, and a thwack right away if it visibly connects. */
  localSwing(aim) {
    const me = this.entities.get(this.me);
    if (!me) return;
    me.attacked(true);
    const w = WEAPONS[this.you?.cur] ?? WEAPONS.bat;
    this.effects.add('swing', me.x, me.y, 0.24, { a: aim, hit: false, ent: me, r: 26 + (w.range ?? 50) * 0.18 });
    this.audio.play('swing', { rate: 0.9 + Math.random() * 0.2 });
    // does the blade visibly reach a zombie (or an enemy)? same cone as the server's
    let hit = null;
    const inCone = (x, y, r) => {
      const dx = x - me.x, dy = y - me.y;
      if (Math.hypot(dx, dy) - r > (w.range ?? 50)) return false;
      const da = Math.atan2(Math.sin(Math.atan2(dy, dx) - aim), Math.cos(Math.atan2(dy, dx) - aim));
      return Math.abs(da) <= (w.arc ?? 1.4) / 2 + 0.2;
    };
    if (!this.you?.zombie) for (const z of this.zombies.values()) if (!z.dead && inCone(z.x, z.y, ZOMBIES[ZOMBIE_BY_ID[z.row[1]]]?.radius ?? 12)) { hit = z; break; }
    if (!hit) for (const p of this.drawPlayers) if (this._hostile(p) && inCone(p.x, p.y, 12)) { hit = p; break; }
    if (hit) {
      this.audio.play('thwack', { rate: 0.92 + Math.random() * 0.16 });
      const color = hit.row ? this.renderer.goo(hit.row[1], hit.row) : '#ff6b6b';
      this.effects.add('spark', hit.x, hit.y, 0.22, { seed: this.time * 13, color: '#fff3c8', n: 5, size: 1.2 });
      this.effects.add('goo', hit.x, hit.y, 0.3, { color, size: 0.7, row: this._frames & 1, lift: LIFT });
      this._kick(aim + Math.PI, 1.6); // a small lunge into the blow
    }
  }

  /** One of our bullets reached something (as we see it): an instant impact puff. The damage comes from the server. */
  tracerHit(t, target) {
    const fx = this.effects;
    if (t.row[1] === 1) return; // flames: the burning shows with the server's hits
    if (!target) { // a wall, rock or tree
      fx.add('spark', t.x, t.y, 0.2, { seed: t.x, color: '#fff3a8', n: 4, size: 0.7 });
      fx.add('puff', t.x, t.y, 0.4, { size: 0.42, up: 8, lift: LIFT, row: (t.x | 0) & 1 });
      return;
    }
    fx.add('spark', t.x, t.y, 0.2, { seed: t.x + t.y, color: target.row ? this.renderer.goo(target.row[1], target.row) : '#ff6b6b', n: 4, size: 0.8 });
  }

  /** A hit on a zombie: a flinch the way it was pushed, a damage number, and (yours) a hit marker and tick. */
  _onHit(e, near) {
    const fx = this.effects, a = this.audio, z = this.zombies.get(e.z), mine = e.s === this.me;
    const x = z ? z.x : e.x, y = z ? z.y : e.y; // on the zombie as you see it
    if (z) {
      z._hit = z._hitFx = this.time;
      if (e.a !== undefined) { z._ka = e.a; z._kick = Math.min(9, 2.5 + e.d / 14 + (e.c ? 3 : 0)); }
    }
    if (!near && !mine) return;
    this._damageNumber(e, x, y, mine);
    if (z && !e.b) {
      const goo = this.renderer.goo(z.row[1], z.row);
      fx.add('spark', x, y, 0.25, { seed: e.d + e.z, color: goo, n: mine ? 5 : 3, size: e.c ? 1.3 : 0.9 });
      if (e.c || (mine && e.d > 45)) fx.add('goo', x, y, 0.32, { color: goo, size: e.c ? 0.95 : 0.7, row: e.z & 1, lift: LIFT });
      if (mine && e.a !== undefined) this.renderer.addSplat(x, y, goo, 10 + Math.min(14, e.d / 6), e.a);
    }
    if (mine) {
      fx.add('hitmark', x, y, 0.2, { color: e.c ? '#ffd34d' : '#ffffff', big: !!e.c });
      a.play(e.c ? 'crit' : 'hitme', { rate: 0.94 + Math.random() * 0.12 });
      if (e.c) this._shakeAt(x, y, 0.12);
    } else a.play('hit', { vol: this._volAt(x, y) * 0.45, rate: 0.9 + Math.random() * 0.2 });
  }

  /** Damage numbers: bigger for bigger hits, gold for crits; hits on one zombie in the same instant add up (shotgun pellets). */
  _damageNumber(e, x, y, mine) {
    const prev = this._nums.get(e.z);
    if (prev && prev.kind === 'num' && prev.data?.zid === e.z && prev.data.src === e.s && prev.age < 0.1 && !!prev.data.crit === !!e.c) {
      const d = prev.data;
      d.dmg += e.d;
      d.text = d.crit ? `${d.dmg}!` : String(d.dmg);
      d.size = this._numSize(d.dmg, mine, d.crit);
      d.w1 = undefined;
      prev.age = 0; prev.x = x; prev.y = y - 10;
      return;
    }
    if (this._nums.size > 300) this._nums.clear();
    const n = this.effects.add('num', x, y - 10, e.c ? 0.85 : 0.6, {
      text: e.c ? `${e.d}!` : String(e.d), color: e.c ? '#ffd34d' : mine ? '#ffffff' : '#cfd8e2', size: this._numSize(e.d, mine, e.c),
      pop: e.c ? 0.5 : 0.18, dx: (Math.random() - 0.5) * 18, zid: e.z, src: e.s, dmg: e.d, crit: !!e.c,
    });
    if (n) this._nums.set(e.z, n);
  }

  _numSize(d, mine, crit) { return (mine ? 13 : 10.5) + Math.min(9, d / 15) + (crit ? 5 : 0); }

  /** A kill with your own weapon: red marker, crunch, a nudge of the screen, and the combo counter. */
  _ownKill(e, z) {
    const x = z?.x ?? e.x, y = z?.y ?? e.y;
    this.effects.add('hitmark', x, y, 0.32, { color: '#ff5a5f', big: true });
    this.audio.play('kill', { rate: 0.95 + Math.random() * 0.1 });
    this._shakeAt(x, y, 0.14);
    this._batchKills++;
    if (e.n >= 2) this._combo(e.n);
  }

  _combo(n) {
    const me = this.entities.get(this.me);
    if (!me) return;
    const tier = n >= 20 ? 4 : n >= 15 ? 3 : n >= 10 ? 2 : n >= 5 ? 1 : 0, color = COMBO_TIER[tier];
    if (this._comboFx?.data?.combo) this._comboFx.age = this._comboFx.ttl; // the new count replaces the old one
    this._comboFx = this.effects.add('num', me.x, me.y - 56, 0.9, { text: `COMBO ×${n}`, color, size: 14 + tier * 2.5, pop: 0.55, rise: 10, combo: true }); // above the name tag
    const call = CALLOUT[n];
    if (call) {
      this.effects.add('num', me.x, me.y - 82, 1.6, { text: call, color, size: 22 + tier * 2, pop: 0.6, rise: 16 });
      this.audio.play('combo2');
    } else this.audio.play('combo', { rate: 1 + Math.min(0.6, n * 0.04), vol: 0.8 });
  }

  _multiKill(n) {
    const me = this.entities.get(this.me);
    if (!me) return;
    const text = n === 2 ? 'DOUBLE KILL!' : n === 3 ? 'TRIPLE KILL!' : `MULTI KILL ×${n}!`;
    this.effects.add('num', me.x, me.y - 108, 1.4, { text, color: '#7be8ff', size: 19 + Math.min(6, n), pop: 0.6, rise: 14 });
    this.audio.play('combo2');
  }

  /** Dust where a dash starts and speed lines that follow the dasher. */
  _dashFx(x, y, a, who) {
    this.effects.add('dust', x, y, 0.5, { r: 20, seed: x + y });
    this.effects.add('streak', x, y, 0.28, { a, len: 28, ent: who ?? null });
  }

  /** Dash (Shift / the Dash button): the next few input steps carry the request; the server dashes once. */
  dash() {
    if (!this.alive || this.ended || this.build) return;
    this._dashReq = 3;
  }

  /** A heads-up when the build phase starts and the next wave brings a horde or raiders. */
  _waveIntel(w) {
    if (w.ph !== 0 || (!w.hd && !w.rd) || this._intelFor === w.n) return;
    this._intelFor = w.n;
    const parts = [];
    if (w.hd) parts.push(`a horde from the ${COMPASS[w.hd[2]]}`);
    if (w.rd) parts.push(`${w.rd[3]} raiders from the ${COMPASS[w.rd[2]]}`);
    setTimeout(() => this.running && toast(`🛡 Wave ${w.n} brings ${parts.join(' and ')} — build up that side!`, 'warn', 6000), 2600);
  }

  /** The player an fx event at (x, y) came from (fx events carry a position, not always an id). */
  _playerAt(x, y) {
    let best = null, bd = 30 * 30;
    for (const p of this.drawPlayers) { const dx = p.x - x, dy = p.y - y, d = dx * dx + dy * dy; if (d < bd) { bd = d; best = p; } }
    return best;
  }

  onFx(e) {
    const fx = this.effects, a = this.audio, near = this._near(e.x, e.y);
    switch (e.f) {
      case 'shot': {
        if (e.p === this.me) { // ours: normally already on screen since the moment we fired
          if (!this.lc.serverAttack(false)) { const me = this.entities.get(this.me); if (me) this.lc.launch(e.w, me.x, me.y, e.a, true); }
          break;
        }
        if (!near) break;
        const who = e.h !== undefined ? this.humanEnts.get(e.h) ?? null // a survivor
          : (e.p !== undefined ? this.entities.get(e.p) : null) ?? this._playerAt(e.x, e.y);
        if (!NO_FLASH.has(e.w)) fx.add('flash', e.x, e.y, 0.09, { a: e.a, w: e.w, ent: who });
        who?.attacked(false);
        a.play(SHOT_SOUND[e.w] ?? 'shot', { vol: this._volAt(e.x, e.y) * 0.7, rate: 0.95 + Math.random() * 0.1 });
        break;
      }
      case 'swing': {
        if (e.p === this.me) { if (!this.lc.serverAttack(true)) this.localSwing(e.a); break; }
        if (!near) break;
        const who = (e.p !== undefined ? this.entities.get(e.p) : null) ?? this._playerAt(e.x, e.y);
        fx.add('swing', e.x, e.y, 0.24, { a: e.a, hit: e.hit, ent: who });
        who?.attacked(true);
        a.play('swing', { vol: this._volAt(e.x, e.y) * 0.8 });
        break;
      }
      case 'hit': this._onHit(e, near); break;
      case 'dash': {
        const who = this.entities.get(e.p);
        if (who) { who.dashA = e.a; who.dashUntil = this.time + 0.3; }
        if (e.p === this.me || !near) break; // ours was shown when we pressed it
        this._dashFx(e.x, e.y, e.a, who);
        a.play('dash', { vol: this._volAt(e.x, e.y) * 0.6 });
        break;
      }
      case 'hurt': {
        fx.add('num', e.x, e.y - 12, 0.8, { text: `-${e.d}`, color: '#ff6b6b', size: e.p === this.me ? 17 : 13 });
        const victim = this.entities.get(e.p);
        if (victim) victim.hurt = 0.2;
        if (e.p === this.me) {
          this.hurtFlash = Math.min(0.8, this.hurtFlash + 0.45);
          this._shakeAt(e.x, e.y, 0.3);
          a.play('hurt');
          if (this.settings.vibrate !== false) navigator.vibrate?.(35);
        }
        break;
      }
      case 'zdie': {
        const z = this.zombies.get(e.z), mine = e.s === this.me;
        if (z) z.dead = true; // it is drawn 100 ms in the past: hide it now, the corpse takes over
        this._nums.delete(e.z);
        if (mine) this._ownKill(e, z);
        if (near) {
          this.renderer.addRemains(e.x, e.y, e.t, z, e.a !== undefined ? { a: e.a, d: mine ? 26 : 18 } : null);
          const boss = e.t === 4, sz = boss ? 2.6 : ZOMBIE_BY_ID[e.t] === 'brute' ? 1.6 : 1.1, zx = z?.x ?? e.x, zy = z?.y ?? e.y, color = this.renderer.goo(e.t, z?.row);
          fx.add('goo', zx, zy, boss ? 0.7 : 0.45, { color, size: sz * (mine ? 1.15 : 1), row: e.z & 1, flip: (e.z & 2) > 0, lift: boss ? 26 : 10, keep: true });
          fx.add('spark', zx, zy, 0.45, { seed: e.z, color, size: sz * 1.1, n: mine ? 9 : 6 });
          if (boss) {
            for (let i = 0; i < 4; i++) fx.add('goo', zx + Math.cos(i * 1.7) * 34, zy + Math.sin(i * 1.7) * 24, 0.6 + i * 0.12, { color, size: 1.5, row: i & 1, lift: 14 });
            fx.add('dust', zx, zy, 1.1, { r: 95, seed: e.z });
            this._shakeAt(e.x, e.y, 0.9);
          }
          if (!mine) a.play('zdie', { vol: this._volAt(e.x, e.y) });
        }
        break;
      }
      case 'block': // a shielder's shield stopped most of a hit
        if (near) { fx.add('spark', e.x, e.y, 0.3, { seed: e.x + e.y, color: '#dfe6ee', n: 5 }); fx.add('num', e.x, e.y - 10, 0.5, { text: 'BLOCK', color: '#c7d2de', size: 11 }); }
        break;
      case 'split': fx.add('ring', e.x, e.y, 0.5, { color: '#d9a0dc', r: 40 }); if (near) fx.add('goo', e.x, e.y, 0.5, { color: '#c765cf', size: 1.7 }); break;
      case 'perk': fx.add('ring', e.x, e.y, 0.8, { color: '#f5c23a', r: 46 }); fx.add('stars', e.x, e.y, 0.9, { n: 6, r: 38 }); break;
      case 'infect': fx.add('ring', e.x, e.y, 0.6, { color: '#8fdc5a', r: 36 }); break;
      case 'cure': fx.add('ring', e.x, e.y, 0.8, { color: '#7be8ff', r: 50 }); fx.add('plus', e.x, e.y, 1, { color: '#7be8ff' }); fx.add('num', e.x, e.y - 18, 1, { text: 'CURED', color: '#7be8ff', size: 15 }); break;
      case 'turn':
        fx.add('ring', e.x, e.y, 0.9, { color: '#5fae3a', r: 70 });
        fx.add('goo', e.x, e.y, 0.6, { color: '#7bc043', size: 1.5, lift: LIFT });
        fx.add('dust', e.x, e.y, 0.8, { r: 34, kind: 'smoke', seed: e.x });
        if (near) { this._shakeAt(e.x, e.y, 0.4); a.play('zdie'); }
        break;
      case 'plant': fx.add('ring', e.x, e.y, 0.9, { color: '#ff5a5f', r: 60 }); if (near) a.play('build'); break;
      case 'defuse': fx.add('ring', e.x, e.y, 0.9, { color: '#7be8ff', r: 60 }); fx.add('num', e.x, e.y - 18, 1.2, { text: 'DEFUSED', color: '#7be8ff', size: 16 }); a.play('revive'); break;
      case 'boom': // an exploder blew up (or a grenade, or the bomb)
        fx.add('boom', e.x, e.y, e.big ? 1.7 : 0.8, { r: e.r });
        if (e.big) { this._shakeAt(this.camera.x, this.camera.y, 1); a.play('boom'); }
        if (near) {
          fx.add('debris', e.x, e.y, 1, { mat: 'dirt', n: 10, size: 4, r: Math.min(130, e.r), seed: e.x });
          this.renderer.addScorch(e.x, e.y, e.r * 0.75);
          this.renderer.addFlashLight(e.x, e.y, e.r * 2.6, '#ff9a3d', 0.5);
          this._shakeAt(e.x, e.y, 0.7);
          a.play('boom');
        }
        break;
      case 'slam': // boss ground slam
        fx.add('ring', e.x, e.y, 0.5, { color: '#ff5a5f', r: e.r });
        fx.add('dust', e.x, e.y, 0.9, { r: e.r, seed: e.y, down: true, from: 0.5 });
        fx.add('debris', e.x, e.y, 1, { mat: 'dirt', n: 12, size: 4.4, r: e.r * 0.85, seed: e.x });
        if (near) { this.renderer.addScorch(e.x, e.y, e.r * 0.8, true); this._shakeAt(e.x, e.y, 0.8); a.play('slam'); }
        break;
      case 'windup': fx.add('ring', e.x, e.y, 0.9, { color: '#ff3b3b', r: e.r }); break;
      case 'mark': fx.add('mark', e.x, e.y, e.t ?? 1, { r: e.r, b: e.b }); if (e.b && near) a.play('swing'); break;
      case 'novawarn': fx.add('mark', e.x, e.y, e.t ?? 1.4, { r: e.r, i: e.i, color: '#4fc3ff' }); if (near) { this.hud.flash('⚡ Shock nova! Get close to it or far away', 'warn', 1600); a.play('boss'); } break;
      case 'nova':
        fx.add('nova', e.x, e.y, 0.6, { i: e.i ?? 90, r: e.r });
        fx.add('spark', e.x, e.y, 0.5, { seed: e.x, color: '#bff3ff', n: 14, size: 2.6 });
        if (near) { this.renderer.addFlashLight(e.x, e.y, e.r * 1.6, '#7be8ff', 0.6); this._shakeAt(e.x, e.y, 0.8); a.play('slam'); }
        break;
      case 'dig': fx.add('dust', e.x, e.y, 0.9, { r: 60, seed: e.z }); fx.add('debris', e.x, e.y, 0.9, { mat: 'dirt', n: 12, size: 4.5, r: 55, seed: e.y }); if (near) a.play('gather'); break;
      case 'erupt':
        fx.add('dust', e.x, e.y, 0.9, { r: e.r, seed: e.y, down: true, from: 0.4 });
        fx.add('debris', e.x, e.y, 1.1, { mat: 'dirt', n: 16, size: 5, r: e.r, seed: e.x });
        fx.add('ring', e.x, e.y, 0.5, { color: '#ff5a5f', r: e.r });
        if (near) { this.renderer.addScorch(e.x, e.y, e.r * 0.8, true); this._shakeAt(e.x, e.y, 1); a.play('slam'); }
        break;
      case 'firering': fx.add('ring', e.x, e.y, 0.6, { color: '#ff8a2a', r: 120 }); if (near) { this.renderer.addFlashLight(e.x, e.y, 220, '#ff8a2a', 0.5); a.play('boom'); } break;
      case 'fuse': fx.add('ring', e.x, e.y, 0.9, { color: '#ffb067', r: 40 }); break;
      case 'summon': fx.add('ring', e.x, e.y, 0.7, { color: '#b27bff', r: 90 }); break;
      case 'spark': fx.add('spark', e.x, e.y, 0.3, { seed: e.x, color: '#fff3a8' }); break;
      case 'frost':
        fx.add('ring', e.x, e.y, 0.7, { color: '#9fe6ff', r: e.r });
        if (near) { fx.add('dust', e.x, e.y, 0.7, { r: e.r * 0.9, kind: 'snow', seed: e.x + e.y, down: true, from: 0.45, a: 0.42, k: 0.7 }); a.play('frost'); }
        break;
      case 'spike': case 'zap': fx.add('spark', e.x, e.y, 0.3, { seed: e.y, color: e.f === 'zap' ? '#7be8ff' : '#ffd0a0' }); break;
      case 'gather':
        fx.add('num', e.x, e.y - 12, 0.9, { text: `+${e.n}`, color: RES_COLOR[e.res] ?? '#fff', size: 14, icon: e.res });
        if (near) { fx.add('debris', e.x, e.y, 0.7, { mat: CHIPS[e.res] ?? 'wood', n: 5, size: 3, r: 26, lift: LIFT, seed: this.time * 7 }); a.play('gather'); }
        break;
      case 'loot': {
        fx.add('ring', e.x, e.y, 0.6, { color: e.rare ? '#b27bff' : '#ffd34d', r: 36 });
        if (e.p !== this.me) break; // what someone else found is their business
        fx.add('stars', e.x, e.y, 0.8, { n: e.rare ? 8 : 4, r: e.rare ? 44 : 30, size: 11 });
        (e.found ?? []).forEach(([r, n], i) => fx.add('num', e.x, e.y - 14 - i * 15, 1.3, { text: `+${n}${RES_COLOR[r] ? '' : ` ${r}`}`, color: RES_COLOR[r] ?? '#c7e0ff', size: 13, icon: RES_COLOR[r] ? r : undefined }));
        if (e.item === 'antidote') toast('💉 Found an antidote!', 'good', 2400);
        else if (e.item === 'medkit') toast('🩹 Found a medkit: +35 HP', 'good', 2000);
        else if (e.item) toast(`🎁 Found a ${WEAPONS[e.item]?.name ?? e.item}!`, 'good', 2600);
        else if (!(e.found ?? []).length) toast('Nothing useful in here (or your bag is full)', 'info', 1800);
        a.play('pickup');
        break;
      }
      case 'zshot':
        if (near) { if (!e.k) fx.add('flash', e.x, e.y, 0.08, { a: e.a, w: 'smg' }); a.play(e.k ? 'swing' : 'shot'); }
        break;
      case 'scream': fx.add('ring', e.x, e.y, 0.9, { color: '#f4f0e6', r: e.r }); fx.add('ring', e.x, e.y, 0.6, { color: '#ff9a9a', r: e.r * 0.6 }); if (near) { if (!(this.time < this._screamT)) { this._screamT = this.time + 12; this.hud.flash('😱 A screamer is speeding the horde up!', 'warn', 1800); } a.play('boss'); } break; // several screamers: say it once
      case 'leap': if (near) fx.add('dust', e.x, e.y, 0.6, { r: 26, seed: e.z }); break;
      case 'ram': if (near) { fx.add('spark', e.x, e.y, 0.3, { seed: e.z, color: '#ffffff', n: 6 }); this._shakeAt(e.x, e.y, 0.25); a.play('hit'); } break;
      case 'zport': if (near) fx.add('dust', e.x, e.y, 0.6, { r: 30, seed: e.z }); break;
      case 'vehicle': fx.add('ring', e.x, e.y, 0.4, { color: e.on ? '#7be8ff' : '#ffffff', r: 34 }); break;
      case 'hhurt': { const h = this.humanEnts.get(e.h); if (h) h.hurt = 0.2; break; }
      case 'hdie': fx.add('disc', e.x, e.y, 0.6, { color: '#7be8ff', r: 40 }); break;
      case 'build': fx.add('ring', e.x, e.y, 0.4, { color: '#ffffff', r: 34 }); if (near) fx.add('dust', e.x, e.y + 8, 0.5, { r: 26, seed: e.x }); if (near) a.play('build'); break;
      case 'upgrade': fx.add('ring', e.x, e.y, 0.6, { color: '#7bd957', r: 44 }); if (near) fx.add('stars', e.x, e.y, 0.8, { n: 5, r: 34, size: 11 }); fx.add('num', e.x, e.y - 14, 0.9, { text: 'UPGRADED', color: '#7bd957', size: 13 }); if (near) a.play('upgrade'); break;
      case 'repair': fx.add('plus', e.x, e.y, 0.9, { color: '#8df08a', r: 20 }); break;
      case 'bdie': { // a building was destroyed: it collapses in dust and splinters
        const r = 26 + (e.w ?? 1) * 10;
        const mat = this.cw.madeOf(e.x, e.y);
        fx.add('dust', e.x, e.y, 0.9, { r: r * 1.3, seed: e.x });
        fx.add('debris', e.x, e.y, 1.1, { mat, n: 11, size: 4.5, r: r * 1.2, seed: e.y });
        if (near) { this.renderer.addRubble(e.x, e.y, (e.w ?? 1) > 1, mat); this._shakeAt(e.x, e.y, 0.45); a.play('boom'); }
        break;
      }
      case 'gold': fx.add('num', e.x, e.y - 14, 1, { text: `+${e.n}`, color: '#ffd34d', size: 14, icon: 'gold' }); break;
      case 'level':
        fx.add('ring', e.x, e.y, 0.9, { color: '#ffd34d', r: 60 });
        { const pl = this.entities.get(e.p); if (pl) pl.lv = e.l; }
        fx.add('stars', e.x, e.y, 1.1, { n: 9, r: 54 });
        if (e.p === this.me) { fx.add('num', e.x, e.y - 20, 1.4, { text: `LEVEL ${e.l}!`, color: '#ffd34d', size: 20 }); a.play('level'); }
        break;
      case 'down': fx.add('ring', e.x, e.y, 0.8, { color: '#ff5a5f', r: 50 }); if (e.p === this.me || near) a.play('down'); break;
      case 'die': fx.add('disc', e.x, e.y, 0.6, { color: '#ff5a5f', r: 40 }); break;
      case 'respawn': fx.add('ring', e.x, e.y, 0.8, { color: '#7bd957', r: 50 }); break;
      case 'revive': fx.add('ring', e.x, e.y, 0.9, { color: '#7bd957', r: 56 }); fx.add('plus', e.x, e.y, 1.1, { color: '#8df08a', r: 20 }); fx.add('num', e.x, e.y - 18, 1, { text: 'REVIVED', color: '#7bd957', size: 15 }); a.play('revive'); break;
      case 'boss': {
        const v = BOSS_VARIANTS[e.v ?? 0];
        this.hud.flash(v?.big ? `⚠ ${v.name}: ${v.attack.toLowerCase()}` : `⚠ ${v?.name ?? 'A boss'} approaches!`, 'bad', v?.big ? 5500 : 4000);
        a.play(v?.big ? 'roar' : 'boss');
        break;
      }
      default: break;
    }
  }

  onEnd(results) {
    if (this.ended) return;
    this.ended = true;
    this.resultsOpen = true;
    this.btn.fire = this.btn.use = false;
    this.cancelBuild();
    this.buildMenu.hide(); this.inventory.hide(); this.deselect();
    const won = showResults(this.root, results, {
      me: this.me, face: this.hud.face.who,
      onContinue: () => { this.resultsOpen = false; this.onContinue?.(); },
      onLeave: () => { this.resultsOpen = false; this.onLeave?.(); },
    });
    this.audio.play(won ? 'win' : 'lose');
    this._showRewards();
  }

  /** Server-computed account rewards (signed-in players only), shown on the scoreboard. */
  onRewards(r) {
    this.rewards = r;
    this._showRewards();
  }

  _showRewards() {
    const r = this.rewards;
    const card = this.root.querySelector('.results-card');
    if (!r?.applied || !card || card.querySelector('.rewards')) return;
    const bits = [`+${r.xp} XP`, `+${r.coins} coins`, `Level ${r.level}`];
    const p = document.createElement('p');
    p.className = 'rewards';
    p.textContent = `${bits.join(' · ')}${r.leveled_up ? ' · LEVEL UP!' : ''}`;
    card.querySelector('.table-wrap').after(p);
    if (r.rank) {
      const d = r.rank.delta;
      const line = document.createElement('p');
      line.className = 'reward-rank';
      line.append(rankBadge(r.rank.rp));
      const n = document.createElement('span');
      n.className = d >= 0 ? 'up' : 'down';
      n.textContent = `${d >= 0 ? '+' : ''}${d} RP${r.rank.name !== r.rank.before ? (d >= 0 ? ' — RANK UP!' : ' — rank down') : ''}`;
      line.append(n);
      p.after(line);
    }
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
    this.audio.play('click');
  }

  // ---- player commands ----------------------------------------------------------------------------
  async act(payload, { silent = false } = {}) {
    const res = await this.socket.request('game:action', payload);
    if (!res?.ok) {
      if (!silent) toast(REASON_TEXT[res?.error] ?? `Can't do that (${res?.error ?? 'error'})`, 'bad', 2200);
      this.audio.play('error');
    }
    return res;
  }

  get alive() { return !this.you || this.you.st === 0; }

  setWeapon(id) {
    if (!this.alive || !this.you?.owned.includes(id) || this.you.cur === id) return;
    this.lc.switching(id);
    this.act({ t: 'weapon', w: id }, { silent: true });
    this.audio.play('click');
  }

  reload() { if (this.alive) { this.lc.reloadAsked(); this.act({ t: 'reload' }, { silent: true }); } }

  buy(what, item) { return this.act({ t: 'buy', what, item }).then((r) => { if (r.ok) this.audio.play('pickup'); }); }

  manage(kind, id) {
    return this.act({ t: kind, id }).then((r) => { if (r.ok && kind === 'demolish') this.deselect(); });
  }

  // ---- UI state: build mode, selection, sheets -------------------------------------------------------
  toggleBuildMenu() {
    if (this.ended) return;
    if (this.build) { this.cancelBuild(); return; }
    this.inventory.hide(); this.deselect();
    if (this.buildMenu.open) this.buildMenu.hide(); else this.buildMenu.show();
  }

  toggleInventory() {
    if (this.ended) return;
    this.buildMenu.hide(); this.cancelBuild();
    if (this.inventory.open) this.inventory.hide(); else this.inventory.show();
  }

  startBuild(type) {
    this.buildMenu.hide();
    this.deselect();
    const [w, h] = buildingSize(type, 0);
    this.build = { type, rot: 0, tx: 0, ty: 0, w, h, ok: false, reason: null };
    const me = this.entities.get(this.me);
    const a = this.localAim;
    this.pv.x = (me?.x ?? 0) + Math.cos(a) * 72;
    this.pv.y = (me?.y ?? 0) + Math.sin(a) * 72;
    this.dragTile = -1;
    this.audio.play('click');
  }

  cancelBuild() {
    this.build = null;
    this.hud.placeBar.hidden = true;
    this.hud.placeInfo.hidden = true;
  }

  rotate() {
    const b = this.build;
    if (!b || BUILDINGS[b.type].size[0] === BUILDINGS[b.type].size[1]) return;
    b.rot = b.rot ? 0 : 1;
    [b.w, b.h] = buildingSize(b.type, b.rot);
  }

  placeAtPreview() {
    const b = this.build;
    if (!b || !this.alive) return;
    if (!b.ok) { toast(REASON_TEXT[b.reason] ?? 'Cannot build there', 'bad', 1800); this.audio.play('error'); return; }
    this.act({ t: 'build', type: b.type, tx: b.tx, ty: b.ty, rot: b.rot });
  }

  select(b) {
    this.selected = b;
    this.inspect.show(b);
    this.buildMenu.hide(); this.inventory.hide();
  }

  deselect() { this.selected = null; this.inspect.hide(); }

  escape() {
    if (this.resultsOpen) return;
    if (this.build) return this.cancelBuild();
    if (!this.hud.chatPanel.hidden) { this.hud.toggleChat(false); return; }
    if (this.buildMenu.open || this.inventory.open || this.inspect.open) { this.buildMenu.hide(); this.inventory.hide(); this.deselect(); return; }
    this.hud.togglePause();
  }

  onKey(code) {
    if (this.ended) return false;
    const wi = WEAPON_KEYS.indexOf(code);
    if (wi >= 0) { const id = this.you?.owned?.[wi]; if (id) this.setWeapon(id); return true; } // number keys pick from the weapons you own
    switch (code) {
      case 'KeyR': if (this.build) this.rotate(); else this.reload(); return true;
      case 'KeyB': this.toggleBuildMenu(); return true;
      case 'KeyI': case 'Tab': this.toggleInventory(); return true;
      case 'KeyT': this.hud.toggleChat(); return true;
      case 'Enter': this.hud.focusChatInput?.(); return true;
      case 'KeyV': this.ride(); return true;
      case 'ShiftLeft': case 'ShiftRight': this.dash(); return true;
      default: return false;
    }
  }

  onPointer(type, p) {
    if (this.ended) return;
    const wx = this.camera.screenToWorldX(p.x), wy = this.camera.screenToWorldY(p.y);
    if (this.build) {
      if (type === 'down' && !p.touch && p.button === 2) { this.cancelBuild(); return; }
      if (type === 'down' || (type === 'move' && (p.touch || this.input.mouse.down || true))) { this.pv.x = wx; this.pv.y = wy; }
      if (p.touch) return; // touch: use the Place button
      if (type === 'down' && p.button === 0) { this.dragTile = -1; this._computePreview(); this.placeAtPreview(); this.dragTile = this.build.tx * 100 + this.build.ty; }
      else if (type === 'move' && this.input.mouse.down && this.build.w * this.build.h === 1) {
        this._computePreview();
        const t = this.build.tx * 100 + this.build.ty;
        if (t !== this.dragTile && this.build.ok) { this.dragTile = t; this.placeAtPreview(); }
      } else if (type === 'up') this.dragTile = -1;
      return;
    }
    if (type === 'down' && !p.touch && p.button === 2) {
      const b = this.cw.buildingAt(wx, wy + LIFT) ?? this.cw.buildingAt(wx, wy); // what you see stands above its footprint
      if (b) this.select(b); else this.deselect();
    }
  }

  onTap(sx, sy) {
    if (this.ended || this.build) return;
    const wx = this.camera.screenToWorldX(sx), wy = this.camera.screenToWorldY(sy);
    const b = this.cw.buildingAt(wx, wy + LIFT) ?? this.cw.buildingAt(wx, wy);
    if (b) this.select(b); else this.deselect();
  }

  _computePreview() {
    const b = this.build, me = this.entities.get(this.me);
    b.tx = Math.max(0, Math.min(MAP_TILES - b.w, Math.round(this.pv.x / TILE_SIZE - b.w / 2)));
    b.ty = Math.max(0, Math.min(MAP_TILES - b.h, Math.round(this.pv.y / TILE_SIZE - b.h / 2)));
    const r = this.cw.previewPlacement(b.type, b.tx, b.ty, b.rot, me, this.you?.res);
    b.ok = !!r.ok && this.alive;
    b.reason = r.ok ? (this.alive ? null : 'not_alive') : r.reason;
  }

  canManage(b) { return b.team === this.myTeam; }

  nearCrafting() {
    if (this.init.mode === 'bomb') return (this.modeInfo?.buy ?? 0) > 0;
    const me = this.entities.get(this.me);
    if (!me) return false;
    for (const b of this.cw.buildings.values()) {
      if (b.type === 'crafting_station' && b.team === this.myTeam && Math.hypot(b.x - me.x, b.y - me.y) <= RULES.craftRange) return true;
    }
    return false;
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
      if (pr.row[1] <= 1) this._turretShot(pr); // bullets and flames only
    }
    this._updateEntities(dt);
    this.effects.update(dt);
    this.lc.update(dt);
    for (const b of this.cw.buildings.values()) if (b.hit > 0) b.hit -= dt;

    // camera: the local player, or (while dead / eliminated) the teammate being watched
    const local = this.entities.get(this.me);
    let focus = local;
    if (this.you && (this.you.st === 2 || this.you.st === 3)) {
      const list = this._watchable();
      let t = list.find((p) => p.id === this.specId);
      if (!t && list.length) { t = list[0]; this._watch(t.id); }
      focus = t ?? local;
      this.hud.setSpectating(t ? (t.tag ? `[${t.tag}] ${t.name}` : t.name) : null, list.length > 1);
    } else if (this.specId) { this.specId = null; this.hud.setSpectating(null); }
    if (focus && this.prediction) this.camera.follow(focus.x, focus.y, dt);

    // build preview / panels
    if (this.build) { this._computePreview(); }
    const res = this.you?.res ?? {};
    this.buildMenu.update(res);
    this.inspect.update(res, this.selected ? this.canManage(this.selected) : false);
    this.inventory.update(this.you, this.nearCrafting());
    this._syncBuildUi();

    // music follows the match: calm while building, battle during a wave, boss on a boss wave
    const pvpMode = this.init.mode === 'bomb' || this.init.mode === 'brawl';
    this.audio.setTrack(this.ended ? null : pvpMode ? (this.modeInfo?.b === 'planted' ? 'boss' : 'battle') : this.wave?.ph === 1 ? (this.wave.boss ? (isBigBossWave(this.wave.n) ? 'bigboss' : 'boss') : 'battle') : 'calm');
    this.audio.updateMusic();
    // mood: night falls while a wave attacks, a red edge when hurt or nearly dead
    this.night += ((this.init.special?.night ? 0.92 : this.wave?.ph === 1 && !pvpMode ? 1 : 0) - this.night) * (1 - Math.exp(-dt * 0.7));
    if (this.hurtFlash > 0) this.hurtFlash = Math.max(0, this.hurtFlash - dt * 2.4);
    const sc = this.scene;
    sc.time = this.time;
    sc.preview = this.build;
    sc.selected = this.selected;
    sc.showGrid = !!this.build;
    sc.night = this.night;
    sc.mode = this.modeInfo;
    sc.hurt = this.hurtFlash;
    sc.lowHp = !!this.you && this.you.st === 0 && this.you.hp / (this.you.maxHp || 100) < 0.3;
    this.renderer.showNames = this.settings.showNames;
    // screen shake: nudge the camera for this frame only
    let shx = 0, shy = 0;
    if (this.shake > 0) {
      this.shake = Math.max(0, this.shake - dt * 2);
      const m = this.shake * this.shake * 10;
      shx = Math.sin(this.time * 53.1) * m; shy = Math.cos(this.time * 41.7) * m;
    }
    if (this.kickX || this.kickY) { // recoil springs back quickly
      const k = Math.exp(-dt * 16);
      this.kickX *= k; this.kickY *= k;
      if (Math.abs(this.kickX) + Math.abs(this.kickY) < 0.05) this.kickX = this.kickY = 0;
      shx += this.kickX; shy += this.kickY;
    }
    this.camera.x += shx; this.camera.y += shy;
    this.renderer.render(this.camera, sc);
    this.camera.x -= shx; this.camera.y -= shy;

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
    if (this._slow >= 6 && lowerAutoQuality(this.settings)) {
      this._slow = 0;
      this.applyGraphics();
      toast(`Graphics lowered to ${this.renderer.quality} for smoother play`, 'info', 3500);
    }
  }

  _syncBuildUi() {
    const b = this.build, hud = this.hud;
    const touch = this.input.touchMode || this._coarse;
    hud.placeBar.hidden = !(b && touch);
    hud.placeInfo.hidden = !b;
    hud.layer.classList.toggle('building', !!b);
    if (b) {
      const d = BUILDINGS[b.type];
      hud.placeInfo.textContent = b.ok ? `${d.name} — ${touch ? 'press Place' : 'click to place · R rotate · right-click cancel'}` : `${d.name} — ${REASON_TEXT[b.reason] ?? 'cannot build here'}`;
      hud.placeInfo.className = `place-info ${b.ok ? 'ok' : 'bad'}`;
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

    // riding: vehicles move faster (the server applies the same multiplier)
    pred.pos.speedMult = this.you?.veh?.ride ? VEHICLES[this.you.veh.ride].speed : this.you?.zombie ? RULES.zombieSpeed : 1;
    this.cw.autoGates(pred.pos, this.myTeam);
    const k = this.input.keys;
    const wantFire = alive && !this.ended && !this.build && (this.input.mouse.down || this.btn.fire || k.has('Space'));
    const wantUse = alive && !this.ended && (this.btn.use || k.has('KeyE'));
    if (wantFire && this.input.touchMode && this.settings.aimAssist !== false && this.input.aimStick === null && !this.input.aimTouch.active) { // touch: aim assist at the nearest zombie
      const best = this._assistTarget(local);
      if (best) this.localAim = Math.atan2(best.y - local.y, best.x - local.x);
    }
    const riding = !!this.you?.veh?.ride;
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
      this._dashFx(local.x, local.y, a, local);
      this.audio.play('dash');
      this._kick(a + Math.PI, 2.5);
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

  /** Players we can hurt: other teams in PvP modes, and anyone on the other side of a zombie bite. */
  _hostile(p) {
    if (p.id === this.me || p.state !== 0) return false;
    const meZ = !!this.you?.zombie;
    if (meZ || p.zombie) return meZ !== !!p.zombie;
    const pvp = this.init.mode === 'competitive' || this.init.mode === 'brawl' || this.init.mode === 'bomb';
    return pvp && p.team !== this.myTeam;
  }

  /**
   * Aim assist (touch only, client-side aim — the server still validates every hit).
   * Guns: nearest zombie in range. Melee weapons and tools: a zombie right next to you first,
   * otherwise the nearest resource node this weapon can actually harvest (axe → trees, pickaxe → rock/iron).
   */
  _assistTarget(me) {
    const w = WEAPONS[this.you?.cur] ?? WEAPONS.pistol;
    const nearest = (iter, maxD, ok = () => true) => {
      let best = null, bd = maxD * maxD;
      for (const o of iter) { if (!ok(o)) continue; const dx = o.x - me.x, dy = o.y - me.y, d = dx * dx + dy * dy; if (d < bd) { bd = d; best = o; } }
      return best;
    };
    const targets = this.you?.zombie ? [] : [...this.zombies.values()];
    for (const p of this.drawPlayers) if (this._hostile(p)) targets.push(p);
    if (w.type === 'ranged') return nearest(targets, Math.min(520, w.range));
    const z = nearest(targets, w.range + 46);
    if (z && !w.tool) return z;
    if (w.gather) {
      const node = nearest(this.map.objects, w.range + 40, (o) => w.gather[o.kind] && !this.cw.isDead(o.id));
      if (node) return node;
    }
    return z;
  }

  /** "Use" prompt next to an unsearched crate or a survivor waiting for help. */
  _useHint() {
    const me = this.entities.get(this.me);
    let text = '';
    if (me && this.alive && !this.build) {
      const key = this.input.touchMode ? 'Use' : 'E';
      const m = this.modeInfo;
      const crate = this.you?.zombie ? null : this.cw.crateNear(me.x, me.y, RULES.interactRange);
      if (m?.k === 'bomb' && m.pr > 0) text = `${this.myTeam === 't' ? 'Planting' : 'Defusing'}… ${m.pr}%`;
      else if (m?.k === 'bomb' && this.you?.bomb && this.map.sites?.some((st) => Math.hypot(st.x - me.x, st.y - me.y) < BOMB.siteRadius)) text = `Hold ${key}: plant the bomb`;
      else if (m?.k === 'bomb' && this.myTeam === 'ct' && m.b === 'planted' && m.bx !== null && Math.hypot(m.bx - me.x, m.by - me.y) < BOMB.defuseRange) text = `Hold ${key}: defuse the bomb`;
      else if (this.humans.some((h) => h.stranded && Math.hypot(h.x - me.x, h.y - me.y) < 90)) text = `${key}: rescue survivor`;
      else if (crate) text = `${key}: ${crate.kind === 'wreck' ? 'search wreck' : 'search crate'}`;
      else if (!this.you?.veh?.ride && !this.you?.veh?.seat && !this.you?.zombie && this._driverNear()) text = `${key}: hop in`;
    }
    this.hud.setHint(text);
  }

  /** Survivors: drawn like players, from their interpolated snapshot rows. */
  _updateHumans(dt) {
    const out = this.humans;
    out.length = 0;
    for (const [id, h] of this.humanRows) {
      let ent = this.humanEnts.get(id);
      if (!ent) {
        ent = new ClientPlayer({ id: `h${id}`, name: 'Survivor', color: '#8a9aa8', hat: id % 2 ? 'bandana' : 'cap' }, id);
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
          ent.state = this.you.st; ent.hp = this.you.hp; ent.maxHp = this.you.maxHp; ent.wi = WEAPON_ORDER.indexOf(this.you.cur); ent.vehicle = this.you.veh?.ride ? VEHICLE_ORDER.indexOf(this.you.veh.ride) + 1 : 0;
          ent.zombie = !!this.you.zombie; ent.infected = this.you.inf > 0; ent.seated = !!this.you.veh?.seat; ent.bomb = !!this.you.bomb; ent.armor = !!this.you.armor;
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
        if (row) ent.wi = row[6] ?? 0;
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
    ent.zombie = (f & 64) !== 0; ent.infected = (f & 128) !== 0; ent.seated = (f & 256) !== 0; ent.bomb = (f & 512) !== 0; ent.armor = (f & 1024) !== 0;
  }
}

export { WORLD_SIZE, WEAPONS, RES };
