import { paintChunk } from './art/terrain.js';
import { LOOKS, gooColor, drawPlayer, drawVehicle } from './art/characters.js';
import { TILE_SIZE, MAP_TILES, WORLD_SIZE, ZOMBIES, ZOMBIE_BY_ID, BUILDINGS, turretStats, WEAPON_ORDER } from '@zd/shared';

const TAU = Math.PI * 2;
const INK = '#1d2b3a';
const CHUNK = 8; // terrain chunk size in tiles (MAP_TILES is a multiple of it)
const MAX_CHUNKS = 30; // at 2×: 1 MB each; at 1× the whole map (100 chunks) is only ~25 MB
const DECAL_LIFE = 22; // seconds a goo splat stays on the ground (it fades out over the last 6)
const SPLAT_LIFE = 7; // small splashes from hits
const BULLET = { // tracer look per gun: streak length, core width, glow and core colours
  def: { len: 17, w: 1.9, glow: 'rgba(255,168,60,0.55)', core: '#fff7d6' },
  pistol: { len: 19, w: 2, glow: 'rgba(255,176,70,0.6)', core: '#fff7d6' },
  smg: { len: 15, w: 1.6, glow: 'rgba(255,190,90,0.5)', core: '#fff3c4' },
  assault_rifle: { len: 24, w: 1.9, glow: 'rgba(255,160,60,0.55)', core: '#fff7d6' },
  shotgun: { len: 10, w: 2.5, glow: 'rgba(255,130,50,0.6)', core: '#ffe9b0' },
  sniper_rifle: { len: 96, w: 2.6, glow: 'rgba(255,236,180,0.5)', core: '#ffffff' },
};
const CORPSE_TIME = 0.5;
const NAME_FONT = '"Lilita One", "Trebuchet MS", system-ui, sans-serif';

/**
 * Canvas 2D renderer. Everything is camera-culled: only visible tiles/objects are drawn.
 * Per-frame allocations are avoided (reused draw list, no closures in hot loops).
 */
export class Renderer {
  constructor(canvas, assets, map) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d', { alpha: false });
    this.assets = assets;
    this.map = map;
    this.dpr = 1;
    this.drawList = [];
    this.showNames = true;
    this.quality = 'high'; // 'low' | 'medium' | 'high' — cosmetic only, never affects gameplay
    this.shadows = true; // ground shadows under characters (Settings → Graphics)
    this.maxDpr = 2;
    this.chunks = new Map(); // pre-drawn terrain chunks, most recently used last
    this._chunkSS = 0;
    this.lights = []; // light pools for the night, gathered while drawing
    this.flashes = []; // short-lived lights (explosions)
    this._lightN = 0;
    this.decals = []; // goo splats and scorch marks on the ground
    this.splats = []; // small, short-lived splashes where hits landed
    this.corpses = []; // zombies falling over (half a second)
    this.now = 0;
    this._k = 1; this._ox = 0; this._oy = 0; // world -> device transform, for fast setTransform

