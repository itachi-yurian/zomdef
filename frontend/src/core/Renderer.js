import { TILE_SIZE, MAP_TILES, WORLD_SIZE, TERRAIN, ZOMBIES, ZOMBIE_BY_ID, BOSS_VARIANTS, BUILDINGS, turretStats, WEAPON_ORDER } from '@zd/shared';

const TAU = Math.PI * 2;
const INK = '#1d2b3a';
const CHUNK = 8; // terrain chunk size in tiles (MAP_TILES is a multiple of it)
const MAX_CHUNKS = 30; // at 2×: 1 MB each; at 1× the whole map (100 chunks) is only ~25 MB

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

    // Pre-compute which dirt tiles border grass (for the lip sprites).
    this.dirtMask = new Uint8Array(MAP_TILES * MAP_TILES);
    const t = map.tiles;
    const isGrass = (x, y) => x < 0 || y < 0 || x >= MAP_TILES || y >= MAP_TILES || t[y * MAP_TILES + x] === TERRAIN.GRASS;
    for (let y = 0; y < MAP_TILES; y++)
      for (let x = 0; x < MAP_TILES; x++)
        if (t[y * MAP_TILES + x] === TERRAIN.DIRT)
          this.dirtMask[y * MAP_TILES + x] = (isGrass(x, y - 1) ? 1 : 0) | (isGrass(x + 1, y) ? 2 : 0) | (isGrass(x, y + 1) ? 4 : 0) | (isGrass(x - 1, y) ? 8 : 0);

    // Static draw items, built once.
    this.staticItems = map.objects.map((o) => {
      let sprite;
      if (o.w) sprite = assets.getSized(o.kind, o.variant ?? 0, o.w, o.h);
      else sprite = assets.get(o.kind === 'nest' || o.kind === 'loot' ? o.kind : `${o.kind}${o.variant ?? 0}`);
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
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = '#1d2b3a';
    ctx.fillRect(0, 0, this.canvas.width, this.canvas.height);
    // world -> device pixels
    ctx.setTransform(dpr * s, 0, 0, dpr * s, dpr * (camera.viewW / 2 - camera.x * s), dpr * (camera.viewH / 2 - camera.y * s));

    this._terrain(ctx, camera);
    if (scene.showGrid) this._grid(ctx, camera);

    // --- depth-sorted entities --------------------------------------------
    const list = this.drawList;
    list.length = 0;
    for (const it of this.staticItems) {
      if (!camera.sees(it.o.x, it.o.y, it.ext)) continue;
      if (world.isDead(it.o.id) || (it.o.kind === 'loot' && world.deadLoot.has(it.o.id))) continue;
      list.push(it);
    }
    for (const b of world.buildings.values()) {
      if (!camera.sees(b.x, b.y, 80)) continue;
      b._k = 1; b.sortY = b.y + (b.h * TILE_SIZE) / 2 - (BUILDINGS[b.type].blocks ? 0 : 40);
      list.push(b);
    }
    for (const z of zombies.values()) {
      if (!camera.sees(z.x, z.y, 60)) continue;
      z._k = 2; z.sortY = z.y; list.push(z);
    }
    for (const p of players) { p._k = 3; p.sortY = p.y; list.push(p); }
    list.sort(bySortY);
    for (let i = 0; i < list.length; i++) {
      const it = list[i];
      switch (it._k) {
        case 0: {
          const sp = it.sprite;
          ctx.drawImage(sp.canvas, it.o.x - sp.ax, it.o.y - sp.ay, sp.w, sp.h);
          const hp = world.nodeHp.get(it.o.id);
          if (hp !== undefined && hp > 0) this._bar(ctx, it.o.x, it.o.y - 30, 26, hp / 100, '#7bd957', s);
          break;
        }
        case 1: this._building(ctx, it, selected === it, zombies, time, s); break;
        case 2: this._zombie(ctx, it, time, s); break;
        default: this._player(ctx, it, localId === it.id, time, s);
      }
    }

    for (const pr of projectiles.values()) this._projectile(ctx, pr);
    if (preview) this._preview(ctx, preview);
    effects.draw(ctx, camera);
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

  _bar(ctx, x, y, w, frac, color, scale) {
    const h = 5;
    ctx.fillStyle = 'rgba(29,43,58,0.85)';
    ctx.fillRect(x - w / 2 - 1, y - 1, w + 2, h + 2);
    ctx.fillStyle = color;
    ctx.fillRect(x - w / 2, y, w * Math.max(0, Math.min(1, frac)), h);
  }

  _building(ctx, b, selected, zombies, time, scale) {
    const sp = this.assets.getBuilding(b.type, b.lv, b.w, b.h, b.open);
    const x = b.x - (b.w * TILE_SIZE) / 2, y = b.y - (b.h * TILE_SIZE) / 2;
    ctx.drawImage(sp.canvas, x - 4, y - 3, sp.w, sp.h);
    const def = BUILDINGS[b.type];
    if (def.turret) { // barrel tracks the nearest zombie in range (cosmetic: the server does the real aiming)
      const st = turretStats(b.type, b.lv);
      let best = null, bd = st.range * st.range;
      for (const z of zombies.values()) { const dx = z.x - b.x, dy = z.y - b.y, d = dx * dx + dy * dy; if (d < bd) { bd = d; best = z; } }
      if (best) b.aim = Math.atan2(best.y - b.y, best.x - b.x);
      b.aim ??= 0;
      ctx.save(); ctx.translate(b.x, b.y); ctx.rotate(b.aim);
      ctx.fillStyle = b.type === 'flame_turret' ? '#d9603a' : '#2b3340'; ctx.strokeStyle = '#1d2b3a'; ctx.lineWidth = 2;
      const len = b.type === 'sniper_turret' ? 30 : b.type === 'machine_gun_turret' ? 24 : 20;
      ctx.beginPath(); ctx.roundRect(2, -4, len, 8, 2); ctx.fill(); ctx.stroke();
      ctx.restore();
    }
    if (b.hit > 0) { b.hit -= 1 / 60; ctx.fillStyle = 'rgba(255,255,255,0.4)'; ctx.fillRect(x, y, b.w * TILE_SIZE, b.h * TILE_SIZE); }
    const frac = b.hp / b.mx;
    if (frac < 0.66) { // cracks show damage
      ctx.strokeStyle = 'rgba(20,20,20,0.55)'; ctx.lineWidth = 1.5; ctx.beginPath();
      const cx = b.x, cy = b.y, W = b.w * TILE_SIZE * 0.4;
      ctx.moveTo(cx - W, cy - W * 0.6); ctx.lineTo(cx - 2, cy + 2); ctx.lineTo(cx + W * 0.6, cy - W);
      if (frac < 0.33) { ctx.moveTo(cx + W, cy + W * 0.4); ctx.lineTo(cx, cy); ctx.lineTo(cx - W * 0.5, cy + W); }
      ctx.stroke();
    }
    if (frac < 0.999 || b.type === 'core') this._bar(ctx, b.x, y - 9, Math.max(22, b.w * 20), frac, frac > 0.5 ? '#7bd957' : frac > 0.25 ? '#ffc233' : '#ff5a5f', scale);
    if (selected) {
      ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 3 / scale; ctx.setLineDash([6 / scale, 5 / scale]);
      ctx.strokeRect(x - 3, y - 3, b.w * TILE_SIZE + 6, b.h * TILE_SIZE + 6);
      ctx.setLineDash([]);
      if (def.turret) { ctx.strokeStyle = 'rgba(255,255,255,0.35)'; ctx.lineWidth = 2 / scale; ctx.beginPath(); ctx.arc(b.x, b.y, turretStats(b.type, b.lv).range, 0, TAU); ctx.stroke(); }
      if (def.repairer) { ctx.strokeStyle = 'rgba(95,178,122,0.6)'; ctx.lineWidth = 2 / scale; ctx.beginPath(); ctx.arc(b.x, b.y, def.repairer.radius, 0, TAU); ctx.stroke(); }
    }
  }

  _zombie(ctx, e, time, scale) {
    const row = e.row, type = ZOMBIE_BY_ID[row[1]], T = ZOMBIES[type], r = T.radius, st = row[5];
    const boss = type === 'boss';
    const variant = boss ? BOSS_VARIANTS[row[7]] : null;
    const base = variant ? variant.tint : T.color;
    const phase = time * (type === 'runner' ? 14 : 7) + row[0];
    const bob = Math.sin(phase) * (type === 'runner' ? 2.4 : 1.6);
    ctx.save();
    ctx.translate(e.x, e.y);
    if (this.shadows) {
      ctx.fillStyle = 'rgba(0,0,0,0.28)';
      ctx.beginPath(); ctx.ellipse(0, r * 0.4, r * 1.05, r * 0.7, 0, 0, TAU); ctx.fill();
    }
    ctx.rotate(e.aim);
    if (st === 4) ctx.translate(Math.sin(time * 40) * 1.5, 0);
    const lunge = st === 1 ? Math.sin(time * 22) * 3 + 3 : 0;
    ctx.lineWidth = 2.2; ctx.strokeStyle = INK;
    // arms
    ctx.fillStyle = type === 'exploder' ? '#c94a2a' : base;
    for (const side of [-1, 1]) {
      ctx.beginPath(); ctx.ellipse(r * 0.7 + lunge + bob * side * 0.4, side * r * 0.75, r * 0.7, r * 0.26, 0, 0, TAU); ctx.fill(); ctx.stroke();
    }
    // body
    const flash = st === 2 && Math.sin(time * 30) > 0;
    ctx.fillStyle = flash ? '#fff2c2' : st === 3 ? '#ffd0d0' : base;
    ctx.beginPath(); ctx.ellipse(0, 0, r * 0.82, r, 0, 0, TAU); ctx.fill(); ctx.stroke();
    if (type === 'brute') { ctx.fillStyle = '#4a3a63'; for (const side of [-1, 1]) { ctx.beginPath(); ctx.arc(-1, side * r * 0.85, r * 0.42, 0, TAU); ctx.fill(); ctx.stroke(); } }
    if (type === 'exploder') { // dynamite bundle on the back
      ctx.fillStyle = '#e04a3a';
      for (let i = -1; i <= 1; i++) { ctx.beginPath(); ctx.roundRect(-r * 0.95, i * 5 - 3, r * 0.7, 6, 2); ctx.fill(); ctx.stroke(); }
      ctx.strokeStyle = '#ffd34d'; ctx.beginPath(); ctx.moveTo(-r * 0.95, 0); ctx.lineTo(-r * 1.3, Math.sin(time * 20) * 2); ctx.stroke();
    }
    // head
    ctx.strokeStyle = INK;
    ctx.fillStyle = type === 'exploder' ? '#f0a070' : lighten(base);
    ctx.beginPath(); ctx.arc(r * 0.18 + lunge, 0, r * 0.62, 0, TAU); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#e8261f';
    ctx.beginPath(); ctx.arc(r * 0.5 + lunge, -r * 0.24, 1.9 + (boss ? 1 : 0), 0, TAU); ctx.arc(r * 0.5 + lunge, r * 0.24, 1.9 + (boss ? 1 : 0), 0, TAU); ctx.fill();
    if (boss) { // horns
      ctx.fillStyle = '#efe8d2';
      for (const side of [-1, 1]) { ctx.beginPath(); ctx.moveTo(-r * 0.05, side * r * 0.45); ctx.lineTo(-r * 0.35, side * r * 0.95); ctx.lineTo(r * 0.2, side * r * 0.6); ctx.closePath(); ctx.fill(); ctx.stroke(); }
    }
    ctx.restore();
    if (st === 3) { // slam windup warning ring
      ctx.strokeStyle = 'rgba(255,60,60,0.8)'; ctx.lineWidth = 3 / scale; ctx.beginPath(); ctx.arc(e.x, e.y, 120 * (0.4 + 0.6 * ((time * 1) % 1)), 0, TAU); ctx.stroke();
    }
    if (st === 2) { ctx.strokeStyle = 'rgba(255,90,60,0.55)'; ctx.lineWidth = 2 / scale; ctx.beginPath(); ctx.arc(e.x, e.y, 75, 0, TAU); ctx.stroke(); }
    const hp = row[4];
    if (hp < 100 || boss) this._bar(ctx, e.x, e.y - r - 11, boss ? 56 : 24, hp / 100, boss ? '#ff5a5f' : '#7bd957', scale);
  }

  _projectile(ctx, pr) {
    const kind = pr.row[1];
    ctx.save();
    ctx.translate(pr.x, pr.y);
    ctx.rotate(pr.aim);
    if (kind === 1) { // flame
      ctx.fillStyle = 'rgba(255,150,40,0.85)'; ctx.beginPath(); ctx.arc(0, 0, 7, 0, TAU); ctx.fill();
      ctx.fillStyle = 'rgba(255,230,120,0.9)'; ctx.beginPath(); ctx.arc(0, 0, 3.4, 0, TAU); ctx.fill();
    } else if (kind === 2) { // spit
      ctx.fillStyle = '#7bff5a'; ctx.strokeStyle = INK; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.arc(0, 0, 5, 0, TAU); ctx.fill(); ctx.stroke();
    } else {
      ctx.fillStyle = '#fff3a8'; ctx.strokeStyle = 'rgba(255,170,40,0.9)'; ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.roundRect(-8, -1.6, 12, 3.2, 1.6); ctx.fill(); ctx.stroke();
    }
    ctx.restore();
  }

  _preview(ctx, pv) {
    const x = pv.tx * TILE_SIZE, y = pv.ty * TILE_SIZE, W = pv.w * TILE_SIZE, H = pv.h * TILE_SIZE;
    const sp = this.assets.getBuilding(pv.type, 1, pv.w, pv.h, false);
    ctx.globalAlpha = 0.6;
    ctx.drawImage(sp.canvas, x - 4, y - 3, sp.w, sp.h);
    ctx.globalAlpha = 0.45;
    ctx.fillStyle = pv.ok ? '#3ddc5a' : '#ff3b3b';
    ctx.fillRect(x, y, W, H);
    ctx.globalAlpha = 1;
    ctx.strokeStyle = pv.ok ? '#b8ffc6' : '#ffc0c0'; ctx.lineWidth = 2;
    ctx.strokeRect(x, y, W, H);
    const def = BUILDINGS[pv.type];
    if (def.turret) { ctx.strokeStyle = 'rgba(255,255,255,0.4)'; ctx.beginPath(); ctx.arc(x + W / 2, y + H / 2, turretStats(pv.type, 1).range, 0, TAU); ctx.stroke(); }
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
    if (ss !== this._chunkSS) { this.chunks.clear(); this._chunkSS = ss; }
    // keep every visible chunk plus a margin, so zooming out never rebuilds chunks every frame
    this._maxChunks = ss === 1 ? N * N : Math.max(MAX_CHUNKS, (x1 - x0 + 1) * (y1 - y0 + 1) + 12);
    for (let cy = y0; cy <= y1; cy++)
      for (let cx = x0; cx <= x1; cx++)
        // +0.5 overdraw hides hairline seams between chunks at fractional zoom
        ctx.drawImage(this._chunk(cx, cy, ss), cx * CW, cy * CW, CW + 0.5, CW + 0.5);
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
    const tiles = this.map.tiles, a = this.assets;
    for (let ty = cy * CHUNK; ty < (cy + 1) * CHUNK; ty++)
      for (let tx = cx * CHUNK; tx < (cx + 1) * CHUNK; tx++) {
        const i = ty * MAP_TILES + tx;
        const img = tiles[i] === TERRAIN.DIRT ? a.dirt[this.dirtMask[i]] : a.grass[(tx * 7 + ty * 13) & 3];
        g.drawImage(img, (tx - cx * CHUNK) * TILE_SIZE, (ty - cy * CHUNK) * TILE_SIZE, TILE_SIZE, TILE_SIZE);
      }
    this.chunks.set(key, c);
    while (this.chunks.size > (this._maxChunks ?? MAX_CHUNKS)) this.chunks.delete(this.chunks.keys().next().value);
    return c;
  }

  _player(ctx, p, isLocal, time, scale) {
    const R = 12;
    if (p.state === 3) return; // eliminated: not in the world any more
    const downed = p.state === 1 || p.state === 2;
    if (p.state === 2) return; // dead (respawning)
    ctx.save();
    if (downed) ctx.globalAlpha = 0.75;
    ctx.translate(p.x, p.y);
    // ground shadow
    if (this.shadows) {
      ctx.fillStyle = 'rgba(0,0,0,0.25)';
      ctx.beginPath(); ctx.ellipse(0, 4, R * 1.05, R * 0.7, 0, 0, TAU); ctx.fill();
    }
    ctx.rotate(p.aim);
    const swing = p.moving ? Math.sin(p.phase) : 0;
    ctx.lineWidth = 2; ctx.strokeStyle = INK;
    // feet
    ctx.fillStyle = '#3b3f58';
    for (const side of [-1, 1]) {
      ctx.beginPath(); ctx.arc(-2 + swing * 6 * side, side * 6, 4, 0, TAU); ctx.fill(); ctx.stroke();
    }
    // body
    ctx.fillStyle = p.color;
    ctx.beginPath(); ctx.ellipse(0, 0, 9, R, 0, 0, TAU); ctx.fill(); ctx.stroke();
    // hands
    ctx.fillStyle = '#ffd7a8';
    for (const side of [-1, 1]) {
      ctx.beginPath(); ctx.arc(8 - swing * 3 * side, side * 10, 3.6, 0, TAU); ctx.fill(); ctx.stroke();
    }
    // weapon in hands
    if (!downed) this._weapon(ctx, p);
    // head + face
    ctx.fillStyle = '#ffd7a8';
    ctx.beginPath(); ctx.arc(1, 0, 8, 0, TAU); ctx.fill(); ctx.stroke();
    ctx.fillStyle = p.hair;
    ctx.beginPath(); ctx.arc(-1.5, 0, 6.6, Math.PI * 0.5, Math.PI * 1.5); ctx.fill();
    ctx.fillStyle = INK;
    ctx.beginPath(); ctx.arc(5.2, -3, 1.4, 0, TAU); ctx.arc(5.2, 3, 1.4, 0, TAU); ctx.fill();
    ctx.restore();

    if (isLocal) { // subtle ring so you can always find yourself
      ctx.strokeStyle = 'rgba(255,255,255,0.7)'; ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.arc(p.x, p.y, R + 5 + Math.sin(time * 4) * 0.8, 0, TAU); ctx.stroke();
    }
    if (this.showNames) {
      const fs = 13 / scale; // constant on-screen size regardless of zoom
      ctx.font = `800 ${fs}px "Trebuchet MS", system-ui, sans-serif`;
      ctx.textAlign = 'center';
      ctx.lineWidth = 3.5 / scale; ctx.strokeStyle = 'rgba(29,43,58,0.9)'; ctx.lineJoin = 'round';
      ctx.strokeText(p.name, p.x, p.y - 22 - 2 / scale);
      ctx.fillStyle = p.connected ? '#fff' : '#ff9a9a';
      ctx.fillText(p.connected ? p.name : `${p.name} (offline)`, p.x, p.y - 22 - 2 / scale);
    }
    if (downed) { // pulsing red ring + revive progress
      ctx.strokeStyle = `rgba(255,70,70,${0.6 + Math.sin(time * 6) * 0.3})`; ctx.lineWidth = 3 / scale;
      ctx.beginPath(); ctx.arc(p.x, p.y, R + 8, 0, TAU); ctx.stroke();
      if (p.revive > 0) { ctx.strokeStyle = '#7bd957'; ctx.lineWidth = 5 / scale; ctx.beginPath(); ctx.arc(p.x, p.y, R + 13, -Math.PI / 2, -Math.PI / 2 + TAU * p.revive); ctx.stroke(); }
    }
  }

  _weapon(ctx, p) {
    const id = WEAPON_ORDER[p.wi] ?? 'pistol';
    ctx.fillStyle = '#2b3340'; ctx.strokeStyle = INK; ctx.lineWidth = 1.5;
    if (id === 'axe' || id === 'pickaxe') {
      ctx.fillStyle = '#b07a3e'; // wooden handle
      ctx.beginPath(); ctx.roundRect(5, -1.8, 24, 3.6, 1.5); ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#c9d2dc';
      ctx.beginPath();
      if (id === 'axe') { ctx.moveTo(22, -2); ctx.quadraticCurveTo(31, -10, 34, -3); ctx.lineTo(34, 3); ctx.quadraticCurveTo(31, 10, 22, 2); }
      else { ctx.moveTo(26, -1); ctx.quadraticCurveTo(20, -12, 12, -13); ctx.quadraticCurveTo(24, -11, 30, 0); ctx.quadraticCurveTo(24, 11, 12, 13); ctx.quadraticCurveTo(20, 12, 26, 1); }
      ctx.closePath(); ctx.fill(); ctx.stroke();
    } else if (id === 'bat' || id === 'crowbar') {
      ctx.fillStyle = id === 'bat' ? '#c89a5a' : '#8a929c';
      ctx.beginPath(); ctx.roundRect(6, -2.2, id === 'bat' ? 26 : 22, 4.4, 2); ctx.fill(); ctx.stroke();
    } else {
      const len = { pistol: 12, shotgun: 22, assault_rifle: 24, sniper_rifle: 32 }[id] ?? 14;
      ctx.beginPath(); ctx.roundRect(8, -2.6, len, 5.2, 2); ctx.fill(); ctx.stroke();
    }
  }
}

function bySortY(a, b) { return a.sortY - b.sortY; }
function lighten(hex) {
  const n = parseInt(hex.slice(1), 16);
  const f = (v) => Math.min(255, v + 38);
  return `rgb(${f(n >> 16)},${f((n >> 8) & 255)},${f(n & 255)})`;
}

export { WORLD_SIZE };
