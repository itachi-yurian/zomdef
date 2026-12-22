import { generateMap, WORLD_SIZE, TILE_SIZE, ZOMBIE_BY_ID, WEAPON_ORDER, PLAYER_COLORS } from '@zd/shared';
import { getAssets } from '../core/AssetManager.js';
import { Camera } from '../core/Camera.js';
import { Effects } from '../core/Effects.js';
import { Renderer, tierFor } from '../core/Renderer.js';
import { ClientWorld } from '../systems/ClientWorld.js';
import { ClientPlayer } from '../entities/Player.js';
import { graphicsLevel } from './Settings.js';

const MAX_DPR = { low: 1, medium: 1.5, high: 2 }; // as in Game.applyGraphics
const SQUAD = [ // who defends the menu base: tile offset from the centre, weapon, hat and colour
  { x: -2.2, y: 2.4, w: 'assault_rifle', hat: 'cap', c: 0 }, { x: 1.6, y: -2.6, w: 'shotgun', hat: 'none', c: 1 },
  { x: 0.4, y: 3.0, w: 'smg', hat: 'none', c: 2 }, { x: -2.6, y: -1.4, w: 'sniper_rifle', hat: 'cowboy', c: 3 },
];
const turn = (a) => a - Math.round(a / (Math.PI * 2)) * Math.PI * 2;

/**
 * Living menu backdrop drawn with the real game renderer: a small fortified base on a generated
 * map, defended against zombies shambling towards it. Purely decorative and cheap — it renders at most
 * ~30 fps, only while the menu is visible, and draws a single still frame when the player prefers
 * reduced motion or picked Low graphics. It also decides which sprite resolution the app fetches
 * and has the sheets of the next match loaded ahead of time.
 */
export class MenuScene {
  constructor(host, settings) {
    this.host = host;
    this.settings = settings;
    this.canvas = document.createElement('canvas');
    this.canvas.setAttribute('aria-hidden', 'true');
    host.append(this.canvas);
    const assets = getAssets();
    this.assets = assets;
    this.map = generateMap(20261219);
    this.world = new ClientWorld(this.map);
    this.renderer = new Renderer(this.canvas, assets, this.map);
    this.renderer.showNames = false;
    this.renderer.autoTier = false; // the match decides (see _pickTier)
    this.effects = new Effects();
    this.camera = new Camera();
    this.camera.setZoom(1.3);
    const c = Math.floor(WORLD_SIZE / TILE_SIZE / 2);
    this.center = { x: c * TILE_SIZE, y: c * TILE_SIZE };
    this.focus = { x: 0.5, y: 0.5 }; // where on the screen the base stands (the layout leaves a gap for it)
    this._base(c);
    this.zombies = new Map();
    this.players = SQUAD.map((s, i) => {
      const p = new ClientPlayer({ id: `m${i}`, name: '', color: PLAYER_COLORS[s.c], hat: s.hat, skin: 'none' }, i);
      p.x = this.center.x + s.x * TILE_SIZE; p.y = this.center.y + s.y * TILE_SIZE;
      p.wi = WEAPON_ORDER.indexOf(s.w); p.cd = i * 0.4; p.aim = i * 1.6;
      return p;
    });
    this.t = 0;
    this.last = 0;
    this.running = false;
    this._pickTier();
    this._onResize = () => this.resize();
    window.addEventListener('resize', this._onResize);
    this.resize();
    assets.bank.load(assets.essentials(), 1).then(() => { if (!this.animated) this.draw(0); this._whenSettled(); });
  }

  /** Fetch the sprite resolution the next match will want on this screen. */
  _pickTier() {
    const q = graphicsLevel(this.settings), cam = new Camera();
    cam.resize(window.innerWidth, window.innerHeight);
    this.assets.bank.setTier(tierFor(q, Math.min(MAX_DPR[q], window.devicePixelRatio || 1) * cam.scale, ''));
  }