    // Static draw items, built once.
    this.houses = [];
    this.staticItems = map.objects.filter((o) => o.kind !== 'hwall').map((o) => { // house walls are part of the house art
      if (o.kind === 'house') { // floor + walls under everything; the roof is drawn in its own pass on top
        const sp = assets.house(o, TILE_SIZE);
        const it = { o, sprite: sp.base, roof: sp.roof, ext: Math.max(o.w, o.h) / 2 + 20, sortY: o.y - o.h / 2 - 40, _k: 5, fade: 1 };
        this.houses.push(it);
        return it;
      }
      if (o.kind === 'tree') { // trunk + canopy; a third are pines, a few are in autumn colours
        const kind = o.id % 13 === 0 ? 'autumn' : o.id % 3 === 0 ? 'pine' : 'leafy';
        const canopy = assets.get(`canopy_${kind}${(o.variant ?? 0) % (kind === 'leafy' ? 3 : 2)}`);
        return { o, sprite: assets.get('trunk'), canopy, ext: 48, sortY: o.y, _k: 4 };
      }
      let sprite;
      if (o.w) sprite = assets.getSized(o.kind, o.variant ?? 0, o.w, o.h);
      else sprite = assets.get(o.kind === 'nest' ? o.kind : `${o.kind}${o.variant ?? 0}`);
      const ext = o.w ? Math.max(o.w, o.h) / 2 + 12 : Math.max(sprite.w, sprite.h) / 2;
      return { o, sprite, ext, sortY: o.w ? o.y + o.h / 2 : o.y, _k: 0 };
    });
  }

  resize(cssW, cssH) {
    this.dpr = Math.min(this.maxDpr, window.devicePixelRatio || 1);
    this.canvas.width = Math.round(cssW * this.dpr);
    this.canvas.height = Math.round(cssH * this.dpr);
  }

  /**
   * @param camera Camera
   * @param scene {world, players, zombies, projectiles, effects, preview, selected, localId, time, showGrid}
   */
  render(camera, scene) {
    const ctx = this.ctx, dpr = this.dpr, s = camera.scale;
    const { world, players, zombies, projectiles, effects, preview, selected, localId, time } = scene;
    this._world = world;
    this.now = time;
    this._lightN = 0;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = '#1d2b3a';
    ctx.fillRect(0, 0, this.canvas.width, this.canvas.height);
    // world -> device pixels
    this._k = dpr * s; this._ox = dpr * (camera.viewW / 2 - camera.x * s); this._oy = dpr * (camera.viewH / 2 - camera.y * s);
    ctx.setTransform(this._k, 0, 0, this._k, this._ox, this._oy);

    this._terrain(ctx, camera);
    if (this.decals.length) this._decals(ctx, camera);
    if (this.splats.length) this._splats(ctx, camera);
    if (scene.showGrid) this._grid(ctx, camera);
    if (this.corpses.length) this._corpses(ctx, camera);

    // --- depth-sorted entities --------------------------------------------
    const list = this.drawList;
    list.length = 0;
    for (const it of this.staticItems) {
      if (!camera.sees(it.o.x, it.o.y, it.ext)) continue;
      if (world.isDead(it.o.id)) continue;
      list.push(it);
    }
    if (scene.humans) for (const h of scene.humans) { if (!camera.sees(h.x, h.y, 60)) continue; h._k = 3; h.sortY = h.y; list.push(h); }
    for (const b of world.buildings.values()) {
      if (!camera.sees(b.x, b.y, 80)) continue;
      b._k = 1; b.sortY = b.y + (b.h * TILE_SIZE) / 2 - (BUILDINGS[b.type].blocks ? 0 : 40);
      list.push(b);
    }
    for (const z of zombies.values()) {
      if (z.dead || !camera.sees(z.x, z.y, 60)) continue;
      z._k = 2; z.sortY = z.y; list.push(z);
    }
    for (const p of players) { p._k = 3; p.sortY = p.y + (p.seated ? 30 : 0); list.push(p); } // passengers sit on top of the car
    list.sort(bySortY);
    let me = null;
    for (const p of players) if (p.id === localId) me = p;
    if (this.map.sites?.length) this._sites(ctx, camera, scene.mode, time);
    for (let i = 0; i < list.length; i++) {
      const it = list[i];
      switch (it._k) {
        case 0: {
          const sp = it.sprite, o = it.o;
          if (o.kind === 'nest' && this.quality !== 'low') this._nestGlow(ctx, o, time);
          const searched = (o.kind === 'crate' || o.kind === 'wreck') && world.isSearched(o.id);
          if (searched) ctx.globalAlpha = o.kind === 'wreck' ? 0.7 : 0.45;
          ctx.drawImage(sp.canvas, o.x - sp.ax, o.y - sp.ay, sp.w, sp.h);
          if (searched) ctx.globalAlpha = 1;
          else if (o.kind === 'crate' || o.kind === 'wreck' || o.kind === 'iron' || o.kind === 'gold') this._glint(ctx, o, time);
          const hp = world.nodeHp.get(o.id);
          if (hp !== undefined && hp > 0) this._bar(ctx, o.x, o.y - 30, 26, hp / 100, '#7bd957');
          break;
        }
        case 4: this._tree(ctx, it, me, time, world); break;
        case 5: { const sp = it.sprite, o = it.o; ctx.drawImage(sp.canvas, o.x - o.w / 2 - sp.ax, o.y - o.h / 2 - sp.ay, sp.w, sp.h); break; }
        case 1: this._building(ctx, it, selected === it, zombies, time, s); break;
        case 2: this._zombie(ctx, it, time, s); break;
        default: this._player(ctx, it, localId === it.id, time, s);
      }
    }

    this._roofs(ctx, camera, me, time);
    for (const pr of projectiles.values()) {
      if (pr.row[5] === 1 && pr.row[1] !== 4 && pr.row[1] !== 5) continue; // our own shots: we draw our own copies (tracers)
      this._projectile(ctx, pr, time);
    }
    if (scene.tracers) for (const t of scene.tracers) if (camera.sees(t.x, t.y, 120)) this._projectile(ctx, t, time);
    this._sky(ctx, camera, scene, me); // clouds, night and lights: under the numbers and the build preview
    if (preview) this._preview(ctx, preview);
    effects.draw(ctx, camera);
    this._screen(ctx, scene);
  }

  /** Roofs cover houses; the one you are standing in fades away so you can see inside. */
  _roofs(ctx, camera, me, time) {
    const dt = Math.min(0.1, time - (this._roofT ?? time));
    this._roofT = time;
    for (const it of this.houses) {
      const o = it.o;
      const inside = me && Math.abs(me.x - o.x) < o.w / 2 && Math.abs(me.y - o.y) < o.h / 2;
      it.fade += ((inside ? 0 : 1) - it.fade) * Math.min(1, dt * 8);
      if (it.fade < 0.03 || !camera.sees(o.x, o.y, it.ext)) continue;
      const sp = it.roof;
      if (it.fade < 0.99) ctx.globalAlpha = it.fade;
      ctx.drawImage(sp.canvas, o.x - o.w / 2 - sp.ax, o.y - o.h / 2 - sp.ay, sp.w, sp.h);
      ctx.globalAlpha = 1;
    }
  }

  /** A light pool for the night pass (no allocation: lights are reused). */
  _light(x, y, r, color, a = 1) {
    const L = this.lights[this._lightN] ?? (this.lights[this._lightN] = { x: 0, y: 0, r: 0, color: '', a: 0 });
    L.x = x; L.y = y; L.r = r; L.color = color; L.a = a;
    this._lightN++;
  }

  /** A short burst of light (explosions), shown at night. */
  addFlashLight(x, y, r, color, ttl) {
    if (this.flashes.length > 24) this.flashes.shift();
    this.flashes.push({ x, y, r, color, t0: this.now, ttl });
  }

  /**
   * Mood on top of the world: cloud shadows drifting by, and night falling while a wave attacks,
   * with light pools around players, the core, lamps, fire and explosions.
   */
  _sky(ctx, cam, scene, me) {
    const W = this.canvas.width, H = this.canvas.height, time = scene.time, night = scene.night ?? 0;
    if (this.quality === 'high') { // cloud shadows, parallax-free: they drift across the world
      const cl = this.assets.get('cloud'), span = 1800;
      ctx.globalAlpha = 0.11 * (1 - night * 0.7);
      for (let i = 0; i < 3; i++) {
        const wx = cam.x + wrap(i * 977 + time * 9 - cam.x, span) - span / 2, wy = cam.y + wrap(i * 613 + time * 4 - cam.y, span) - span / 2;
        if (!cam.sees(wx, wy, 260)) continue;
        ctx.drawImage(cl.canvas, wx - 240, wy - 150, 480, 300);
      }
      ctx.globalAlpha = 1;
    }
    this._vgDone = false;
    if (night > 0.01) {
      if (me && me.state !== 3) this._light(me.x, me.y, 180, '#fff1c9', 0.5);
      for (let i = this.flashes.length - 1; i >= 0; i--) {
        const f = this.flashes[i], k = 1 - (time - f.t0) / f.ttl;
        if (k <= 0) { this.flashes.splice(i, 1); continue; }
        this._light(f.x, f.y, f.r, f.color, k);
      }
      this._nightPass(ctx, cam, night);
      if (this.quality === 'high') { // a touch of colour around the lights, and fireflies
        ctx.globalCompositeOperation = 'lighter';
        const glow = this.assets.get('glow');
        for (let i = 0; i < this._lightN; i++) {
          const L = this.lights[i], r = L.r * 0.7;
          if (!cam.sees(L.x, L.y, r)) continue;
          ctx.globalAlpha = L.a * night * 0.22;
          ctx.drawImage(this.assets.tint(glow, L.color), L.x - r, L.y - r, r * 2, r * 2);
        }
        ctx.fillStyle = '#d8ff8a';
        for (let i = 0; i < 14; i++) {
          const fx = cam.x + wrap(i * 431 + Math.sin(time * 0.4 + i) * 60 - cam.x, cam.worldViewW + 80) - cam.worldViewW / 2 - 40;
          const fy = cam.y + wrap(i * 289 + Math.cos(time * 0.3 + i * 1.7) * 50 - cam.y, cam.worldViewH + 80) - cam.worldViewH / 2 - 40;
          ctx.globalAlpha = night * (0.45 + 0.45 * Math.sin(time * 3 + i * 2.1));
          ctx.beginPath(); ctx.arc(fx, fy, 1.8, 0, TAU); ctx.fill();
        }
        ctx.globalAlpha = 1;
        ctx.globalCompositeOperation = 'source-over';
      }
    } else if (this.flashes.length) this.flashes.length = 0;
  }

  /**
   * Night: darkness (with the vignette) is painted into a tiny light map, about one pixel per 4×4 screen
   * pixels, the lights are cut out of it, and it is stretched over the view in one draw. Darkness is soft,
   * so the low resolution does not show, and lit areas keep their true daytime colours.
   */
  _nightPass(ctx, cam, night) {
    const Q = 4, lw = Math.ceil(cam.viewW / Q) + 1, lh = Math.ceil(cam.viewH / Q) + 1;
    let lm = this._lm;
    if (!lm) { lm = this._lm = document.createElement('canvas'); this._lmg = lm.getContext('2d'); }
    if (lm.width !== lw || lm.height !== lh) { lm.width = lw; lm.height = lh; }
    const g = this._lmg, sc = cam.scale, ox = cam.viewW / 2 - cam.x * sc, oy = cam.viewH / 2 - cam.y * sc;
    g.globalCompositeOperation = 'source-over';
    g.globalAlpha = 1;
    g.clearRect(0, 0, lw, lh);
    g.fillStyle = `rgba(8,14,42,${(0.58 * night).toFixed(3)})`;
    g.fillRect(0, 0, lw, lh);
    if (this.quality !== 'low') { g.globalAlpha = 0.55 + night * 0.35; g.drawImage(this.assets.get('vignette').canvas, 0, 0, lw, lh); this._vgDone = true; }
    g.globalCompositeOperation = 'destination-out';
    const glow = this.assets.get('glow').canvas;
    for (let i = 0; i < this._lightN; i++) {
      const L = this.lights[i];
      if (!cam.sees(L.x, L.y, L.r)) continue;
      const r = (L.r * sc) / Q, x = (L.x * sc + ox) / Q, y = (L.y * sc + oy) / Q;
      g.globalAlpha = Math.min(1, L.a * 1.7);
      g.drawImage(glow, x - r, y - r, r * 2, r * 2);
    }
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.drawImage(lm, 0, 0, lw * Q * this.dpr, lh * Q * this.dpr);
    this._unplace(ctx);
  }

  /** Screen-space finish: a soft vignette (unless the night pass drew it) and a red edge when you are hurt. */
  _screen(ctx, scene) {
    const W = this.canvas.width, H = this.canvas.height, time = scene.time;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    const vg = this.assets.get('vignette').canvas;
    if (this.quality === 'high' && !this._vgDone) { ctx.globalAlpha = 0.55; ctx.drawImage(vg, 0, 0, W, H); } // by day, High only: a full-screen blend
    const hurt = Math.max(scene.hurt ?? 0, scene.lowHp ? 0.35 + 0.2 * Math.sin(time * 5) : 0);
    if (hurt > 0.01) { ctx.globalAlpha = Math.min(1, hurt); ctx.drawImage(this.assets.tint(this.assets.get('vignette'), '#ff2a3a'), 0, 0, W, H); }
    ctx.globalAlpha = 1;
    this._unplace(ctx);
  }

  /** A dark scorch mark where something exploded or burned down. */
  addScorch(x, y, r) {
    const cap = this.quality === 'low' ? 10 : this.quality === 'medium' ? 30 : 48;
    if (this.decals.length >= cap) this.decals.shift();
    this.decals.push({ x, y, rot: Math.random() * TAU, size: r * 1.5, sp: this.assets.splat('#2c2622', 2 + ((Math.random() * 2) | 0)), t0: this.now });
  }

  _grid(ctx, cam) {
    const x0 = Math.max(0, Math.floor((cam.x - cam.worldViewW / 2) / TILE_SIZE)), x1 = Math.min(MAP_TILES, Math.ceil((cam.x + cam.worldViewW / 2) / TILE_SIZE));
    const y0 = Math.max(0, Math.floor((cam.y - cam.worldViewH / 2) / TILE_SIZE)), y1 = Math.min(MAP_TILES, Math.ceil((cam.y + cam.worldViewH / 2) / TILE_SIZE));
    ctx.strokeStyle = 'rgba(255,255,255,0.16)';
    ctx.lineWidth = 1 / cam.scale;
    ctx.beginPath();
    for (let x = x0; x <= x1; x++) { ctx.moveTo(x * TILE_SIZE, y0 * TILE_SIZE); ctx.lineTo(x * TILE_SIZE, y1 * TILE_SIZE); }
    for (let y = y0; y <= y1; y++) { ctx.moveTo(x0 * TILE_SIZE, y * TILE_SIZE); ctx.lineTo(x1 * TILE_SIZE, y * TILE_SIZE); }
    ctx.stroke();
  }

  _bar(ctx, x, y, w, frac, color) {
    const h = 5, f = Math.max(0, Math.min(1, frac));
    ctx.fillStyle = 'rgba(29,43,58,0.88)';
    ctx.fillRect(x - w / 2 - 1.5, y - 1.5, w + 3, h + 3);
    ctx.fillStyle = color;
    ctx.fillRect(x - w / 2, y, w * f, h);
    ctx.fillStyle = 'rgba(255,255,255,0.35)'; // glossy top half
    ctx.fillRect(x - w / 2, y, w * f, 1.6);
  }

  _shadow(ctx, x, y, w, h) {
    const sp = this.assets.get('shadow');
    ctx.drawImage(sp.canvas, x - w / 2, y - h / 2, w, h);
  }

  /** Rotated/scaled placement without save()/restore() (those copy the whole state: slow on phones). */
  _place(ctx, x, y, rot, sx, sy = sx) {
    const k = this._k, c = Math.cos(rot) * k, s = Math.sin(rot) * k;
    ctx.setTransform(c * sx, s * sx, -s * sy, c * sy, this._ox + k * x, this._oy + k * y);
  }

  _unplace(ctx) { ctx.setTransform(this._k, 0, 0, this._k, this._ox, this._oy); }

  /** A zombie died: it falls over and leaves a goo splat. `z` is its last drawn state, if we had one. */
  addRemains(x, y, typeIdx, z, fling = null) {
    const type = ZOMBIE_BY_ID[typeIdx] ?? 'walker';
    const look = z ? this._look(type, z.row) : 0;
    if (z) {
      const r = ZOMBIES[type].radius, heavy = type === 'boss' || type === 'brute';
      // thrown back along the killing blow (or falling backwards); big ones barely move
      const fa = fling ? fling.a : z.aim + Math.PI, fd = fling ? (heavy ? 6 : fling.d ?? 22) : r * 0.5;
      this.corpses.push({ x: z.x, y: z.y, aim: z.aim, fa, fd, spin: fling ? (z.row[0] % 2 ? 1 : -1) * (heavy ? 0.2 : 0.9) : 0.5, sp: this.assets.zombie(typeIdx, look, z._frame ?? 0), t0: this.now, r });
      x = z.x + Math.cos(fa) * fd * 0.8; y = z.y + Math.sin(fa) * fd * 0.8;
    }
    const cap = this.quality === 'low' ? 10 : this.quality === 'medium' ? 30 : 48;
    if (this.decals.length >= cap) this.decals.shift();
    const big = type === 'boss' ? 2.6 : type === 'brute' ? 1.45 : 1;
    this.decals.push({ x, y, rot: Math.random() * Math.PI * 2, size: 40 * big, sp: this.assets.splat(gooColor(type, look), (Math.random() * 4) | 0), t0: this.now });
  }

  /** A small splash on the ground where a hit landed, thrown the way the shot went. */
  addSplat(x, y, color, size, a) {
    const cap = this.quality === 'low' ? 0 : this.quality === 'medium' ? 20 : 40;
    if (!cap) return;
    if (this.splats.length >= cap) this.splats.shift();
    this.splats.push({ x: x + Math.cos(a) * size * 0.5, y: y + Math.sin(a) * size * 0.5, rot: a, size, sp: this.assets.splat(color, (Math.random() * 4) | 0), t0: this.now });
  }

  _splats(ctx, cam) {
    const d = this.splats, now = this.now;
    while (d.length && now - d[0].t0 > SPLAT_LIFE) d.shift();
    for (let i = 0; i < d.length; i++) {
      const e = d[i];
      if (!cam.sees(e.x, e.y, e.size)) continue;
      const age = now - e.t0, grow = age < 0.1 ? 0.5 + 5 * age : 1;
      ctx.globalAlpha = Math.min(0.7, ((SPLAT_LIFE - age) / 2) * 0.7);
      this._place(ctx, e.x, e.y, e.rot, (e.size / 48) * grow * 1.3, (e.size / 48) * grow * 0.75); // stretched along the shot
      ctx.drawImage(e.sp.canvas, -24, -24, 48, 48);
    }
    ctx.globalAlpha = 1;
    this._unplace(ctx);
  }

  /** Goo colour for a zombie row (for death particles). */
  goo(typeIdx, row) { const type = ZOMBIE_BY_ID[typeIdx] ?? 'walker'; return gooColor(type, row ? this._look(type, row) : 0); }

  _look(type, row) { return type === 'boss' ? (row[7] ?? 0) % LOOKS.boss.looks : row[0] % LOOKS[type].looks; }

  _decals(ctx, cam) {
    const d = this.decals, now = this.now;
    while (d.length && now - d[0].t0 > DECAL_LIFE) d.shift();
    for (let i = 0; i < d.length; i++) {
      const e = d[i];
      if (!cam.sees(e.x, e.y, e.size)) continue;
      const age = now - e.t0, grow = age < 0.15 ? 0.4 + 0.6 * (age / 0.15) : 1;
      ctx.globalAlpha = Math.min(0.85, (DECAL_LIFE - age) / 6 * 0.85);
      this._place(ctx, e.x, e.y, e.rot, (e.size / 48) * grow);
      ctx.drawImage(e.sp.canvas, -24, -24, 48, 48);
    }
    ctx.globalAlpha = 1;
    this._unplace(ctx);
  }

  _corpses(ctx, cam) {
    const list = this.corpses, now = this.now;
    for (let i = list.length - 1; i >= 0; i--) {
      const c = list[i], t = (now - c.t0) / CORPSE_TIME;
      if (t >= 1 || t < 0) { list[i] = list[list.length - 1]; list.pop(); continue; }
      if (!cam.sees(c.x, c.y, 60)) continue;
      const sp = c.sp, ease = 1 - (1 - t) * (1 - t), back = ease * c.fd;
      ctx.globalAlpha = 1 - t * t;
      this._place(ctx, c.x + Math.cos(c.fa) * back, c.y + Math.sin(c.fa) * back, c.aim + ease * c.spin, 1 - t * 0.28, 1 + t * 0.14);
      ctx.drawImage(sp.canvas, -sp.ax, -sp.ay, sp.w, sp.h);
      if (t < 0.2) { ctx.globalAlpha = 0.9 * (1 - t / 0.2); ctx.drawImage(this.assets.tint(sp, '#ffffff'), -sp.ax, -sp.ay, sp.w, sp.h); }
    }
    ctx.globalAlpha = 1;
    this._unplace(ctx);
  }

  _building(ctx, b, selected, zombies, time, scale) {
    const def = BUILDINGS[b.type], W = b.w * TILE_SIZE, H = b.h * TILE_SIZE;
    const mask = def.blocks ? this._world.joinMask(b) : 0;
    const sp = this.assets.getBuilding(b.type, b.lv, b.w, b.h, b.open, mask);
    const x = b.x - W / 2, y = b.y - H / 2;
    if (b.born === -1) b.born = time; // pops in when it first shows up
    const age = b.born >= 0 ? time - b.born : 9;
    const sc = age < 0.3 ? (age < 0.18 ? 0.55 + (age / 0.18) * 0.55 : 1.1 - ((age - 0.18) / 0.12) * 0.1) : 1;
    const dt = Math.min(0.1, time - (b._t ?? time)); b._t = time;
    if (sc !== 1) { this._place(ctx, b.x, y + H, 0, sc); ctx.drawImage(sp.canvas, -W / 2 - sp.ax, -H - sp.ay, sp.w, sp.h); }
    else ctx.drawImage(sp.canvas, x - sp.ax, y - sp.ay, sp.w, sp.h);
    if (b.hit > 0) { ctx.globalAlpha = Math.min(1, b.hit / 0.15) * 0.65; ctx.drawImage(this.assets.tint(sp, '#ffffff'), sc !== 1 ? -W / 2 - sp.ax : x - sp.ax, sc !== 1 ? -H - sp.ay : y - sp.ay, sp.w, sp.h); ctx.globalAlpha = 1; }
    if (sc !== 1) this._unplace(ctx);

    if (def.turret) this._turretHead(ctx, b, zombies, time, dt, sc);
    else if (b.type === 'generator') { // spinning fan and a blinking lamp
      const fan = this.assets.get('fan');
      this._place(ctx, x + 23, y + 24, time * 9 + b.x, sc); ctx.drawImage(fan.canvas, -14, -14, 28, 28); this._unplace(ctx);
      ctx.fillStyle = Math.sin(time * 5 + b.y) > 0 ? '#7bff5a' : '#2f6e2a';
      ctx.beginPath(); ctx.arc(x + 49, y + 47.5, 2.2, 0, TAU); ctx.fill();
      this._light(b.x, b.y, 70, '#ffd34d', 0.3);
    } else if (b.type === 'core') this._core(ctx, b, time);
    else if (b.type === 'repair_station' && this.quality !== 'low') { // a pulse every couple of seconds
      const t = ((time + b.x * 0.01) % 2.4) / 2.4;
      ctx.globalAlpha = (1 - t) * 0.55; ctx.strokeStyle = '#8fe0a8'; ctx.lineWidth = 2.5 / scale;
      ctx.beginPath(); ctx.arc(b.x, b.y, 24 + t * 34, 0, TAU); ctx.stroke(); ctx.globalAlpha = 1;
    } else if (b.type === 'electric_trap' && this.quality !== 'low') this._zap(ctx, b, time);
    else if (b.type === 'frost_tower') { // a cold glow and frost crystals drifting up
      this._light(b.x, b.y, 90, '#9fe6ff', 0.35);
      if (this.quality !== 'low') {
        ctx.fillStyle = '#e8fbff';
        for (let i = 0; i < 4; i++) {
          const t = (time * 0.6 + i / 4 + b.x * 0.003) % 1;
          ctx.globalAlpha = Math.sin(t * Math.PI) * 0.8;
          ctx.beginPath(); ctx.arc(b.x + Math.sin(i * 2.1 + time) * 12, b.y - 6 - t * 26, 1.8, 0, TAU); ctx.fill();
        }
        ctx.globalAlpha = 1;
      }
    } else if (b.type === 'landmine' && this.quality !== 'low' && Math.sin(time * 6 + b.x) > 0.6) { // blinking arm light
      ctx.fillStyle = '#ff3b3b'; ctx.beginPath(); ctx.arc(b.x, b.y - 2, 2.4, 0, TAU); ctx.fill();
      this._light(b.x, b.y, 22, '#ff3b3b', 0.35);
    }

    const frac = b.hp / b.mx;
    if (frac < 0.66 && def.blocks) this._damage(ctx, b, x, y, W, H, frac, time);
    if (frac < 0.999 || b.type === 'core') this._bar(ctx, b.x, y - 10, Math.max(22, b.w * 20), frac, frac > 0.5 ? '#7bd957' : frac > 0.25 ? '#ffc233' : '#ff5a5f');
    if (selected) {
      ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 3 / scale; ctx.setLineDash([6 / scale, 5 / scale]);
      ctx.strokeRect(x - 3, y - 3, W + 6, H + 6);
      ctx.setLineDash([]);
      if (def.turret) { ctx.strokeStyle = 'rgba(255,255,255,0.35)'; ctx.lineWidth = 2 / scale; ctx.beginPath(); ctx.arc(b.x, b.y, turretStats(b.type, b.lv).range, 0, TAU); ctx.stroke(); }
      if (def.frost) { ctx.strokeStyle = 'rgba(159,230,255,0.6)'; ctx.lineWidth = 2 / scale; ctx.beginPath(); ctx.arc(b.x, b.y, def.frost.radius[b.lv - 1], 0, TAU); ctx.stroke(); }
      if (def.mine) { ctx.strokeStyle = 'rgba(255,90,95,0.55)'; ctx.lineWidth = 2 / scale; ctx.beginPath(); ctx.arc(b.x, b.y, def.mine.radius[b.lv - 1], 0, TAU); ctx.stroke(); }
      if (def.repairer) { ctx.strokeStyle = 'rgba(95,178,122,0.6)'; ctx.lineWidth = 2 / scale; ctx.beginPath(); ctx.arc(b.x, b.y, def.repairer.radius, 0, TAU); ctx.stroke(); }
    }
  }

  /** The head turns towards the nearest zombie in range (cosmetic: the server aims) and kicks back on each shot. */
  _turretHead(ctx, b, zombies, time, dt, sc) {
    const st = turretStats(b.type, b.lv);
    let best = null, bd = st.range * st.range;
    for (const z of zombies.values()) { if (z.dead) continue; const dx = z.x - b.x, dy = z.y - b.y, d = dx * dx + dy * dy; if (d < bd) { bd = d; best = z; } }
    b.aim ??= -Math.PI / 2;
    if (best) b.aimT = Math.atan2(best.y - b.y, best.x - b.x);
    if (b.aimT !== undefined) {
      let da = b.aimT - b.aim;
      da -= Math.round(da / TAU) * TAU;
      b.aim += da * Math.min(1, dt * 12);
    }
    const kick = b.fired !== undefined ? Math.max(0, 1 - (time - b.fired) / 0.12) : 0;
    const hs = this.assets.turretHead(b.type, b.lv), back = kick * 4;
    const c = Math.cos(b.aim), s = Math.sin(b.aim);
    if (kick > 0) this._light(b.x + c * 30, b.y + s * 30, 80, '#ffc46b', 0.8 * kick);
    this._place(ctx, b.x - c * back, b.y - 1 - s * back, b.aim, sc);
    ctx.drawImage(hs.canvas, -hs.ax, -hs.ay, hs.w, hs.h);
    this._unplace(ctx);
  }

  _core(ctx, b, time) {
    const pulse = 0.5 + 0.5 * Math.sin(time * 3), bob = Math.sin(time * 2.2) * 1.6;
    if (this.quality !== 'low') {
      const glow = this.assets.tint(this.assets.get('glow'), '#3ea6ff');
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = 0.35 + 0.25 * pulse;
      const R = 34 + pulse * 6;
      ctx.drawImage(glow, b.x - R, b.y - 4 - R, R * 2, R * 2);
      ctx.globalAlpha = 1;
      ctx.globalCompositeOperation = 'source-over';
    }
    this._light(b.x, b.y, 130, '#3ea6ff', 0.55 + 0.2 * pulse);
    const cr = this.assets.get('crystal');
    ctx.drawImage(cr.canvas, b.x - cr.ax, b.y - cr.ay - 3 + bob, cr.w, cr.h);
    ctx.fillStyle = '#bfe6ff'; // three motes orbiting the crystal
    for (let i = 0; i < 3; i++) { const a = time * 1.6 + (i * TAU) / 3; ctx.beginPath(); ctx.arc(b.x + Math.cos(a) * 19, b.y + Math.sin(a) * 19 * 0.55 - 3, 1.9, 0, TAU); ctx.fill(); }
  }

  _tree(ctx, it, me, time, world) {
    const o = it.o, tr = it.sprite, cn = it.canopy;
    ctx.drawImage(tr.canvas, o.x - tr.ax, o.y - tr.ay, tr.w, tr.h);
    const cy = o.y - 30;
    const sway = this.quality === 'low' ? 0 : Math.sin(time * 1.3 + o.id * 0.7) * 0.9;
    // see-through when you walk behind it, so you never lose your character under the leaves
    const behind = me && me.y < o.y + 6 && Math.abs(me.x - o.x) < 30 && me.y > cy - 34;
    if (behind) ctx.globalAlpha = 0.45;
    ctx.drawImage(cn.canvas, o.x - cn.ax + sway, cy - cn.ay, cn.w, cn.h);
    if (behind) ctx.globalAlpha = 1;
    const hp = world.nodeHp.get(o.id);
    if (hp !== undefined && hp > 0) this._bar(ctx, o.x, cy - 34, 26, hp / 100, '#7bd957');
  }

  /** A little star that twinkles on chests (and now and then on iron ore) so they catch the eye. */
  _glint(ctx, o, time) {
    if (this.quality === 'low') return;
    const box = o.kind === 'crate';
    const period = box ? 2.6 : o.kind === 'gold' ? 2 : 4.5, t = ((time + o.id * 0.37) % period) / 0.5;
    if (t > 1) return;
    const k = Math.sin(t * Math.PI), x = o.x + (box ? 8 : 6), y = o.y - (box ? 12 : 8), r = 5.5 * k;
    ctx.fillStyle = '#fffbe0';
    ctx.beginPath(); ctx.moveTo(x, y - r); ctx.lineTo(x + r * 0.25, y - r * 0.25); ctx.lineTo(x + r, y); ctx.lineTo(x + r * 0.25, y + r * 0.25);
    ctx.lineTo(x, y + r); ctx.lineTo(x - r * 0.25, y + r * 0.25); ctx.lineTo(x - r, y); ctx.lineTo(x - r * 0.25, y - r * 0.25); ctx.closePath(); ctx.fill();
  }

  _nestGlow(ctx, o, time) {
    const glow = this.assets.tint(this.assets.get('glow'), '#8eff5a'), R = 46 + Math.sin(time * 2 + o.id) * 6;
    this._light(o.x, o.y, 110, '#8eff5a', 0.45);
    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = 0.28;
    ctx.drawImage(glow, o.x - R, o.y - R, R * 2, R * 2);
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
  }

  _zap(ctx, b, time) {
    b._seed ??= hashId(b.id);
    const k = Math.floor(time * 9 + b._seed);
    if ((k * 7 + b._seed) % 5 > 1) return; // a crackle now and then
    const a = ((k * 2654435761) % 1000) / 1000 * TAU, r = 9 + ((k * 40503) % 7);
    this._light(b.x, b.y, 40, '#7be8ff', 0.6);
    ctx.strokeStyle = '#bff4ff'; ctx.lineWidth = 1.6; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(b.x, b.y);
    ctx.lineTo(b.x + Math.cos(a + 0.5) * r * 0.5, b.y + Math.sin(a + 0.5) * r * 0.5);
    ctx.lineTo(b.x + Math.cos(a) * r, b.y + Math.sin(a) * r);
    ctx.stroke();
  }

  /** Cracks once a building is hurt, and smoke when it is close to falling. */
  _damage(ctx, b, x, y, W, H, frac, time) {
    ctx.strokeStyle = 'rgba(29,34,44,0.6)'; ctx.lineWidth = 1.5; ctx.lineCap = 'round';
    const cx = b.x, cy = b.y, R = Math.min(W, H) * 0.4;
    ctx.beginPath();
    ctx.moveTo(cx - R, cy - R * 0.55); ctx.lineTo(cx - R * 0.35, cy - R * 0.1); ctx.lineTo(cx - R * 0.05, cy + R * 0.15); ctx.lineTo(cx + R * 0.55, cy - R * 0.95);
    ctx.moveTo(cx - R * 0.35, cy - R * 0.1); ctx.lineTo(cx - R * 0.5, cy + R * 0.45);
    if (frac < 0.33) { ctx.moveTo(cx + R, cy + R * 0.35); ctx.lineTo(cx + R * 0.3, cy + R * 0.1); ctx.lineTo(cx, cy + R * 0.9); ctx.moveTo(cx + R * 0.3, cy + R * 0.1); ctx.lineTo(cx + R * 0.45, cy - R * 0.3); }
    ctx.stroke();
    if (frac < 0.33 && this.quality !== 'low') { // smoke rising
      for (let i = 0; i < 3; i++) {
        const t = (time * 0.55 + i / 3 + (b.x % 7) * 0.1) % 1;
        ctx.globalAlpha = (1 - t) * 0.42;
        ctx.fillStyle = '#5a5f68';
        ctx.beginPath(); ctx.arc(cx + Math.sin(t * 5 + i) * 4, cy - 6 - t * 26, 4 + t * 7, 0, TAU); ctx.fill();
      }
      ctx.globalAlpha = 1;
    }
  }

  _zombie(ctx, e, time, scale) {
    const row = e.row, ti = row[1], type = ZOMBIE_BY_ID[ti] ?? 'walker', T = ZOMBIES[type], r = T.radius, st = row[5];
    const boss = type === 'boss', hp = row[4];
    if (e._hp !== undefined && hp < e._hp && time - (e._hitFx ?? -9) > 0.4) e._hit = time; // hit blink when the hp% drops (if no hit event did it already)
    e._hp = hp;
    const hitT = time - (e._hit ?? -9);
    const frame = (e._frame = Math.floor(time * LOOKS[type].fps + row[0] * 0.37) & 3);
    const sp = this.assets.zombie(ti, this._look(type, row), frame);
    if (st === 6) { // a boss travelling underground: only a churning hole is left where it dug in
      ctx.fillStyle = 'rgba(60,42,26,0.85)'; ctx.beginPath(); ctx.ellipse(e.x, e.y, r * 0.9, r * 0.6, 0, 0, TAU); ctx.fill();
      ctx.fillStyle = '#7a5a38';
      for (let i = 0; i < 6; i++) { const a = i + time * 2; ctx.beginPath(); ctx.arc(e.x + Math.cos(a) * r, e.y + Math.sin(a) * r * 0.7, 5, 0, TAU); ctx.fill(); }
      return;
    }
    if (this.shadows) this._shadow(ctx, e.x + r * 0.12, e.y + r * 0.45, r * 2.4, r * 1.3);
    let fwd = st === 1 ? (Math.sin(time * 22 + row[0]) * 0.5 + 0.5) * r * 0.35 : 0; // lunge at the target
    if (st === 4) fwd += Math.sin(time * 40) * 1.5; // boss charge rumble
    if (st === 5) fwd += Math.sin(time * 55) * 3; // digging in
    const sc = hitT < 0.12 ? 1.1 - hitT * 0.8 : 1; // squash on hit
    const c = Math.cos(e.aim), sn = Math.sin(e.aim);
    let kx = 0, ky = 0, tilt = 0;
    if (e._ka !== undefined && hitT < 0.16) { // flinch: jolted the way the hit pushed, with a little twist
      const k = (1 - hitT / 0.16) ** 2 * (e._kick ?? 4);
      kx = Math.cos(e._ka) * k; ky = Math.sin(e._ka) * k;
      tilt = (e.row[0] % 2 ? 0.05 : -0.05) * k;
    }
    this._place(ctx, e.x + c * fwd + kx, e.y + sn * fwd + ky, e.aim + tilt, sc);
    ctx.drawImage(sp.canvas, -sp.ax, -sp.ay, sp.w, sp.h);
    let tint = null, ta = 0;
    if (hitT < 0.1) { tint = '#ffffff'; ta = 0.9 * (1 - hitT / 0.1); }
    else if (st === 2 && Math.sin(time * 30) > 0) { tint = '#fff2a8'; ta = 0.8; } // exploder fuse blink
    else if (st === 3) { tint = '#ff3b3b'; ta = 0.35 + 0.25 * Math.sin(time * 18); } // boss slam wind-up
    else if (st === 7) { tint = '#7be8ff'; ta = 0.4 + 0.3 * Math.sin(time * 24); } // storm nova charging
    else if (st === 5) { tint = '#7a5a38'; ta = 0.45; } // digging
    if (tint) { ctx.globalAlpha = ta; ctx.drawImage(this.assets.tint(sp, tint), -sp.ax, -sp.ay, sp.w, sp.h); ctx.globalAlpha = 1; }
    this._unplace(ctx);
    if (st === 3) { // slam windup warning ring
      ctx.strokeStyle = 'rgba(255,60,60,0.8)'; ctx.lineWidth = 3 / scale; ctx.beginPath(); ctx.arc(e.x, e.y, 120 * (0.4 + 0.6 * ((time * 1) % 1)), 0, TAU); ctx.stroke();
    }
    if (st === 2) { ctx.strokeStyle = 'rgba(255,90,60,0.55)'; ctx.lineWidth = 2 / scale; ctx.beginPath(); ctx.arc(e.x, e.y, 75, 0, TAU); ctx.stroke(); }
    if (hp < 100 || boss) this._bar(ctx, e.x, e.y - r - 12, boss ? 60 : 24, hp / 100, boss ? '#ff5a5f' : '#7bd957');
  }

  _projectile(ctx, pr, time) {
    const kind = pr.row[1];
    if (kind === 6) { // boss fireball: a steady ball of fire with a glow
      const r = 9 + Math.sin(time * 30 + pr.row[0]) * 1.5;
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = 0.8;
      ctx.drawImage(this.assets.tint(this.assets.get('glow'), '#ff6a1a'), pr.x - r * 2, pr.y - r * 2, r * 4, r * 4);
      ctx.globalAlpha = 1;
      ctx.globalCompositeOperation = 'source-over';
      ctx.fillStyle = '#ff8a2a'; ctx.beginPath(); ctx.arc(pr.x, pr.y, r * 0.75, 0, TAU); ctx.fill();
      ctx.fillStyle = '#fff0a0'; ctx.beginPath(); ctx.arc(pr.x, pr.y, r * 0.4, 0, TAU); ctx.fill();
      this._light(pr.x, pr.y, 60, '#ff8a3a', 0.55);
      return;
    }
    if (kind === 1) { // flame: a fireball that swells and fades
      pr.t0 ??= time;
      const age = Math.min(0.45, time - pr.t0), r = 7 + age * 30;
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = 0.85 - age;
      ctx.drawImage(this.assets.tint(this.assets.get('glow'), '#ff7a2a'), pr.x - r, pr.y - r, r * 2, r * 2);
      ctx.globalAlpha = 1;
      ctx.globalCompositeOperation = 'source-over';
      ctx.fillStyle = 'rgba(255,236,150,0.9)'; ctx.beginPath(); ctx.arc(pr.x, pr.y, Math.max(1.5, 4.5 - age * 8), 0, TAU); ctx.fill();
      this._light(pr.x, pr.y, 46, '#ff9a3a', 0.5);
      return;
    }
    const c = Math.cos(pr.aim), s = Math.sin(pr.aim);
    ctx.lineCap = 'round';
    if (kind === 3) { // crossbow bolt: shaft, steel tip and red fletching
      ctx.strokeStyle = INK; ctx.lineWidth = 3.4;
      ctx.beginPath(); ctx.moveTo(pr.x - c * 14, pr.y - s * 14); ctx.lineTo(pr.x + c * 4, pr.y + s * 4); ctx.stroke();
      ctx.strokeStyle = '#a5784a'; ctx.lineWidth = 1.8; ctx.stroke();
      ctx.fillStyle = '#e04848'; ctx.strokeStyle = INK; ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(pr.x - c * 14, pr.y - s * 14); ctx.lineTo(pr.x - c * 9 - s * 3.6, pr.y - s * 9 + c * 3.6); ctx.lineTo(pr.x - c * 9 + s * 3.6, pr.y - s * 9 - c * 3.6); ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#dfe6ee';
      ctx.beginPath(); ctx.moveTo(pr.x + c * 8, pr.y + s * 8); ctx.lineTo(pr.x + c * 3 - s * 2.6, pr.y + s * 3 + c * 2.6); ctx.lineTo(pr.x + c * 3 + s * 2.6, pr.y + s * 3 - c * 2.6); ctx.closePath(); ctx.fill(); ctx.stroke();
      return;
    }
    if (kind === 4) { // grenade: a spinning green ball with a shadow below it
      pr.t0 ??= time;
      const age = time - pr.t0, lift = Math.sin(Math.min(1, age / 0.75) * Math.PI) * 10, spin = age * 14;
      ctx.fillStyle = 'rgba(0,0,0,0.25)'; ctx.beginPath(); ctx.ellipse(pr.x, pr.y + 3, 5, 3, 0, 0, TAU); ctx.fill();
      const gy = pr.y - lift;
      ctx.fillStyle = '#4e7a3a'; ctx.strokeStyle = INK; ctx.lineWidth = 1.6;
      ctx.beginPath(); ctx.arc(pr.x, gy, 5, 0, TAU); ctx.fill(); ctx.stroke();
      ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(pr.x - Math.cos(spin) * 4.4, gy - Math.sin(spin) * 4.4); ctx.lineTo(pr.x + Math.cos(spin) * 4.4, gy + Math.sin(spin) * 4.4); ctx.stroke();
      ctx.fillStyle = (time * 8) % 1 > 0.5 ? '#ff5a3a' : '#ffd34d'; ctx.beginPath(); ctx.arc(pr.x + Math.cos(spin + 1.6) * 3, gy + Math.sin(spin + 1.6) * 3, 1.3, 0, TAU); ctx.fill();
      return;
    }
    if (kind === 5) { // rocket: body with fins and a flame trail
      ctx.globalCompositeOperation = 'lighter';
      ctx.drawImage(this.assets.tint(this.assets.get('glow'), '#ff8a2a'), pr.x - c * 14 - 12, pr.y - s * 14 - 12, 24, 24);
      ctx.globalCompositeOperation = 'source-over';
      ctx.strokeStyle = 'rgba(200,200,200,0.35)'; ctx.lineWidth = 5; ctx.beginPath(); ctx.moveTo(pr.x - c * 34, pr.y - s * 34); ctx.lineTo(pr.x - c * 12, pr.y - s * 12); ctx.stroke();
      ctx.strokeStyle = INK; ctx.lineWidth = 6; ctx.beginPath(); ctx.moveTo(pr.x - c * 9, pr.y - s * 9); ctx.lineTo(pr.x + c * 7, pr.y + s * 7); ctx.stroke();
      ctx.strokeStyle = '#5a7a3a'; ctx.lineWidth = 3.6; ctx.stroke();
      ctx.fillStyle = '#d23b2e'; ctx.beginPath(); ctx.arc(pr.x + c * 7, pr.y + s * 7, 2.6, 0, TAU); ctx.fill();
      this._light(pr.x, pr.y, 60, '#ff9a3a', 0.6);
      return;
    }
    if (kind === 2) { // acid spit with a dripping trail
      ctx.fillStyle = 'rgba(123,255,90,0.35)';
      ctx.beginPath(); ctx.arc(pr.x - c * 9, pr.y - s * 9, 3.4, 0, TAU); ctx.arc(pr.x - c * 16, pr.y - s * 16, 2.2, 0, TAU); ctx.fill();
      ctx.fillStyle = '#7bff5a'; ctx.strokeStyle = INK; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.arc(pr.x, pr.y, 5.5, 0, TAU); ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#e6ffd0'; ctx.beginPath(); ctx.arc(pr.x - 1.6, pr.y - 1.6, 1.6, 0, TAU); ctx.fill();
      this._light(pr.x, pr.y, 40, '#7bff5a', 0.5);
      return;
    }
    // bullet: a hot tracer streak (our own: styled per gun, starting at the muzzle)
    const st = BULLET[pr.w] ?? BULLET.def;
    let len = st.len;
    if (pr.x0 !== undefined) {
      len = Math.min(len, Math.hypot(pr.x - pr.x0, pr.y - pr.y0));
      if (pr.dead) len *= Math.max(0, 1 - pr.fade / 0.06);
      if (len < 0.5) return;
    }
    ctx.strokeStyle = st.glow; ctx.lineWidth = st.w * 2.2;
    ctx.beginPath(); ctx.moveTo(pr.x - c * len, pr.y - s * len); ctx.lineTo(pr.x + c * 2, pr.y + s * 2); ctx.stroke();
    ctx.strokeStyle = st.core; ctx.lineWidth = st.w;
    ctx.beginPath(); ctx.moveTo(pr.x - c * len * 0.6, pr.y - s * len * 0.6); ctx.lineTo(pr.x + c * 2.5, pr.y + s * 2.5); ctx.stroke();
    if (pr.w === 'sniper_rifle') this._light(pr.x, pr.y, 50, '#fff1c9', 0.5);
  }

  _preview(ctx, pv) {
    const x = pv.tx * TILE_SIZE, y = pv.ty * TILE_SIZE, W = pv.w * TILE_SIZE, H = pv.h * TILE_SIZE;
    const sp = this.assets.getBuilding(pv.type, 1, pv.w, pv.h, false);
    ctx.globalAlpha = 0.6;
    ctx.drawImage(sp.canvas, x - sp.ax, y - sp.ay, sp.w, sp.h);
    ctx.globalAlpha = 0.45;
    ctx.fillStyle = pv.ok ? '#3ddc5a' : '#ff3b3b';
    ctx.fillRect(x, y, W, H);
    ctx.globalAlpha = 1;
    ctx.strokeStyle = pv.ok ? '#b8ffc6' : '#ffc0c0'; ctx.lineWidth = 2;
    ctx.strokeRect(x, y, W, H);
    const def = BUILDINGS[pv.type];
    const reach = def.turret ? turretStats(pv.type, 1).range : def.frost ? def.frost.radius[0] : def.mine ? def.mine.radius[0] : 0;
    if (reach) { ctx.strokeStyle = 'rgba(255,255,255,0.4)'; ctx.beginPath(); ctx.arc(x + W / 2, y + H / 2, reach, 0, TAU); ctx.stroke(); }
  }

  /**
   * The ground is drawn from pre-rendered 8×8-tile chunks: about 6–15 drawImage calls per frame
   * instead of 400+ single tiles (a big saving on phones). Chunks are built on first sight and the
   * least recently used are dropped, so memory stays bounded.
   */
  _terrain(ctx, cam) {
    const CW = CHUNK * TILE_SIZE, N = MAP_TILES / CHUNK;
    const x0 = Math.max(0, Math.floor((cam.x - cam.worldViewW / 2) / CW)), x1 = Math.min(N - 1, Math.floor((cam.x + cam.worldViewW / 2) / CW));
    const y0 = Math.max(0, Math.floor((cam.y - cam.worldViewH / 2) / CW)), y1 = Math.min(N - 1, Math.floor((cam.y + cam.worldViewH / 2) / CW));
    // Chunk resolution follows the screen: phones show < 1 device pixel per world unit, so 1× is plenty.
    const ss = this.quality === 'low' || this.dpr * cam.scale <= 1.2 ? 1 : 2;
    const ck = ss * 2 + (this.quality === 'low' ? 1 : 0); // Low paints fewer ground details
    if (ck !== this._chunkSS) { this.chunks.clear(); this._chunkSS = ck; }
    // keep every visible chunk plus a margin, so zooming out never rebuilds chunks every frame
    this._maxChunks = ss === 1 ? N * N : Math.max(MAX_CHUNKS, (x1 - x0 + 1) * (y1 - y0 + 1) + 12);
    for (let cy = y0; cy <= y1; cy++)
      for (let cx = x0; cx <= x1; cx++)
        // +0.5 overdraw hides hairline seams between chunks at fractional zoom
        ctx.drawImage(this._chunk(cx, cy, ss), cx * CW, cy * CW, CW + 0.5, CW + 0.5);
    // Paint one more chunk per frame around the view, so walking never waits for a new chunk.
    if (ss === 1 && this.chunks.size < N * N && (this._warm = (this._warm ?? 0) + 1) % 3 === 0) {
      const mx = Math.floor(cam.x / CW), my = Math.floor(cam.y / CW);
      for (let ring = 1; ring < N; ring++) {
        let done = false;
        for (let cy = my - ring; cy <= my + ring && !done; cy++)
          for (let cx = mx - ring; cx <= mx + ring && !done; cx++) {
            if (cx < 0 || cy < 0 || cx >= N || cy >= N || this.chunks.has(cy * 64 + cx)) continue;
            this._chunk(cx, cy, ss); done = true;
          }
        if (done) break;
      }
    }
  }

  _chunk(cx, cy, ss) {
    const key = cy * 64 + cx;
    let c = this.chunks.get(key);
    if (c) { this.chunks.delete(key); this.chunks.set(key, c); return c; }
    const CW = CHUNK * TILE_SIZE;
    c = document.createElement('canvas');
    c.width = c.height = CW * ss;
    const g = c.getContext('2d', { alpha: false });
    g.scale(ss, ss);
    paintChunk(g, this.map, cx * CHUNK, cy * CHUNK, CHUNK, { detail: this.quality !== 'low' });
    this.chunks.set(key, c);
    while (this.chunks.size > (this._maxChunks ?? MAX_CHUNKS)) this.chunks.delete(this.chunks.keys().next().value);
    return c;
  }

  /** Bomb mode: the two plant sites painted on the ground, and the dropped or planted bomb. */
  _sites(ctx, camera, m, time) {
    for (const st of this.map.sites) {
      if (!camera.sees(st.x, st.y, st.r + 20)) continue;
      const hot = m?.b === 'planted' && m.site === st.name;
      ctx.fillStyle = hot ? 'rgba(255,90,95,0.22)' : 'rgba(255,211,77,0.14)';
      ctx.strokeStyle = hot ? 'rgba(255,90,95,0.9)' : 'rgba(255,211,77,0.75)'; ctx.lineWidth = 4; ctx.setLineDash([16, 10]);
      ctx.beginPath(); ctx.arc(st.x, st.y, st.r, 0, TAU); ctx.fill(); ctx.stroke(); ctx.setLineDash([]);
      ctx.font = `900 64px ${NAME_FONT}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillStyle = hot ? 'rgba(255,90,95,0.6)' : 'rgba(255,211,77,0.45)'; ctx.fillText(st.name, st.x, st.y);
      ctx.textBaseline = 'alphabetic';
    }
    if (m?.bx !== null && m?.bx !== undefined && (m.b === 'planted' || m.b === 'dropped')) {
      const x = m.bx, y = m.by, blink = m.b === 'planted' && (time * (m.t < 10 ? 4 : 1.5)) % 1 < 0.5;
      if (m.b === 'planted') this._light(x, y, 90, '#ff5a5f', blink ? 0.8 : 0.3);
      ctx.fillStyle = 'rgba(0,0,0,0.25)'; ctx.beginPath(); ctx.ellipse(x + 2, y + 6, 14, 5, 0, 0, TAU); ctx.fill();
      ctx.fillStyle = '#5a4632'; ctx.strokeStyle = '#1d2b3a'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.roundRect(x - 12, y - 8, 24, 16, 3); ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#c0392b'; ctx.fillRect(x - 9, y - 5, 5, 10); ctx.fillRect(x - 2, y - 5, 5, 10);
      ctx.fillStyle = blink ? '#ff5a5f' : '#2b1010'; ctx.beginPath(); ctx.arc(x + 7, y, 2.6, 0, TAU); ctx.fill();
    }
  }

  _player(ctx, p, isLocal, time, scale) {
    if (p.state === 3 || p.state === 2) return; // eliminated, or dead and waiting to respawn
    const downed = p.state === 1;
    if (isLocal) { // a ring on the ground so you can always find yourself (a blue arc while the dash recharges)
      ctx.strokeStyle = 'rgba(255,255,255,0.6)'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.ellipse(p.x, p.y + 3, 18 + Math.sin(time * 4) * 0.8, 14, 0, 0, TAU); ctx.stroke();
      if (p.dashCharge < 1 && !downed) {
        ctx.strokeStyle = 'rgba(123,232,255,0.6)'; ctx.lineWidth = 2.5; // dash recharging
        ctx.beginPath(); ctx.ellipse(p.x, p.y + 3, 18, 14, 0, -Math.PI / 2, -Math.PI / 2 + TAU * p.dashCharge); ctx.stroke();
      }
    }
    if (this.shadows && !p.seated) this._shadow(ctx, p.x + 1.5, p.y + 6, p.vehicle === 2 ? 58 : p.vehicle ? 46 : 30, p.vehicle ? 26 : 17);
    if (p.zombie) { ctx.fillStyle = 'rgba(110,190,60,0.22)'; ctx.beginPath(); ctx.arc(p.x, p.y, 26, 0, TAU); ctx.fill(); }
    const flash = p.hurt > 0 && ((p.hurt * 28) | 0) % 2 === 0;
    if (p.kick > 0.3) this._light(p.x + Math.cos(p.aim) * 22, p.y + Math.sin(p.aim) * 22, 70, '#ffc46b', p.kick * 0.7);
    else if (!isLocal) this._light(p.x, p.y, 70, '#fff1c9', 0.22);
    if (p.dashing && !p.vehicle && !downed) { // dash: fading cyan-tinted afterimages trail behind
      const ca = Math.cos(p.dashA), sa = Math.sin(p.dashA);
      for (let i = 3; i >= 1; i--) {
        const gx = p.x - ca * i * 15, gy = p.y - sa * i * 15;
        ctx.globalAlpha = 0.3 / i;
        ctx.fillStyle = '#7be8ff';
        ctx.beginPath(); ctx.arc(gx, gy, 15, 0, TAU); ctx.fill();
        ctx.globalAlpha = 0.42 / i;
        this._place(ctx, gx, gy, p.aim, 1);
        this._body(ctx, p, false, false, time);
        this._unplace(ctx);
      }
      ctx.globalAlpha = 1;
    }
    this._place(ctx, p.x, p.y, p.aim, 1);
    if (downed) ctx.globalAlpha = 0.85;
    if (p.vehicle && !downed) drawVehicle(ctx, p.vehicle, flash, p.moving, time);
    this._body(ctx, p, flash, downed, time);
    ctx.globalAlpha = 1;
    this._unplace(ctx);
    if (p.infected && !p.zombie) { // green bubbles rising over an infected player
      ctx.fillStyle = 'rgba(130,210,80,0.85)';
      for (let i = 0; i < 3; i++) { const k = (time * 0.8 + i / 3) % 1; ctx.beginPath(); ctx.arc(p.x - 8 + i * 8, p.y - 22 - k * 16, 2.5 * (1 - k) + 1, 0, TAU); ctx.fill(); }
    }
    if (p.bomb) { // the bomb carrier wears it on their back
      const bx = p.x - Math.cos(p.aim) * 12, by = p.y - Math.sin(p.aim) * 12;
      ctx.fillStyle = '#c0392b'; ctx.strokeStyle = '#1d2b3a'; ctx.lineWidth = 1.6;
      ctx.beginPath(); ctx.roundRect(bx - 6, by - 4, 12, 8, 2); ctx.fill(); ctx.stroke();
      ctx.fillStyle = (time * 2) % 1 < 0.5 ? '#ff5a5f' : '#4a1010'; ctx.beginPath(); ctx.arc(bx, by, 1.8, 0, TAU); ctx.fill();
    }

    if (this.showNames && !p.seated) { // a passenger's name would sit on the driver's
      const fs = 13 / scale; // constant on-screen size regardless of zoom
      const f = `${Math.round(fs * 4) / 4}px ${NAME_FONT}`;
      if (f !== this._nameFont || ctx.font !== this._nameFontSet) { ctx.font = f; this._nameFont = f; this._nameFontSet = ctx.font; }
      ctx.textAlign = 'center';
      ctx.lineWidth = 3.5 / scale; ctx.strokeStyle = 'rgba(29,43,58,0.9)'; ctx.lineJoin = 'round';
      const who = p.tag ? `${p.champ ? '👑' : ''}[${p.tag}] ${p.name}` : p.name;
      const base = p.human ? p.name : p.lv ? `Lv ${p.lv} · ${who}` : who;
      const label = p.connected ? base : `${base} (offline)`, ny = p.y - 24 - 2 / scale;
      ctx.strokeText(label, p.x, ny);
      ctx.fillStyle = p.human ? (p.state === 0 && p.stranded ? '#ffd34d' : '#9be8ff') : p.connected ? '#fff' : '#ff9a9a';
      ctx.fillText(label, p.x, ny);
    }
    if (p.human && p.hpPct < 100) this._bar(ctx, p.x, p.y - 20, 26, p.hpPct / 100, '#7be8ff');
    if (p.chat && p.chat.until > time) this._bubble(ctx, p, time, scale);
    if (downed) { // pulsing red ring, revive progress and dizzy stars
      const R = 12;
      ctx.strokeStyle = `rgba(255,70,70,${0.6 + Math.sin(time * 6) * 0.3})`; ctx.lineWidth = 3 / scale;
      ctx.beginPath(); ctx.arc(p.x, p.y, R + 8, 0, TAU); ctx.stroke();
      if (p.revive > 0) { ctx.strokeStyle = '#7bd957'; ctx.lineWidth = 5 / scale; ctx.beginPath(); ctx.arc(p.x, p.y, R + 13, -Math.PI / 2, -Math.PI / 2 + TAU * p.revive); ctx.stroke(); }
      ctx.fillStyle = '#ffd34d'; ctx.strokeStyle = '#1d2b3a'; ctx.lineWidth = 1;
      for (let i = 0; i < 3; i++) {
        const a = time * 3 + (i * TAU) / 3, sx = p.x + Math.cos(a) * 11, sy = p.y - 12 + Math.sin(a) * 4;
        star(ctx, sx, sy, 3.2);
      }
    }
  }
}

/** A player's body and weapon at the current transform. A turned player is drawn as a zombie with claws. */
Renderer.prototype._body = function body(ctx, p, flash, downed, time) {
  if (p.zombie) { // turned: green skin, torn look, bare claws
    const { skin, hat, hair, color } = p;
    p.skin = '#8fbf6a'; p.hat = 'none'; p.hair = '#4f6b35'; p.color = '#7d8a6c'; // grey-green rags, rotten skin
    drawPlayer(ctx, p, 'claws', flash, downed, time);
    p.skin = skin; p.hat = hat; p.hair = hair; p.color = color;
  } else drawPlayer(ctx, p, WEAPON_ORDER[p.wi] ?? 'pistol', flash, downed, time);
};

/** Quick-chat speech bubble above a player (screen-sized text; emojis are drawn bigger). */
Renderer.prototype._bubble = function bubble(ctx, p, time, scale) {
  const { until, emoji } = p.chat, dur = p.chat.dur ?? 3.2;
  const text = p.chat.text.length > 36 ? `${p.chat.text.slice(0, 34)}…` : p.chat.text;
  const left = until - time, pop = Math.min(1, (dur - left) * 8), fade = Math.min(1, left * 3);
  const fs = (emoji ? 22 : 13) / scale * (0.7 + 0.3 * pop);
  ctx.font = `${Math.round(fs * 4) / 4}px ${NAME_FONT}`;
  ctx.textAlign = 'center';
  const w = ctx.measureText(text).width + 14 / scale, h = fs + 10 / scale;
  const bx = p.x, by = p.y - 26 - (this.showNames ? 20 / scale : 2 / scale) - 6 / scale - h / 2; // the tail ends just above the name tag
  ctx.globalAlpha = fade;
  ctx.fillStyle = '#ffffff'; ctx.strokeStyle = INK; ctx.lineWidth = 2 / scale;
  ctx.beginPath(); ctx.roundRect(bx - w / 2, by - h / 2, w, h, 7 / scale); ctx.fill(); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(bx - 4 / scale, by + h / 2 - 0.5 / scale); ctx.lineTo(bx, by + h / 2 + 6 / scale); ctx.lineTo(bx + 4 / scale, by + h / 2 - 0.5 / scale); ctx.fill();
  ctx.beginPath(); ctx.moveTo(bx - 4 / scale, by + h / 2); ctx.lineTo(bx, by + h / 2 + 6 / scale); ctx.lineTo(bx + 4 / scale, by + h / 2); ctx.stroke();
  ctx.fillStyle = INK; ctx.textBaseline = 'middle';
  ctx.fillText(text, bx, by + 1 / scale);
  ctx.textBaseline = 'alphabetic';
  ctx.globalAlpha = 1;
  this._nameFont = null; // font changed
};

function star(ctx, x, y, r) {
  ctx.beginPath();
  for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + (i * Math.PI) / 5, d = i % 2 ? r * 0.45 : r; ctx.lineTo(x + Math.cos(a) * d, y + Math.sin(a) * d); }
  ctx.closePath(); ctx.fill(); ctx.stroke();
}

function bySortY(a, b) { return a.sortY - b.sortY; }
function wrap(v, m) { return ((v % m) + m) % m; }
function hashId(id) { let h = 7; const t = String(id); for (let i = 0; i < t.length; i++) h = (h * 31 + t.charCodeAt(i)) % 9973; return h; }

export { WORLD_SIZE };
