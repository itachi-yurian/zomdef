import { generateMap, WORLD_SIZE, TILE_SIZE, ZOMBIE_BY_ID } from '@zd/shared';
import { AssetManager } from '../core/AssetManager.js';
import { Camera } from '../core/Camera.js';
import { Renderer } from '../core/Renderer.js';
import { ClientWorld } from '../systems/ClientWorld.js';

const NO_FX = { draw() {} };
let assets = null;

/**
 * Living menu backdrop drawn with the real game renderer: a small fortified base on a generated
 * map, with a few zombies shambling towards it. Purely decorative and cheap — it renders at most
 * ~24 fps, only while the menu is visible, and draws a single still frame when the player prefers
 * reduced motion or picked Low graphics.
 */
export class MenuScene {
  constructor(host, settings) {
    this.host = host;
    this.settings = settings;
    this.canvas = document.createElement('canvas');
    this.canvas.setAttribute('aria-hidden', 'true');
    host.append(this.canvas);
    assets ??= new AssetManager();
    this.map = generateMap(20261219);
    this.world = new ClientWorld(this.map);
    this.renderer = new Renderer(this.canvas, assets, this.map);
    this.renderer.showNames = false;
    this.camera = new Camera();
    this.camera.setZoom(1.25);
    const c = Math.floor(WORLD_SIZE / TILE_SIZE / 2);
    this._base(c);
    this.zombies = new Map();
    this.players = [];
    this.t = 0;
    this.last = 0;
    this.running = false;
    this._onResize = () => this.resize();
    window.addEventListener('resize', this._onResize);
    this.resize();
  }

  _base(c) {
    let id = 1;
    const add = (type, tx, ty, lv = 1) => {
      const b = { id: `m${id++}`, type, tx, ty, rot: 0, lv, hp: 100, mx: 100, team: 0, owner: null, open: false };
      if (this.world.canPlaceQuick?.(b) === false) return;
      this.world.addBuilding(b).born = -2; // no pop-in on the menu
    };
    add('core', c - 1, c - 1);
    for (let i = -3; i <= 2; i++) { add('stone_wall', c + i, c - 4, 2); add('stone_wall', c + i, c + 3, 2); }
    for (let i = -3; i <= 2; i++) { add('wood_wall', c - 4, c + i, 3); add('wood_wall', c + 3, c + i, 3); }
    add('basic_turret', c - 3, c - 3, 2);
    add('machine_gun_turret', c + 1, c + 1);
    add('spike_trap', c - 6, c);
    add('spike_trap', c + 5, c - 1);
    this.center = { x: c * TILE_SIZE, y: c * TILE_SIZE };
  }

  _spawnZombie(i) {
    const a = Math.random() * Math.PI * 2, r = 420 + Math.random() * 120;
    const type = i % 5 === 4 ? 'brute' : i % 3 === 2 ? 'runner' : 'walker';
    const t = ZOMBIE_BY_ID.indexOf(type);
    return { id: i, aim: a + Math.PI, x: this.center.x + Math.cos(a) * r, y: this.center.y + Math.sin(a) * r, speed: type === 'runner' ? 34 : type === 'brute' ? 14 : 20, row: [i, t, 0, 0, 100, 0, 0, 0] };
  }

  get animated() {
    return !(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) && this.settings.quality !== 'low';
  }

  resize() {
    const w = this.host.clientWidth || window.innerWidth, h = this.host.clientHeight || window.innerHeight;
    this.camera.resize(w, h);
    this.renderer.resize(w, h);
    this.renderer.dpr = Math.min(this.renderer.dpr, 1.5); // it's a blurred-out backdrop: no need for full resolution
    this.canvas.width = Math.round(w * this.renderer.dpr);
    this.canvas.height = Math.round(h * this.renderer.dpr);
    this.draw(0);
  }

  start() {
    if (this.running) return;
    this.running = true;
    if (this.zombies.size === 0) for (let i = 0; i < 9; i++) this.zombies.set(i, this._spawnZombie(i));
    if (!this.animated) { this.draw(0); return; }
    this.last = performance.now();
    const loop = (now) => {
      if (!this.running) return;
      this._raf = requestAnimationFrame(loop);
      const dt = (now - this.last) / 1000;
      if (dt < 1 / 24) return;
      this.last = now;
      this.draw(Math.min(dt, 0.1));
    };
    this._raf = requestAnimationFrame(loop);
  }

  stop() {
    this.running = false;
    cancelAnimationFrame(this._raf);
  }

  draw(dt) {
    this.t += dt;
    for (const z of this.zombies.values()) {
      const dx = this.center.x - z.x, dy = this.center.y - z.y, d = Math.hypot(dx, dy);
      if (d < 150) { Object.assign(z, this._spawnZombie(z.id)); continue; }
      z.x += (dx / d) * z.speed * dt; z.y += (dy / d) * z.speed * dt;
      z.aim = Math.atan2(dy, dx);
    }
    // slow drift around the base
    this.camera.x = this.center.x + Math.cos(this.t * 0.05) * 60;
    this.camera.y = this.center.y + 40 + Math.sin(this.t * 0.05) * 40;
    this.renderer.render(this.camera, {
      world: this.world, players: this.players, zombies: this.zombies, projectiles: new Map(), effects: NO_FX,
      preview: null, selected: null, localId: null, time: this.t, showGrid: false,
    });
  }

  destroy() {
    this.stop();
    window.removeEventListener('resize', this._onResize);
    this.canvas.remove();
  }
}