  /** Everything the menu shows is there (the ground is painted piece by piece): fade it in, then fetch what a match may need later on. */
  async _whenSettled() {
    for (let i = 0; i < 120 && !this.renderer.settled(this.camera); i++) { if (!this.animated) this.draw(0); await new Promise((r) => { setTimeout(r, 50); }); }
    this.host.classList.add('ready');
    clearTimeout(this._later);
    this._later = setTimeout(() => { for (const n of this.assets.extras()) this.assets.sheet(n, 5); }, 2500);
  }

  _base(c) {
    let id = 1;
    const add = (type, tx, ty, lv = 1, rot = 0) => {
      const b = { id: `m${id++}`, type, tx, ty, rot, lv, hp: 100, mx: 100, team: 0, owner: null, open: false };
      this.world.addBuilding(b).born = -2; // no pop-in on the menu
    };
    add('core', c - 1, c - 1);
    for (let i = -5; i <= 4; i++) {
      if (i < -1 || i > 0) add('stone_wall', c + i, c - 5, 2);
      if (i < -1 || i > 0) add('metal_wall', c + i, c + 4, 2);
    }
    add('reinforced_gate', c - 1, c - 5, 2); add('reinforced_gate', c - 1, c + 4, 2);
    for (let i = -4; i <= 3; i++) { add('stone_wall', c - 5, c + i, 2); add('stone_wall', c + 4, c + i, 2); }
    add('basic_turret', c - 4, c - 4, 2); add('machine_gun_turret', c + 2, c + 2, 2);
    add('sniper_turret', c + 2, c - 4, 2); add('flame_turret', c - 4, c + 2, 1);
    add('spike_trap', c - 7, c); add('spike_trap', c - 7, c - 1); add('spike_trap', c + 6, c - 1); add('spike_trap', c + 6, c);
  }

  /** Show the battle behind another screen (the lobby borrows it from the menu). */
  attach(host) {
    if (host === this.host) return;
    if (this.host.classList.contains('ready')) host.classList.add('ready');
    this.host = host;
    host.prepend(this.canvas);
    this.resize();
  }

  /** Put the base at this spot of the screen (0…1) and pick the zoom. */
  setFocus(x, y, zoom = 1.3) {
    this.focus = { x, y };
    this.camera.setZoom(zoom);
    if (!this.running || !this.animated) this.draw(0);
  }

  _spawnZombie(i, near = false) {
    const a = Math.random() * Math.PI * 2, cam = this.camera;
    let r = near ? 260 + Math.random() * 240 : 420;
    if (!near) { while (r < 1300 && cam.sees(this.center.x + Math.cos(a) * r, this.center.y + Math.sin(a) * r, 50)) r += 40; r += Math.random() * 90; } // just out of sight
    const type = i % 9 === 8 ? 'brute' : i % 7 === 5 ? 'exploder' : i % 3 === 2 ? 'runner' : 'walker';
    const t = ZOMBIE_BY_ID.indexOf(type);
    return { id: i, aim: a + Math.PI, x: this.center.x + Math.cos(a) * r, y: this.center.y + Math.sin(a) * r, speed: type === 'runner' ? 44 : type === 'brute' ? 18 : 25, row: [i, t, 0, 0, 100, 0, 0, 0], dead: false, hp: type === 'brute' ? 6 : 2 };
  }

  get animated() {
    return !(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) && this.settings.quality !== 'low';
  }

  resize() {
    const w = this.host.clientWidth || window.innerWidth, h = this.host.clientHeight || window.innerHeight;
    this.camera.resize(w, h);
    this.renderer.resize(w, h);
    this.renderer.dpr = Math.min(this.renderer.dpr, 1.5); // a backdrop: no need for full resolution
    this.canvas.width = Math.round(w * this.renderer.dpr);
    this.canvas.height = Math.round(h * this.renderer.dpr);
    this.draw(0);
  }

  start() {
    if (this.running) return;
    this.running = true;
    this._pickTier();
    if (this.zombies.size === 0) for (let i = 0; i < 14; i++) this.zombies.set(i, this._spawnZombie(i, true));
    if (!this.animated) { this.draw(0); return; }
    this.last = performance.now();
    const loop = (now) => {
      if (!this.running) return;
      this._raf = requestAnimationFrame(loop);
      const dt = (now - this.last) / 1000;
      if (dt < 1 / 31) return;
      this.last = now;
      this.draw(Math.min(dt, 0.1));
    };
    this._raf = requestAnimationFrame(loop);
  }

  stop() {
    this.running = false;
    cancelAnimationFrame(this._raf);
  }

  /** One of the defenders or turrets hits a zombie. */
  _hit(z, a) {
    const type = z.row[1], color = this.renderer.goo(type, z.row);
    z.hp -= 1;
    this.effects.add('spark', z.x, z.y, 0.25, { seed: z.id, color, n: 5, size: 1 });
    if (z.hp > 0) return;
    this.effects.add('goo', z.x, z.y, 0.45, { color, size: 1.1, row: z.id & 1, lift: 10 });
    this.renderer.addRemains(z.x, z.y, type, z, { a, d: 20 });
    this.zombies.set(z.id, this._spawnZombie(z.id));
  }

  _fight(dt) {
    const near = (x, y, R) => {
      let best = null, bd = R * R;
      for (const z of this.zombies.values()) { const d = (z.x - x) ** 2 + (z.y - y) ** 2; if (d < bd) { bd = d; best = z; } }
      return best;
    };
    for (const p of this.players) {
      const z = near(p.x, p.y, 330), want = z ? Math.atan2(z.y - p.y, z.x - p.x) : p.aim;
      p.aim = turn(p.aim + turn(want - p.aim) * Math.min(1, dt * 7));
      p.animate(dt);
      p.cd -= dt;
      if (!z || p.cd > 0 || Math.abs(turn(want - p.aim)) > 0.2) continue;
      p.cd = p.weapon === 'shotgun' || p.weapon === 'sniper_rifle' ? 1.3 : 0.5;
      p.attacked(false);
      this.effects.add('flash', p.x, p.y, 0.09, { a: p.aim, w: p.weapon, ent: p });
      this._hit(z, want);
    }
    for (const b of this.world.buildings.values()) {
      if (!b.type.endsWith('_turret')) continue;
      const z = near(b.x, b.y, 250);
      if (!z) continue;
      b.aimT = Math.atan2(z.y - b.y, z.x - b.x);
      b.menuCd = (b.menuCd ?? Math.random()) - dt;
      if (b.menuCd > 0) continue;
      b.menuCd = b.type === 'machine_gun_turret' ? 0.3 : 0.9;
      b.fired = this.t; b.aim = b.aimT;
      if (b.type !== 'flame_turret') this.effects.add('flash', b.x, b.y, 0.08, { a: b.aim, w: b.type });
      this._hit(z, b.aim);
    }
  }

  draw(dt) {
    this.t += dt;
    for (const z of this.zombies.values()) {
      const dx = this.center.x - z.x, dy = this.center.y - z.y, d = Math.hypot(dx, dy);
      if (Math.max(Math.abs(dx), Math.abs(dy)) < 182) { z.row[5] = 1; z.aim = Math.atan2(dy, dx); continue; } // at the walls: claws them until it is shot
      z.x += (dx / d) * z.speed * dt; z.y += (dy / d) * z.speed * dt;
      z.aim = Math.atan2(dy, dx);
    }
    if (dt) { this._fight(dt); this.effects.update(dt); }
    // slow drift around the base
    const cam = this.camera;
    cam.x = this.center.x + Math.cos(this.t * 0.05) * 26 - (this.focus.x - 0.5) * cam.worldViewW;
    cam.y = this.center.y + Math.sin(this.t * 0.05) * 18 - (this.focus.y - 0.5) * cam.worldViewH;
    this.renderer.render(this.camera, {
      world: this.world, players: this.players, zombies: this.zombies, projectiles: new Map(), effects: this.effects,
      preview: null, selected: null, localId: null, time: this.t, showGrid: false, night: 0,
    });
  }

  destroy() {
    this.stop();
    window.removeEventListener('resize', this._onResize);
    this.canvas.remove();
  }
}
