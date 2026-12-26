import { ByPlace, MAX_STARS, TILE_SIZE, ZOMBIES, ZOMBIE_BY_ID, BUILDINGS, DROPS, CLASSES, moveOf, pondAt, pondDepth, turretStats } from '@zd/shared';
import { Pen, dir8, row8, flip8, dir16, row16, flip16, dir32, row32, flip32, angle32 } from './art/sheets.js';
import { flatInk } from './art/dye.js';
import { Ghosts } from './art/ghosts.js';
import { BIG, INK, LIFT, LOOKS, NAME_FONT, SEEN_DEPTH, TURRET_PIVOT, bodyPoint, gooColor, tallness } from './art/looks.js';
import { drawMark, drawSight, drawThrow } from './art/aim.js';
import { drawBuild } from './art/build.js';
import { drawGas, drawHeli, drawPad, drawWay, shadeHeli } from './art/heli.js';
import { drawPerson, drawVehicle, headTop, seatOf } from './art/people.js';
import { HOVER, drawPet } from './art/pets.js';
import { writeName } from './art/names.js';
import { Ground } from './art/terrain.js';
import { worldOf, treeLook } from './art/worlds.js';
import { BOSS } from './fx/bosses.js';

const TAU = Math.PI * 2;
const T = TILE_SIZE;
const DECAL_LIFE = 24; // seconds a goo splat or scorch mark stays on the ground (it fades out over the last 6)
const SPLAT_LIFE = 7; // small splashes from hits
const SHADE = 0.42; // darkness of shadows
const COVER = moveOf('tank', { cover: 1 }).cover.radius; // friends this close are safe behind a Tank who has learned that
const CAPS = { // how much may lie around, by graphics quality
  low: { decals: 10, splats: 0, corpses: 8 }, medium: { decals: 28, splats: 20, corpses: 20 }, high: { decals: 54, splats: 40, corpses: 40 },
};
const BULLET = { // tracer look per gun: streak length, thickness and glow colour
  def: { len: 26, w: 5, glow: '#ff9c3a' },
  pistol: { len: 26, w: 5, glow: '#ffae45' },
  smg: { len: 22, w: 4.2, glow: '#ffbe5a' },
  assault_rifle: { len: 34, w: 5, glow: '#ff9c3a' },
  shotgun: { len: 16, w: 6, glow: '#ff7f32' },
  sniper_rifle: { len: 120, w: 7, glow: '#ffe9ae' },
};
/** With all its stars it shoots longer, golden ones. */
const STAR_BULLET = Object.fromEntries(Object.entries(BULLET).map(([id, b]) => [id, { len: b.len * 1.35, w: b.w * 1.25, glow: '#ffd21f' }]));
const SWAY = { cactus: 0.2, pole: 0, dead: 0.5, bare: 0.5, palm: 1.5, willow: 1.5, gnarl: 0.4, shroom: 0.6, char: 0.3, thorn: 0.2 }; // how much a tree moves in the wind (1: like any other)
const MOST_EXT = 190; // so far the biggest things of the map reach (`ext` of a lamp)
const RISE = ZOMBIES.drowned.rise.wait; // so long a Drowned lies in the mud

/** Which sprite resolution suits the world at `dpr` pixels per point of the screen and `scale` points per unit. Sticks to `now`, the one in use, for a bit. */
export function tierFor(quality, dpr, scale, now = '') {
  const px = Math.min(dpr, quality === 'medium' ? 1.5 : 2) * scale; // (a sharper screen is for the people: the world stays as light as it was)
  return quality === 'low' || px < (now === 'h' ? 1.4 : now === 'l' ? 1.7 : 1.5) ? 'l' : 'h';
}
/** The same for people: they are what you look at, and small on a phone. */
export function peopleTier(quality, dpr, scale, now = '') {
  return quality === 'low' || dpr * scale * BIG < (now === 'h' ? 1.1 : now === 'l' ? 1.35 : 1.2) ? 'l' : 'h';
}

/** Has someone built where this tree or rock stood? Then its stump or rubble is gone. */
const builtOn = (world, x, y) => {
  for (let i = 0; i < 4; i++) if (world.occ.has(Math.floor((y + (i & 2 ? 9 : -9)) / T) * world.n + Math.floor((x + (i & 1 ? 13 : -13)) / T))) return true;
  return false;
};

/** Something of the map that never moves: a sprite, where it stands and where it sorts. */
class Prop {
  constructor(o, sheet, frame, { x = o.x, y = o.y, sortY = y, ext = 60, kind = 0, open = null } = {}) {
    this.o = o; this.sheet = sheet; this.frame = frame; this.open = open;
    this.x = x; this.y = y; this.sortY = sortY; this.ext = ext; this._k = kind;
    this.sh = null; this.i = -1; this.si = -1; this.oi = -1; this.osi = -1; // sprite, shadow; the same after it was searched
    this.fade = 1;
    this.left = null; // what stays when it is chopped down or mined: a frame of w_left
    this.li = -1;
  }

  /** Its sheet, or null while that is loading. */
  art(assets) {
    if (this.sh === null || this.sh.img === null) { this.sh = assets.sheet(this.sheet, 1); if (this.sh.img === null) return null; }
    this.sh.used = assets.bank.now;
    if (this.i < 0) {
      this.i = this.sh.id(this.frame); this.si = this.sh.id(`${this.frame}#s`);
      if (this.open) { this.oi = this.sh.id(this.open); this.osi = this.sh.id(`${this.open}#s`); }
    }
    return this.sh;
  }
}

/**
 * Canvas 2D renderer. The world is seen from an angle: things stand on the ground at their map position and are
 * sorted by it, their sprites (see art/) reach up from there. Everything is camera-culled.
 * Order: ground, marks on the ground, all shadows at once, bodies, everything that stands (back to front),
 * shots, light and weather, build preview, effects.
 * Per-frame allocations are avoided (reused draw list, no closures in hot loops).
 */
export class Renderer {
  constructor(canvas, assets, map) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d', { alpha: false });
    this.assets = assets;
    this.map = map;
    this.style = worldOf(map.theme); // how this world looks
    this.pen = new Pen();
    this.ghosts = new Ghosts();
    this.ground = new Ground(map, assets);
    this.dpr = 1;
    this.drawList = [];
    this.showNames = true;
    this.quality = 'high'; // 'low' | 'medium' | 'high' — cosmetic only, never affects gameplay
    this.shadows = true; // ground shadows under characters (Settings → Graphics)
    this.maxDpr = 2;
    this.autoTier = true; // pick the sprite resolution from the zoom (the menu leaves that to the match)
    this.lights = []; // light pools for the night, gathered while drawing
    this.flashes = []; // short-lived lights (explosions)
    this._lightN = 0;
    this.decals = []; // goo splats and scorch marks on the ground
    this.splats = []; // small, short-lived splashes where hits landed
    this.corpses = []; // zombies falling over and lying there
    this.dying = []; // bosses in their last seconds (see fx/bosses.js)
    this.now = 0;
    this._night = 0;
    this._shade = document.createElement('canvas'); // all shadows of a frame, at half resolution
    this._shadeG = this._shade.getContext('2d');
    this._shadePen = new Pen();
    this.houses = new ByPlace(); // (their floors)
    this.props = new ByPlace(); // everything of the map that stands...
    this._near = []; // ...and what of it is close to the view
    this.gone = []; // trees and rocks in view that are down at the moment
    this.byId = new Map(); // trees and rocks by the id of their map object
    for (const o of map.objects) this._prop(o);
  }

  /** Static draw items, built once. */
  _prop(o) {
    const add = (sheet, frame, at) => { const p = new Prop(o, sheet, frame, at); this.props.add(p); return p; };
    const v = (o.variant ?? 0) % 3, lying = o.w > o.h, s = this.style.suffix, nature = `w_nature${s}`, big = `w_big${s}`;
    switch (o.kind) {
      case 'hwall': break; // the walls are part of the house art
      case 'tree': { // trunk + canopy
        const look = treeLook(this.style, o), p = add(nature, look.canopy, { ext: 80, kind: 4 });
        p.tree = look.kind; p.trunk = look.trunk; p.left = look.stump;
        p.bend = SWAY[look.kind] ?? 1;
        this.byId.set(o.id, p);
        break;
      }
      case 'crate': add(nature, `crate/${v}`, { ext: 40, open: `crate/${v}o` }); break;
      case 'lamp': add(nature, `lamp/${v % 2}`, { ext: 190 }).lamp = this.style.lamps?.[v % 2] ?? null; break;
      case 'wreck': add(big, `wreck/${v}${lying ? 'h' : 'v'}`, { ext: 80, open: `wreck/${v}${lying ? 'h' : 'v'}o` }); break;
      case 'ruin': add(big, `ruin/${v}${lying ? 'h' : 'v'}`, { ext: 110 }); break;
      case 'nest': add(big, 'nest', { ext: 100 }); break;
      case 'sign': case 'drum': add('w_gas', `${o.kind}/${v % 2}`, { ext: 60 }); break; // around the helicopter's landing place
      case 'fence': { // concrete barriers: one module per tile, so people can stand between them
        const L = lying ? o.w : o.h, n = Math.max(1, Math.round(L / T)), step = L / n;
        for (let i = 0; i < n; i++) {
          const d = -L / 2 + (i + 0.5) * step;
          add('w_fence', lying ? 'h' : 'v', { x: lying ? o.x + d : o.x, y: lying ? o.y : o.y + d, ext: 50 });
        }
        for (const e of [-1, 1]) add('w_fence', 'post', { x: lying ? o.x + (e * L) / 2 - e * 4 : o.x, y: lying ? o.y + 0.4 : o.y + (e * L) / 2 - e * 4, ext: 40 });
        break;
      }
      case 'house': { // floor and back wall; side and front walls around the doors; the roof on top of it all
        const S = `w_house${v}${s}`, W = o.tw * T, H = o.th * T, top = o.y - H / 2, size = `${o.tw}x${o.th}`, ext = 170;
        const base = new Prop(o, S, `base/${size}`, { ext });
        this.houses.add(base);
        add(S, `base/${size}`, { sortY: top + 16, ext, kind: 5 }); // its back wall again, for whoever stands behind it
        for (const side of [-1, 1]) {
          const x = o.x + side * (W / 2 - 16), door = o.doors?.includes(side < 0 ? 'w' : 'e');
          const wall = (row, n) => { if (n > 0) add(S, `side/${n}`, { x, y: top + (row + n / 2) * T, sortY: top + row * T, ext }); };
          if (!door) wall(1, o.th - 2);
          else { const gap = 1 + Math.floor((o.th - 4) / 2); wall(1, gap - 1); wall(gap + 2, o.th - 1 - gap - 2); }
        }
        const left = Math.floor((o.tw - 2) / 2), right = o.tw - left - 2, y = o.y + H / 2 - 16;
        add(S, `front/${left}l`, { x: o.x - W / 2 + left * 16, y, sortY: y - 15, ext });
        add(S, `front/${right}r`, { x: o.x + W / 2 - right * 16, y, sortY: y - 15, ext });
        base.roof = add(S, `roof/${size}`, { sortY: o.y + H / 2, ext, kind: 6 });
        break;
      }
      default: { // rock, iron, gold, bush
        const p = add(nature, `${o.kind}/${v}`, { ext: 50 });
        if (o.kind !== 'bush') p.left = `${o.kind}/${o.kind === 'rock' ? o.id % 2 : 0}`;
        this.byId.set(o.id, p);
      }
    }
  }

  /** The tree, rock or bush with this id. */
  propOf(id) { return this.byId.get(id) ?? null; }

  resize(cssW, cssH) {
    this.dpr = Math.min(this.maxDpr, window.devicePixelRatio || 1);
    this.canvas.width = Math.round(cssW * this.dpr);
    this.canvas.height = Math.round(cssH * this.dpr);
  }

  /** Is everything the camera sees painted and loaded? (For the loading screen.) */
  settled(camera) { return this.ground.settled(camera); }

  /** Sprite resolution: phones get by with the small sheets; zooming in far fetches the big ones. */
  _tier(camera, dt) {
    const bank = this.assets.bank, want = tierFor(this.quality, this.dpr, camera.scale, bank.tier), people = peopleTier(this.quality, this.dpr, camera.scale, bank.people);
    if (want === bank.tier && people === bank.people) { this._tierT = 0; return; }
    this._tierT = (this._tierT ?? 9) + dt;
    if (this._tierT > 1.2) { bank.setTier(want, people); this._tierT = 0; }
  }

  /**
   * @param camera Camera
   * @param scene {world, players, zombies, projectiles, effects, preview, selected, localId, time, showGrid, look (see MatchFx),
   *   aim (Throwing.view), sight, mark (see art/aim.js); preview: BuildMode.view (see art/build.js)}
   */
  render(camera, scene) {
    const ctx = this.ctx, pen = this.pen, art = this.assets, s = camera.scale;
    const { world, players, zombies, projectiles, effects, preview, selected, localId, time } = scene;
    const dt = Math.max(0, Math.min(0.1, time - this.now));
    this._world = world;
    this.now = time;
    this._night = scene.night ?? 0;
    art.bank.now = performance.now() / 1000;
    if (this.autoTier) this._tier(camera, dt);
    this._lightN = 0;
    this.ghosts.begin();
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    if (!this.ground.covers(camera)) { ctx.fillStyle = this.style.beyond; ctx.fillRect(0, 0, this.canvas.width, this.canvas.height); }
    // world -> device pixels, on whole pixels so that nothing shimmers while the camera moves
    pen.view(this.dpr * s, Math.round(this.dpr * (camera.viewW / 2 - camera.x * s)), Math.round(this.dpr * (camera.viewH / 2 - camera.y * s)));

    const low = this.quality === 'low';
    this.ground.draw(ctx, pen, camera, art.bank.tier === 'l' ? 1.25 : 2, !low, low ? 3 : 5);
    if (this.map.ponds?.length) this._ponds(ctx, camera, time, low); // (the Bomb arena has none)
    for (const h of this._close(this.houses, camera)) if (camera.sees(h.x, h.y, h.ext)) { const sh = h.art(art); if (sh) pen.put(ctx, sh, h.i, h.x, h.y); }
    if (this.decals.length) this._decals(ctx, camera);
    if (this.splats.length) this._splats(ctx, camera);

    // --- what is in view, back to front -------------------------------------
    const list = this.drawList;
    let me = null;
    for (const p of players) if (p.id === localId) me = p;
    this._me = me; this._nameHalf = 0; this._foe = scene.foe; this._teams = !!scene.teams;
    const land = scene.heli?.place, heli = this._heli = scene.heli?.seen(camera) ?? null;
    this._gather(list, camera, scene, dt);
    this._shadeAll(ctx, camera, list);
    if (this.gone.length) this._leftovers(ctx);
    pen.world(ctx);
    if (scene.showGrid) this._grid(ctx, camera);
    if (this.map.sites?.length) this._sites(ctx, camera, scene.mode, time);
    if (scene.stays) for (const q of scene.stays.list.values()) if (q.k === 'heal' && camera.sees(q.x, q.y, q.r)) this._circle(ctx, q, time);
    if (land && camera.sees(land.x, land.y, 140)) drawPad(ctx, this, land, time, scene.heli.at > 0 && !scene.heli.here);
    effects.ground?.(ctx, pen, art, camera);
    if (this.corpses.length) this._corpses(ctx, camera);
    for (let i = 0; i < list.length; i++) {
      const it = list[i];
      switch (it._k) {
        case 0: this._thing(ctx, it, time, world); break;
        case 1: this._building(ctx, it, selected === it, zombies, time, s, dt); break;
        case 2: this._zombie(ctx, it, time, s); break;
        case 3: this._player(ctx, it, localId === it.id, time, s); break;
        case 4: this._tree(ctx, it, me, time, world, dt); break;
        case 7: this._pet(ctx, it); break;
        case 8: this._loot(ctx, it, time); break;
        case 9: this._mini(ctx, it, time); break;
        case 10: drawHeli(ctx, this, it, time); break;
        case 5: { const sh = it.art(art); if (sh) pen.upper(ctx, sh, it.i, it.x, it.y, false, 34 - it.o.h / 2); break; } // the back wall
        default: this._roof(ctx, it, dt);
      }
    }

    for (const pr of projectiles.values()) {
      if (pr.row[5] === 1 && pr.row[1] !== 4 && pr.row[1] !== 5) continue; // our own shots: we draw our own copies (tracers)
      this._projectile(ctx, pr, time);
    }
    if (scene.tracers) for (const t of scene.tracers) if (camera.sees(t.x, t.y, 130)) this._projectile(ctx, t, time);
    if (land) drawGas(ctx, this, camera, land, time);
    for (let i = 0; i < list.length; i++) if (list[i]._k === 3) this._overhead(ctx, list[i], time, s); // names stay readable in a crowd
    if (heli && heli.h > 0) drawHeli(ctx, this, heli, time); // in the air: above everything
    if (me && scene.heli?.way.k > 0) drawWay(ctx, this, scene.heli.way, me.x, me.y, s, this._nameHalf);
    pen.world(ctx);
    this._sky(ctx, camera, scene, me); // clouds, night and lights: under the numbers and the build preview
    if (scene.mark) drawMark(ctx, scene.mark.x, scene.mark.y, scene.mark.r, time);
    if (scene.sight) drawSight(ctx, scene.sight);
    if (scene.aim) drawThrow(ctx, scene.aim, time);
    ctx.globalAlpha = 1;
    if (preview) drawBuild(ctx, this, preview, world, time);
    effects.draw(ctx, pen, art, camera);
    this._screen(ctx, scene);
  }

  /** What stands in the view or close to it. */
  _close(what, cam) {
    const hw = cam.worldViewW / 2 + MOST_EXT, hh = cam.worldViewH / 2 + MOST_EXT;
    this._near.length = 0;
    return what.within(cam.x - hw, cam.y - hh, cam.x + hw, cam.y + hh, this._near);
  }

  /** Everything visible that stands on the ground, sorted by where it stands. Animation frames are picked here. */
  _gather(list, camera, scene, dt) {
    const { world, players, zombies, humans, localId, time } = scene;
    list.length = 0;
    this.gone.length = 0;
    for (const it of this._close(this.props, camera)) if (camera.sees(it.x, it.y, it.ext)) { if (!world.isDead(it.o.id)) list.push(it); else if (it.left && !builtOn(world, it.x, it.y)) this.gone.push(it); }
    if (humans) for (const h of humans) { if (!camera.sees(h.x, h.y, 70)) continue; h._k = 3; h.sortY = h.y; this._poseHuman(h, false, time); list.push(h); }
    for (const b of world.buildings.values()) {
      if (!camera.sees(b.x, b.y, 90)) continue;
      b._k = 1; b.sortY = BUILDINGS[b.type].blocks ? b.y : b.y - 40; // traps lie flat: always under your feet
      const sh = this._buildingArt(b, world);
      if (b.born === -1) b.born = time; // pops in when it first shows up
      b._fl = b.hit > 0 && sh ? this.ghosts.frame(sh, b._i, '#ffffff') : null;
      list.push(b);
    }
    for (const z of zombies.values()) {
      if (z.dead || !camera.sees(z.x, z.y, 90)) continue;
      z._k = 2; z.sortY = z.y;
      this._poseZombie(z, time, dt);
      list.push(z);
    }
    for (const z of this.dying) if (camera.sees(z.x, z.y, 90)) { z._k = 2; z.sortY = z.y; this._poseZombie(z, time, dt); list.push(z); }
    scene.mates?.gather(list, camera);
    scene.stays?.gather(list, camera);
    if (this._heli && this._heli.h <= 0) list.push(this._heli); // on its pad
    for (const p of players) if (p.vehicle && !p.seated) { p._crew ??= [null, null, null, null]; p._crew[0] = p; p._crew[1] = p._crew[2] = p._crew[3] = null; }
    for (const p of players) {
      p._driver = null;
      if (p.seated) { // find the vehicle we sit in: its driver is right next to us
        let bd = 34 * 34;
        for (const q of players) if (q._crew && q.vehicle && !q.seated) { const d = (q.x - p.x) ** 2 + (q.y - p.y) ** 2; if (d < bd) { bd = d; p._driver = q; } }
        if (p._driver) p._driver._crew[seatOf(p._driver, p)] = p;
      }
    }
    for (const p of players) {
      p._k = 3; p.sortY = p.y + (p.seated ? 0.1 : 0);
      if (p.state !== 2 && p.state !== 3) this._poseHuman(p, p.id === localId, time);
      list.push(p);
    }
    list.sort(bySortY);
  }

  // ---- shadows -----------------------------------------------------------------------------------------
  /**
   * All shadows go onto one half-size canvas at full strength and that is laid over the ground once, so two
   * shadows on top of each other are no darker than one. Low graphics draws them straight onto the ground.
   */
  _shadeAll(ctx, camera, list) {
    const layer = this.quality !== 'low', W = this.canvas.width, H = this.canvas.height;
    let g = ctx, pen = this.pen;
    if (layer) {
      const w = Math.ceil(W / 2), h = Math.ceil(H / 2), c = this._shade;
      g = this._shadeG; pen = this._shadePen;
      if (c.width !== w || c.height !== h) { c.width = w; c.height = h; } else { g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, w, h); }
      pen.view(this.pen.k / 2, this.pen.ox / 2, this.pen.oy / 2);
    } else ctx.globalAlpha = SHADE * 0.85;
    const art = this.assets, soft = this.shadows;
    for (const c of this.corpses) if (camera.sees(c.x, c.y, 60)) { if (layer) g.globalAlpha = c.a ?? 1; this._blob(g, pen, c.x + (c.dx ?? 0), c.y + (c.dy ?? 0), c.r * 1.7, c.r * 1.5, 0); }
    if (layer) g.globalAlpha = 1;
    for (let i = 0; i < list.length; i++) {
      const it = list[i];
      switch (it._k) {
        case 0: case 4: { const sh = it.art(art); if (sh) pen.put(g, sh, it.oi >= 0 && this._world.isSearched(it.o.id) ? it.osi : it.si, it.x, it.y, false, 2); break; }
        case 6: { const sh = it.art(art); if (sh && layer) { g.globalAlpha = it.fade; pen.put(g, sh, it.si, it.x, it.y, false, 2); g.globalAlpha = 1; } break; }
        case 1: { const sh = it._sh; if (sh?.img && it._si >= 0 && time0(it, this.now) > 0.1) pen.put(g, sh, it._si, it.x, it.y, false, 2); break; }
        case 2: if (soft && !it._under) { const r = it._r; this._blob(g, pen, it.x + r * 0.12, it.y + r * 0.12, r * 1.3, r * 1.2, 0); } break;
        case 3:
          if (!soft || it.state === 2 || it.state === 3 || it._driver) break;
          if (it.vehicle && it.state === 0) this._blob(g, pen, it.x, it.y, it.vehicle === 2 ? 52 : 38, it.vehicle === 2 ? 28 : 15, it.aim);
          else this._blob(g, pen, it.x + 2, it.y + 2, 18.5, 17, 0);
          break;
        case 7: if (soft) this._blob(g, pen, it.x, it.y + 1, it.dog ? 11 : 9, it.dog ? 9 : 7, 0); break;
        case 8: if (soft) this._blob(g, pen, it.x, it.y + 1, 9, 7, 0); break;
        case 9: if (soft) this._blob(g, pen, it.x + 1.5, it.y + 3, 18, 17, 0); break;
        default:
      }
    }
    if (this._heli) shadeHeli(g, pen, this, this._heli);
    if (layer) {
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.globalAlpha = SHADE * (1 - this._night * 0.3);
      ctx.drawImage(this._shade, 0, 0, this._shade.width * 2, this._shade.height * 2);
    }
    ctx.globalAlpha = 1;
  }

  /** A soft round shadow on the ground: `rx` along the angle `a`, `ry` across. */
  _blob(g, pen, x, y, rx, ry, a) {
    const k = pen.k / 32; // the gradient is 64 px wide
    if (a) { const c = Math.cos(a), n = Math.sin(a); g.setTransform(k * rx * c, k * rx * n, -k * ry * n * SEEN_DEPTH, k * ry * c * SEEN_DEPTH, pen.ox + pen.k * x, pen.oy + pen.k * y); } else g.setTransform(k * rx, 0, 0, k * ry * SEEN_DEPTH, pen.ox + pen.k * x, pen.oy + pen.k * y);
    g.drawImage(this.assets.soft.shadow, -32, -32);
  }

  // ---- light -------------------------------------------------------------------------------------------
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

  /** A soft additive glow. */
  _glow(ctx, x, y, r, color, a) {
    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = a;
    ctx.drawImage(this.assets.tint('glow', color), x - r, y - r, r * 2, r * 2);
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
  }

  /** A cone of light on the ground, from (x, y) in the direction `a`. */
  _cone(ctx, x, y, a, len, wide, color, alpha) {
    const pen = this.pen, c = Math.cos(a), s = Math.sin(a), l = (pen.k * len) / 128, w = (pen.k * wide) / 96;
    ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = alpha;
    ctx.setTransform(c * l, s * l, -s * w, c * w, pen.ox + pen.k * x, pen.oy + pen.k * y);
    ctx.drawImage(this.assets.tint('cone', color), 0, -48);
    ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = 1;
    pen.world(ctx);
  }

  /**
   * Mood on top of the world: cloud shadows drifting by, and night falling while a wave attacks,
   * with light pools around players, the core, lamps, fire and explosions. Rain and mist come on top.
   */
  _sky(ctx, cam, scene, me) {
    const time = scene.time, night = this._night, weather = scene.look?.weather;
    if (this.quality === 'high') { // cloud shadows: they drift across the world
      const cl = this.assets.soft.cloud, span = 1800;
      ctx.globalAlpha = 0.3 * (1 - night * 0.8);
      for (let i = 0; i < 3; i++) {
        const wx = cam.x + wrap(i * 977 + time * 9 - cam.x, span) - span / 2, wy = cam.y + wrap(i * 613 + time * 4 - cam.y, span) - span / 2;
        if (cam.sees(wx, wy, 270)) ctx.drawImage(cl, wx - 250, wy - 160, 500, 320);
      }
      ctx.globalAlpha = 1;
    }
    this._vgDone = false;
    if (night > 0.01) {
      if (me && me.state !== 3) this._light(me.x, me.y - 6, 190, '#ffe9bd', 0.8);
      for (let i = this.flashes.length - 1; i >= 0; i--) {
        const f = this.flashes[i], k = 1 - (time - f.t0) / f.ttl;
        if (k <= 0) { this.flashes.splice(i, 1); continue; }
        this._light(f.x, f.y, f.r, f.color, k);
      }
      this._nightPass(ctx, cam, night * (1 - 0.72 * (weather?.glow ?? 0))); // lightning lights up everything
      this.pen.world(ctx);
      if (this.quality === 'high') { // a touch of colour around the lights, and fireflies
        ctx.globalCompositeOperation = 'lighter';
        for (let i = 0; i < this._lightN; i++) {
          const L = this.lights[i], r = L.r * 0.62, a = L.a * night * 0.16;
          if (a < 0.04 || !cam.sees(L.x, L.y, r)) continue; // (too faint to see)
          ctx.globalAlpha = a;
          ctx.drawImage(this.assets.tint('glow', L.color), L.x - r, L.y - r, r * 2, r * 2);
        }
        for (let i = weather?.rain > 0.2 || !this.style.fireflies ? 14 : 0; i < 14; i++) { // (not in the rain, and only in the woods)
          const fx = cam.x + wrap(i * 431 + Math.sin(time * 0.4 + i) * 60 - cam.x, cam.worldViewW + 80) - cam.worldViewW / 2 - 40;
          const fy = cam.y + wrap(i * 289 + Math.cos(time * 0.3 + i * 1.7) * 50 - cam.y, cam.worldViewH + 80) - cam.worldViewH / 2 - 40;
          const a = night * (0.5 + 0.5 * Math.sin(time * 3 + i * 2.1));
          ctx.globalAlpha = a;
          ctx.drawImage(this.assets.tint('glow', '#c8ff6a'), fx - 7, fy - 7, 14, 14);
          ctx.fillStyle = '#f4ffd0'; ctx.fillRect(fx - 0.8, fy - 0.8, 1.6, 1.6);
        }
        ctx.globalAlpha = 1;
        ctx.globalCompositeOperation = 'source-over';
      }
    } else if (this.flashes.length) this.flashes.length = 0;
    weather?.draw(ctx, cam, this.quality === 'high' ? 1 : this.quality === 'medium' ? 0.6 : 0, this.assets, night);
  }

  /** Banks of mist drifting by, pale in the moonlight. They are part of the tiny light map `g`, so they cost next to nothing. */
  _mist(g, cam, night, k, ox, oy) {
    const im = this.assets.tint('fog', this.style.mist), w = cam.worldViewW + 800, h = cam.worldViewH + 340, time = this.now;
    for (let i = 0; i < 5; i++) {
      const x = cam.x + wrap(i * 761 + time * (7 + i * 2) - cam.x, w) - w / 2, y = cam.y + wrap(i * 433 + Math.sin(time * 0.1 + i) * 30 - cam.y, h) - h / 2;
      g.globalAlpha = (0.34 + 0.08 * Math.sin(time * 0.3 + i * 2)) * night;
      g.drawImage(im, (x - 380) * k + ox, (y - 150) * k + oy, 760 * k, 300 * k);
    }
  }

  /**
   * Night: a tiny light map (one pixel per 4×4 screen pixels) starts as moonlight, every light adds its colour
   * to it, and the scene is multiplied by it in one stretched draw. Light is soft, so the low resolution
   * does not show. Low graphics uses plain darkness with holes in it instead, which costs less.
   */
  _nightPass(ctx, cam, night) {
    const Q = 4, lw = Math.ceil(cam.viewW / Q) + 1, lh = Math.ceil(cam.viewH / Q) + 1, low = this.quality === 'low';
    let lm = this._lm;
    if (!lm) { lm = this._lm = document.createElement('canvas'); this._lmg = lm.getContext('2d'); }
    if (lm.width !== lw || lm.height !== lh) { lm.width = lw; lm.height = lh; }
    const g = this._lmg, sc = cam.scale, ox = cam.viewW / 2 - cam.x * sc, oy = cam.viewH / 2 - cam.y * sc;
    g.globalCompositeOperation = 'source-over';
    g.globalAlpha = 1;
    if (low) { g.clearRect(0, 0, lw, lh); g.fillStyle = `rgba(10,16,52,${(0.55 * night).toFixed(3)})`; g.fillRect(0, 0, lw, lh); } else {
      const m = (c) => Math.round(255 + (c - 255) * night), moon = this.style.moon;
      g.fillStyle = `rgb(${m(moon[0])},${m(moon[1])},${m(moon[2])})`; // moonlight
      g.fillRect(0, 0, lw, lh);
      g.globalAlpha = 0.25 + night * 0.45;
      g.drawImage(this.assets.soft.vignette, 0, 0, lw, lh);
      this._vgDone = true;
    }
    g.globalCompositeOperation = low ? 'destination-out' : 'lighter';
    if (!low) this._mist(g, cam, night, sc / Q, ox / Q, oy / Q);
    for (let i = 0; i < this._lightN; i++) {
      const L = this.lights[i];
      if (!cam.sees(L.x, L.y, L.r)) continue;
      const r = (L.r * sc) / Q, x = (L.x * sc + ox) / Q, y = (L.y * sc + oy) / Q;
      g.globalAlpha = Math.min(1, L.a * (low ? 1.7 : 1.25)) * (low ? 1 : night);
      g.drawImage(low ? this.assets.soft.glow : this.assets.tint('glow', L.color), x - r, y - r, r * 2, r * 2);
    }
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    if (!low) ctx.globalCompositeOperation = 'multiply';
    ctx.drawImage(lm, 0, 0, lw * Q * this.dpr, lh * Q * this.dpr);
    ctx.globalCompositeOperation = 'source-over';
  }

  /** Screen-space finish: a soft vignette (unless the night pass drew it), red edges when you are hurt, a coloured rim for big moments, flashes. */
  _screen(ctx, scene) {
    const W = this.canvas.width, H = this.canvas.height, time = scene.time, vg = this.assets.soft.vignette, L = scene.look;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    if (this.quality === 'high' && !this._vgDone) { ctx.globalAlpha = 0.5; ctx.drawImage(vg, 0, 0, W, H); } // by day, High only: a full-screen blend
    if (scene.lowHp) { ctx.globalAlpha = 0.42 + 0.24 * Math.sin(time * 5); ctx.drawImage(this.assets.tint('vignette', '#ff2a3a'), 0, 0, W, H); }
    if (L?.hurt > 0.03) { // stronger on the side the blow came from
      const im = this.assets.tint('vignette', '#ff2a3a');
      ctx.globalAlpha = Math.min(1, L.hurt * 1.2);
      if (L.hurtA === undefined) ctx.drawImage(im, 0, 0, W, H);
      else ctx.drawImage(im, W * (-0.2 - 0.2 * Math.cos(L.hurtA)), H * (-0.2 - 0.2 * Math.sin(L.hurtA)), W * 1.4, H * 1.4);
    }
    if (L?.cold > 0.03) { ctx.globalAlpha = L.cold * 0.75; ctx.drawImage(this.assets.tint('vignette', '#bfe9ff'), 0, 0, W, H); } // cold legs: ice at the edges
    if (L?.heat > 0.03) { ctx.globalAlpha = L.heat * (0.62 + 0.14 * Math.sin(time * 9)); ctx.drawImage(this.assets.tint('vignette', '#ff6a1a'), 0, 0, W, H); } // you are on fire
    if (L?.gas > 0.03) { ctx.globalAlpha = L.gas * (0.8 + 0.12 * Math.sin(time * 6)); ctx.drawImage(this.assets.tint('vignette', '#a8d028'), 0, 0, W, H); } // you breathe the gas
    if (L?.rim > 0.03) { ctx.globalAlpha = L.rim; ctx.drawImage(this.assets.tint('vignette', L.rimColor), 0, 0, W, H); }
    if (L?.flash > 0.02) { ctx.globalAlpha = L.flash; ctx.fillStyle = L.flashColor; ctx.fillRect(0, 0, W, H); }
    ctx.globalAlpha = 1;
    this.pen.world(ctx);
  }

  // ---- marks on the ground -------------------------------------------------------------------------------
  /** A dark scorch mark where something exploded or burned down (`crack`: broken ground, from a slam). */
  addScorch(x, y, r, crack = false) {
    this._decal({ x, y, sheet: 'fx_ground', anim: crack ? 'crack' : 'scorch', row: (Math.random() * (crack ? 2 : 3)) | 0, scale: crack ? (r * 2.6) / 104 : (r * 2.2) / 64, color: null, flip: Math.random() < 0.5, a: crack ? 0.9 : 0.85, t0: this.now });
  }

  _decal(d) {
    if (this.decals.length >= CAPS[this.quality].decals) this.decals.shift();
    this.decals.push(d);
  }

  /** What is left of a destroyed building. */
  addRubble(x, y, big, material) {
    this._decal({ x, y, sheet: 'fx_rubble', anim: material, row: big ? 1 : 0, scale: 1, color: null, flip: Math.random() < 0.5, a: 1, t0: this.now - DECAL_LIFE * 0.35 });
  }

  /** A zombie died: it is thrown back, falls over and lies there in its goo. `z` is its last drawn state, if we had one. */
  addRemains(x, y, typeIdx, z, fling = null) {
    const type = ZOMBIE_BY_ID[typeIdx] ?? 'walker', look = z ? this._look(type, z.row) : 0, color = gooColor(type, look), r = ZOMBIES[type].radius;
    const heavy = type === 'boss' || type === 'brute';
    if (z) {
      // thrown along the killing blow (or falling backwards); big ones barely move
      const fa = fling ? fling.a : z.aim + Math.PI, fd = fling ? (heavy ? 8 : fling.d ?? 22) : r * 0.4;
      if (type !== 'exploder') { // those burst
        while (this.corpses.length >= CAPS[this.quality].corpses) this.corpses.shift();
        const d = dir8(fa + Math.PI);
        this.corpses.push({ x: z.x, y: z.y, fa, fd, type, look, row: row8(d), flip: flip8(d), r, t0: this.now, life: type === 'boss' ? 9 : 5, a: 1, dx: 0, dy: 0 });
      }
      x = z.x + Math.cos(fa) * fd * 0.8; y = z.y + Math.sin(fa) * fd * 0.8;
    }
    const big = type === 'boss' ? 2.6 : type === 'brute' ? 1.5 : type === 'crawler' ? 0.8 : 1;
    this._decal({ x, y: y + 2, sheet: 'fx_goo', anim: 'splat', row: (Math.random() * 8) | 0, scale: big * (0.9 + Math.random() * 0.25), color, flip: Math.random() < 0.5, a: 0.92, t0: this.now + 0.12 });
  }

  /** A small splash on the ground where a hit landed, thrown the way the shot went. */
  addSplat(x, y, color, size, a) {
    const cap = CAPS[this.quality].splats;
    if (!cap) return;
    if (this.splats.length >= cap) this.splats.shift();
    this.splats.push({ x: x + Math.cos(a) * size * 0.7, y: y + Math.sin(a) * size * 0.7 * SEEN_DEPTH, row: (Math.random() * 8) | 0, scale: size / 40, color, flip: Math.random() < 0.5, t0: this.now });
  }

  _decals(ctx, cam) {
    const d = this.decals, now = this.now, art = this.assets, pen = this.pen;
    while (d.length && now - d[0].t0 > DECAL_LIFE) d.shift();
    for (let i = 0; i < d.length; i++) {
      const e = d[i], age = now - e.t0;
      if (age < 0 || !cam.sees(e.x, e.y, 60 * e.scale)) continue;
      const sh = art.sheet(e.sheet), f = sh.at(e.anim, e.row, 0), grow = (age < 0.18 ? 0.35 + 0.65 * Math.sqrt(age / 0.18) : 1) * e.scale;
      ctx.globalAlpha = Math.max(0, Math.min(1, (DECAL_LIFE - age) / 6)) * e.a;
      if (e.color) pen.cell(ctx, art.dye.cell(sh, f, flatInk(e.color)), e.x, e.y, e.flip, 0, 0, 0, grow);
      else pen.put(ctx, sh, f, e.x, e.y, e.flip, grow);
    }
    ctx.globalAlpha = 1;
  }

  _splats(ctx, cam) {
    const d = this.splats, now = this.now, art = this.assets, sh = art.sheet('fx_goo');
    while (d.length && now - d[0].t0 > SPLAT_LIFE) d.shift();
    for (let i = 0; i < d.length; i++) {
      const e = d[i], age = now - e.t0;
      if (!cam.sees(e.x, e.y, 40)) continue;
      ctx.globalAlpha = Math.min(0.85, ((SPLAT_LIFE - age) / 2) * 0.85);
      this.pen.cell(ctx, art.dye.cell(sh, sh.at('splat', e.row, 0), flatInk(e.color)), e.x, e.y, e.flip, 0, 0, 0, (age < 0.1 ? 0.5 + 5 * age : 1) * e.scale);
    }
    ctx.globalAlpha = 1;
  }

  _corpses(ctx, cam) {
    const list = this.corpses, now = this.now, art = this.assets;
    for (let i = list.length - 1; i >= 0; i--) {
      const c = list[i], age = now - c.t0;
      if (age > c.life || age < 0) { list.splice(i, 1); continue; }
      const t = Math.min(1, age / 0.3), slide = (1 - (1 - t) ** 3) * c.fd, hop = age < 0.24 ? Math.sin((age / 0.24) * Math.PI) * Math.min(9, c.fd * 0.35) : 0;
      c.dx = Math.cos(c.fa) * slide; c.dy = Math.sin(c.fa) * slide;
      c.a = Math.min(1, (c.life - age) / 1.4);
      if (!cam.sees(c.x, c.y, 90)) continue;
      const sh = art.creature(c.type, c.look), f = sh.at('dead', c.row, age < 0.13 ? 0 : 1);
      ctx.globalAlpha = c.a;
      this.pen.put(ctx, sh, f, c.x + c.dx, c.y + c.dy - hop, c.flip);
      if (age < 0.09) { // the last hit still blinks
        const gh = this.ghosts.frame(sh, f, '#ffffff');
        if (gh) { ctx.globalAlpha = 0.85 * (1 - age / 0.09); this.pen.cell(ctx, gh, c.x + c.dx, c.y + c.dy - hop, c.flip); }
      }
    }
    ctx.globalAlpha = 1;
  }

  /** Goo colour for a zombie row (for death particles). */
  goo(typeIdx, row) { const type = ZOMBIE_BY_ID[typeIdx] ?? 'walker'; return gooColor(type, row ? this._look(type, row) : 0); }

  _look(type, row) { return type === 'boss' ? (row[7] ?? 0) % LOOKS.boss.looks : row[0] % LOOKS[type].looks; }

  _grid(ctx, cam) {
    const x0 = Math.max(0, Math.floor((cam.x - cam.worldViewW / 2) / T)), x1 = Math.min(this.map.n, Math.ceil((cam.x + cam.worldViewW / 2) / T));
    const y0 = Math.max(0, Math.floor((cam.y - cam.worldViewH / 2) / T)), y1 = Math.min(this.map.n, Math.ceil((cam.y + cam.worldViewH / 2) / T));
    ctx.strokeStyle = 'rgba(255,255,255,0.2)';
    ctx.lineWidth = 1 / cam.scale;
    ctx.beginPath();
    for (let x = x0; x <= x1; x++) { ctx.moveTo(x * T, y0 * T); ctx.lineTo(x * T, y1 * T); }
    for (let y = y0; y <= y1; y++) { ctx.moveTo(x0 * T, y * T); ctx.lineTo(x1 * T, y * T); }
    ctx.stroke();
  }

  _bar(ctx, x, y, w, frac, color) {
    const h = 4.6, f = Math.max(0, Math.min(1, frac));
    ctx.fillStyle = INK;
    ctx.fillRect(x - w / 2 - 1.5, y - 1.5, w + 3, h + 3);
    ctx.fillStyle = '#46566b';
    ctx.fillRect(x - w / 2, y, w, h);
    ctx.fillStyle = color;
    ctx.fillRect(x - w / 2, y, w * f, h);
    ctx.fillStyle = 'rgba(255,255,255,0.38)'; // glossy top
    ctx.fillRect(x - w / 2, y, w * f, 1.5);
  }

  // ---- things of the map -----------------------------------------------------------------------------------
  _thing(ctx, it, time, world) {
    const sh = it.art(this.assets), o = it.o;
    if (!sh) return;
    const searched = it.oi >= 0 && world.isSearched(o.id), shook = time - (it.hitT ?? -9);
    this.pen.put(ctx, sh, searched ? it.oi : it.i, it.x + (shook < 0.25 ? Math.sin(shook * 75) * 1.8 * (1 - shook / 0.25) : 0), it.y);
    const k = o.kind, hp = world.nodeHp.get(o.id);
    if (it.lamp) this._lamp(ctx, it, time);
    if (k === 'drum' && this._night > 0.02) this._light(o.x + 5, o.y + 6, 74, '#b7e04a', 0.55); // (what runs out of it glows)
    if (k === 'nest') { if (this.quality !== 'low') { this.pen.world(ctx); this._nestGlow(ctx, o, time); } } else if (!searched && (k === 'crate' || k === 'wreck' || k === 'iron' || k === 'gold')) this._glint(ctx, o, time);
    if (hp !== undefined && hp > 0) { this.pen.world(ctx); this._bar(ctx, o.x, o.y - 38, 26, hp / 100, '#7bd957'); }
  }

  /** A lamp: a small glow by day, a pool of light at night. Some of the old ones flicker. */
  _lamp(ctx, it, time) {
    const L = it.lamp, o = it.o, x = o.x + L.x, y = o.y - L.h, night = this._night;
    let a = 1;
    if (L.fire) a = 0.86 + 0.1 * Math.sin(time * 11 + o.id) + 0.06 * Math.sin(time * 23 + o.id * 2);
    else if (o.id % 6 === 0) { const t = (time * 0.7 + o.id * 0.37) % 5; a = t < 0.7 ? (Math.sin(time * 41 + o.id) > 0.1 ? 1 : 0.15) : 1; }
    if (L.fire && this.quality !== 'low') { const sh = this.assets.sheet('fx_small'); if (sh.img) this.pen.put(ctx, sh, sh.at('fire', 0, Math.floor(time * 12 + o.id * 3) & 7), x, y + 3, (o.id & 1) > 0, 0.5); }
    this.pen.world(ctx);
    if (night > 0.02 || L.day) this._glow(ctx, x, y, L.glow, L.color, a * (L.day ?? 0) + a * night * 0.75);
    if (night > 0.01) { this._light(x, y, L.glow * 1.6, L.color, a); this._light(o.x + L.x, o.y + 4, L.r, L.color, 0.9 * a); }
  }

  /** What moves in the ponds: light on the water of an oasis, bubbles in the swamp, and lava that glows and boils. */
  _ponds(ctx, cam, time, low) {
    const kind = this.style.pond;
    if (kind === 'ice') return;
    this.pen.world(ctx);
    ctx.lineCap = 'round';
    for (const p of this.map.ponds) {
      if (!cam.sees(p.x, p.y, p.r * 2)) continue;
      if (kind === 'lava') { // (you must see it at night, too)
        this._light(p.x, p.y, p.r * 2.1, '#ff7a2a', 0.95);
        if (!low) this._glow(ctx, p.x, p.y, p.r * 1.7, '#ff4a10', 0.2 + 0.06 * Math.sin(time * 0.9 + p.x));
      }
      if (low) continue;
      const slow = kind === 'water' ? 0.22 : kind === 'bog' ? 0.3 : 0.42;
      for (let i = 0; i < 9; i++) { // always the same few places, and new ones each time round
        const u = time * slow + i * 0.37 + p.x, k = u % 1, n = Math.floor(u), a = (n * 2.4 + i * 1.7) % TAU, d = p.r * (0.2 + (((n * 7 + i * 3) % 10) / 10) * 0.62);
        const x = p.x + Math.cos(a) * d, y = p.y + (Math.sin(a) * d) / 1.3;
        if (pondDepth(p, x, y) > 0.86) continue;
        if (kind === 'water') {
          const w = 5 + (i % 3) * 4;
          ctx.globalAlpha = 0.5 * Math.sin(k * Math.PI);
          ctx.strokeStyle = '#e6fff6'; ctx.lineWidth = 1.7;
          ctx.beginPath(); ctx.moveTo(x - w + k * 6, y); ctx.quadraticCurveTo(x + k * 6, y - 2.6, x + w + k * 6, y); ctx.stroke();
        } else this._boil(ctx, x, y, k, 2.6 + (i % 3) * (kind === 'lava' ? 2 : 1.1), kind === 'lava');
      }
    }
    ctx.globalAlpha = 1;
  }

  /** A bubble comes up, swells and bursts (`k`: 0..1), of swamp gas or in lava. */
  _boil(ctx, x, y, k, r, hot) {
    if (k < 0.62) {
      const q = r * Math.sin((k / 0.62) * 1.5);
      ctx.globalAlpha = Math.min(1, k * 6);
      ctx.fillStyle = hot ? '#7a1c0c' : '#1c2716'; ctx.beginPath(); ctx.ellipse(x, y + 0.6, q + 1.3, q * 0.8 + 1.1, 0, 0, TAU); ctx.fill();
      ctx.fillStyle = hot ? '#ffb02e' : '#5f7a38'; ctx.beginPath(); ctx.ellipse(x, y, q, q * 0.8, 0, 0, TAU); ctx.fill();
      ctx.fillStyle = hot ? '#fff0a0' : '#c4dc8a'; ctx.beginPath(); ctx.ellipse(x - q * 0.3, y - q * 0.32, q * 0.34, q * 0.24, 0, 0, TAU); ctx.fill();
      return;
    }
    const u = (k - 0.62) / 0.38;
    ctx.globalAlpha = 0.85 * (1 - u);
    ctx.strokeStyle = hot ? '#ffd65a' : '#a8c070'; ctx.lineWidth = 1.7 * (1 - u) + 0.4;
    ctx.beginPath(); ctx.ellipse(x, y, r * (1 + u * 1.7), r * (0.7 + u * 1.1), 0, 0, TAU); ctx.stroke();
    ctx.fillStyle = hot ? '#ffcf4a' : '#8fae56';
    for (let i = 0; i < 3; i++) { const h = Math.sin(Math.min(1, u * 1.25) * Math.PI) * r * (hot ? 3.2 : 1.7), q = (hot ? 1.5 : 1) * (1 - u * 0.6); ctx.beginPath(); ctx.arc(x + (i - 1) * r * (0.4 + u * 1.5), y - h * (1 - Math.abs(i - 1) * 0.3), q, 0, TAU); ctx.fill(); }
  }

  /** In the black water of the swamp: it closes over the feet, and rings run from whoever wades. */
  _wading(ctx, x, y, r, time) {
    if (this.style.pond !== 'bog' || !pondAt(this.map, x, y)) return;
    this.pen.world(ctx);
    const k = (time * 1.1 + x * 0.013) % 1;
    ctx.fillStyle = 'rgba(36,46,28,0.94)'; ctx.beginPath(); ctx.ellipse(x, y + 2, r * 1.02, r * 0.46, 0, 0, TAU); ctx.fill();
    ctx.strokeStyle = 'rgba(150,172,100,0.75)'; ctx.lineWidth = 1.3; ctx.beginPath(); ctx.ellipse(x, y + 1.6, r * 1.02, r * 0.46, 0, Math.PI, TAU); ctx.stroke();
    ctx.globalAlpha = 0.55 * (1 - k); ctx.beginPath(); ctx.ellipse(x, y + 2, r * (1.05 + k * 0.75), r * (0.48 + k * 0.4), 0, 0, TAU); ctx.stroke();
    ctx.globalAlpha = 1;
  }

  /** Stumps, rubble and chips where trees and rocks were taken, until they are back. */
  _leftovers(ctx) {
    const sh = this.assets.sheet(`w_left${this.style.suffix}`, 1), pen = this.pen;
    if (sh.img === null) return;
    for (const it of this.gone) {
      if (it.li < 0) { it.li = sh.id(it.left); it.lsi = sh.id(`${it.left}#s`); }
      const flip = it.o.id % 4 > 1;
      ctx.globalAlpha = SHADE; pen.put(ctx, sh, it.lsi, it.x, it.y, false, 2); ctx.globalAlpha = 1;
      pen.put(ctx, sh, it.li, it.x, it.y, flip);
    }
  }

  _tree(ctx, it, me, time, world, dt) {
    const sh = it.art(this.assets), o = it.o, pen = this.pen;
    if (!sh) return;
    it.ti ??= sh.id(it.trunk);
    pen.put(ctx, sh, it.ti, o.x, o.y);
    // see-through when you walk behind it, so you never lose your character under the leaves
    const behind = me && me.y < o.y + 4 && me.y > o.y - 66 && Math.abs(me.x - o.x) < 36;
    it.fade += ((behind ? 0.42 : 1) - it.fade) * Math.min(1, dt * 10);
    const shook = time - (it.hitT ?? -9); // an axe has just hit it
    const sway = (this.quality === 'low' ? 0 : (Math.sin(time * 1.3 + o.id * 0.7) * 0.012 + Math.sin(time * 2.9 + o.id) * 0.004) * it.bend) + (shook < 0.5 ? Math.sin(shook * 42) * 0.055 * (1 - shook / 0.5) ** 2 : 0);
    if (it.fade < 0.99) ctx.globalAlpha = it.fade;
    pen.spin(ctx, sh, it.i, o.x, o.y, false, sway);
    ctx.globalAlpha = 1;
    const hp = world.nodeHp.get(o.id);
    if (hp !== undefined && hp > 0) { pen.world(ctx); this._bar(ctx, o.x, o.y - 66, 26, hp / 100, '#7bd957'); }
  }

  /** Roofs cover houses; the one you are standing in fades away so you can see inside. */
  _roof(ctx, it, dt) {
    const o = it.o, me = this._me;
    const inside = me && Math.abs(me.x - o.x) < o.w / 2 && Math.abs(me.y - o.y) < o.h / 2;
    it.fade += ((inside ? 0 : 1) - it.fade) * Math.min(1, dt * 8);
    const sh = it.art(this.assets);
    if (!sh || it.fade < 0.02) return;
    if (it.fade < 0.99) ctx.globalAlpha = it.fade;
    this.pen.put(ctx, sh, it.i, it.x, it.y);
    ctx.globalAlpha = 1;
  }

  /** A little star that twinkles on chests (and now and then on ore) so they catch the eye. */
  _glint(ctx, o, time) {
    if (this.quality === 'low') return;
    const box = o.kind === 'crate' || o.kind === 'wreck';
    const period = box ? 2.6 : o.kind === 'gold' ? 2 : 4.5, t = ((time + o.id * 0.37) % period) / 0.5;
    if (t > 1) return;
    this.pen.world(ctx);
    const k = Math.sin(t * Math.PI), x = o.x + (box ? 9 : 6), y = o.y - (box ? 24 : 15), r = 7 * k, q = r * 0.2;
    ctx.fillStyle = '#fffbe0';
    ctx.beginPath(); ctx.moveTo(x, y - r); ctx.lineTo(x + q, y - q); ctx.lineTo(x + r, y); ctx.lineTo(x + q, y + q);
    ctx.lineTo(x, y + r); ctx.lineTo(x - q, y + q); ctx.lineTo(x - r, y); ctx.lineTo(x - q, y - q); ctx.closePath(); ctx.fill();
  }

  _nestGlow(ctx, o, time) {
    this._light(o.x, o.y - 8, 130, '#8eff5a', 0.6);
    this._glow(ctx, o.x, o.y - 10, 58 + Math.sin(time * 2 + o.id) * 7, '#8eff5a', 0.24 + 0.06 * Math.sin(time * 2 + o.id));
  }

  // ---- buildings --------------------------------------------------------------------------------------------
  /** Find a building's sprite again only when it changed (level, door, neighbours). Returns its sheet or null. */
  _buildingArt(b, world) {
    const mask = b.type.endsWith('_wall') ? world.joinMask(b) : 0;
    if (b._i === undefined || b._alv !== b.lv || b._aop !== b.open || b._ams !== mask) {
      const [sheet, frame] = this.assets.building(b.type, b.lv, b.open, mask, b.h > b.w);
      b._alv = b.lv; b._aop = b.open; b._ams = mask;
      b._sn = sheet; b._fr = frame; b._sh = null; b._i = -1; b._si = -1;
    }
    if (!b._sh?.img) { b._sh = this.assets.sheet(b._sn, 1); if (b._sh.img === null) return null; }
    b._sh.used = this.assets.bank.now;
    if (b._i < 0) { b._i = b._sh.id(b._fr); b._si = b._sh.id(`${b._sn === 'b_walls' ? `${b._fr.slice(0, -1)}0` : b._fr}#s`); }
    return b._sh;
  }

  _building(ctx, b, selected, zombies, time, scale, dt) {
    const def = BUILDINGS[b.type], W = b.w * T, H = b.h * T, x = b.x - W / 2, y = b.y - H / 2, pen = this.pen, sh = b._sh, low = this.quality === 'low';
    const age = time0(b, time), top = y - (b.type === 'landmine' || b.type.endsWith('_trap') ? 4 : def.turret ? 24 : 18);
    const sc = age < 0.3 ? (age < 0.18 ? 0.55 + (age / 0.18) * 0.57 : 1.12 - ((age - 0.18) / 0.12) * 0.12) : 1;
    if (sh?.img) {
      const by = b.y + (H / 2) * (1 - sc), hs = def.blocks && b.hp < b.mx * 0.66 ? this.assets.sheet('fx_hurt') : null; // grows out of the ground
      const worn = hs && this.assets.dye.marked(sh, b._i, hs, hs.at('hurt', b.hp < b.mx * 0.33 ? 1 : 0, (b.x + b.y) / T & 1));
      if (worn) pen.cell(ctx, worn, b.x, by, false, 0, 0, 0, sc); else pen.put(ctx, sh, b._i, b.x, by, false, sc);
      if (b._fl) { ctx.globalAlpha = Math.min(1, b.hit / 0.15) * 0.7; pen.cell(ctx, b._fl, b.x, by, false, 0, 0, 0, sc); ctx.globalAlpha = 1; }
    }
    if (def.turret) this._turretHead(ctx, b, zombies, time, dt, sc);
    else if (b.type === 'generator') { // spinning fan (lying in the plane of the ground) and light
      if (sh?.img) {
        const a = time * 9 + b.x, c = Math.cos(a), n = Math.sin(a), k = pen.k / sh.s, i = sh.id('fan') * 6, f = sh.f, q = SEEN_DEPTH;
        // the sprite was baked as seen from above at an angle: undo that, spin it, and put it back
        ctx.setTransform(k * c, k * n * q, (-k * n) / q, k * c, pen.ox + pen.k * (b.x - 8), pen.oy + pen.k * (b.y - 23.8));
        ctx.drawImage(sh.img, f[i], f[i + 1], f[i + 2], f[i + 3], -f[i + 4] / 8, -f[i + 5] / 8, f[i + 2], f[i + 3]);
      }
      this._light(b.x + 20, b.y, 80, '#c8ff7a', 0.45);
    } else if (b.type === 'core') this._core(ctx, b, time);
    pen.world(ctx);
    if (b.type === 'repair_station' && !low) { // a pulse every couple of seconds
      const t = ((time + b.x * 0.01) % 2.4) / 2.4;
      ctx.globalAlpha = (1 - t) * 0.6; ctx.strokeStyle = '#8dffb0'; ctx.lineWidth = 3 * (1 - t) + 0.5;
      ctx.beginPath(); ctx.arc(b.x, b.y, 24 + t * 38, 0, TAU); ctx.stroke(); ctx.globalAlpha = 1;
      this._light(b.x, b.y - 12, 80, '#7dffa4', 0.4);
    } else if (b.type === 'electric_trap' && !low) this._zap(ctx, b, time);
    else if (b.type === 'frost_tower') { // a cold glow and frost crystals drifting up
      this._light(b.x, b.y - 16, 110, '#8fdcff', 0.6);
      if (!low) {
        this._glow(ctx, b.x, b.y - 18, 40 + Math.sin(time * 2 + b.x) * 4, '#6fd2ff', 0.24);
        ctx.fillStyle = '#f2fdff';
        for (let i = 0; i < 5; i++) {
          const t = (time * 0.5 + i / 5 + b.x * 0.003) % 1, q = 1.4 + (i % 3) * 0.6, fx = b.x + Math.sin(i * 2.1 + time) * 17, fy = b.y - 10 - t * 40;
          ctx.globalAlpha = Math.sin(t * Math.PI) * 0.9;
          ctx.beginPath(); ctx.moveTo(fx, fy - q); ctx.lineTo(fx + q, fy); ctx.lineTo(fx, fy + q); ctx.lineTo(fx - q, fy); ctx.fill();
        }
        ctx.globalAlpha = 1;
      }
    } else if (b.type === 'landmine' && !low && Math.sin(time * 6 + b.x) > 0.6) { // blinking arm light
      this._glow(ctx, b.x, b.y - 3, 9, '#ff3b3b', 0.9);
      this._light(b.x, b.y, 26, '#ff3b3b', 0.5);
    }

    const frac = b.hp / b.mx;
    if (frac < 0.33 && def.blocks && !low) this._burning(ctx, b, time);
    if (frac < 0.999 || b.type === 'core') this._bar(ctx, b.x, top - 8, Math.max(24, b.w * 20), frac, frac > 0.5 ? '#7bd957' : frac > 0.25 ? '#ffc233' : '#ff5a5f');
    if (selected) {
      ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 3 / scale; ctx.setLineDash([6 / scale, 5 / scale]);
      ctx.strokeRect(x - 3, y - 3, W + 6, H + 6);
      ctx.setLineDash([]);
      const reach = def.turret ? [turretStats(b.type, b.lv).range, 'rgba(255,255,255,0.4)'] : def.frost ? [def.frost.radius[b.lv - 1], 'rgba(159,230,255,0.7)']
        : def.mine ? [def.mine.radius[b.lv - 1], 'rgba(255,90,95,0.6)'] : def.repairer ? [def.repairer.radius, 'rgba(125,255,164,0.6)'] : null;
      if (reach) { ctx.strokeStyle = reach[1]; ctx.lineWidth = 2 / scale; ctx.beginPath(); ctx.arc(b.x, b.y, reach[0], 0, TAU); ctx.stroke(); }
    }
  }

  /** The head turns towards the nearest zombie in range (cosmetic: the server aims) and kicks back on each shot. */
  _turretHead(ctx, b, zombies, time, dt, sc) {
    const st = turretStats(b.type, b.lv);
    let best = null, bd = st.range * st.range;
    for (const z of zombies.values()) { if (z.dead) continue; const dx = z.x - b.x, dy = z.y - b.y, d = dx * dx + dy * dy; if (d < bd) { bd = d; best = z; } }
    b.aim ??= -Math.PI / 2 + ((b.x * 7 + b.y * 3) % 5) * 0.3 - 0.6;
    if (best) b.aimT = Math.atan2(best.y - b.y, best.x - b.x);
    else if (b.aimT === undefined || time > (b._scan ?? 0)) { b._scan = time + 2.5 + ((b.x + time * 13) % 3); b.aimT = b.aim + Math.sin(time * 7 + b.x) * 0.9; } // nothing to shoot at: it looks around
    b.aim += wrapA(b.aimT - b.aim) * Math.min(1, dt * (best ? 12 : 2.2));
    const kick = b.fired !== undefined ? Math.max(0, 1 - (time - b.fired) / 0.14) : 0, back = kick * kick * 5;
    const hs = this.assets.sheet(`b_head_${b.type}`, 1), c = Math.cos(b.aim), s = Math.sin(b.aim);
    if (kick > 0) this._light(b.x + c * 30, b.y - TURRET_PIVOT + s * 30, 90, '#ffc46b', 0.9 * kick);
    const d = dir32(b.aim);
    if (hs.img) this.pen.spin(ctx, hs, hs.id(`${b.lv}/${row32(d)}`), b.x - c * back, b.y - TURRET_PIVOT * sc - s * back, flip32(d), wrapA(b.aim - angle32(d)), 0, -8, sc);
  }

  _core(ctx, b, time) {
    const weak = b.hp < b.mx * 0.3, pulse = 0.5 + 0.5 * Math.sin(time * (weak ? 9 : 3)), bob = Math.sin(time * 2.2) * 1.8, sh = b._sh, pen = this.pen, y = b.y - 22; // (weak: it glows red)
    this._light(b.x, y, 170, weak ? '#ff6a6a' : '#58b4ff', 0.75 + 0.2 * pulse);
    pen.world(ctx);
    if (this.quality !== 'low') this._glow(ctx, b.x, y, 46 + pulse * (weak ? 16 : 7), weak ? '#ff3b4a' : '#3ea6ff', 0.34 + 0.2 * pulse);
    const mote = (front) => { // sparks circling the crystal
      ctx.fillStyle = '#d5f0ff';
      for (let i = 0; i < 4; i++) {
        const a = time * 1.6 + (i * TAU) / 4;
        if (Math.sin(a) > 0 !== front) continue;
        ctx.beginPath(); ctx.arc(b.x + Math.cos(a) * 25, y + Math.sin(a) * 25 * 0.5, 1.5 + 0.5 * Math.sin(a), 0, TAU); ctx.fill();
      }
    };
    mote(false);
    if (sh?.img) pen.put(ctx, sh, sh.id('crystal'), b.x, b.y - 5 + bob);
    pen.world(ctx);
    mote(true);
  }

  _zap(ctx, b, time) {
    b._seed ??= hashId(b.id);
    const k = Math.floor(time * 10 + b._seed), y = b.y - 5;
    this._light(b.x, b.y, 34, '#7be8ff', 0.3);
    if ((k * 7 + b._seed) % 5 > 1) return; // a crackle now and then
    const a = (((k * 2654435761) % 1000) / 1000) * TAU, r = 10 + ((k * 40503) % 7);
    this._light(b.x, b.y, 56, '#7be8ff', 0.8);
    this._glow(ctx, b.x, y, 16, '#4fd0ff', 0.6);
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    ctx.beginPath(); ctx.moveTo(b.x, y - 3);
    for (let i = 1; i <= 4; i++) { const d = (r * i) / 4, j = ((k * 97 * i) % 7) - 3; ctx.lineTo(b.x + Math.cos(a) * d - Math.sin(a) * j, y + (Math.sin(a) * d + Math.cos(a) * j) * SEEN_DEPTH); }
    ctx.strokeStyle = 'rgba(79,208,255,0.7)'; ctx.lineWidth = 3.4; ctx.stroke();
    ctx.strokeStyle = '#f2fdff'; ctx.lineWidth = 1.3; ctx.stroke();
  }

  /** Smoke and flames on a building that is close to falling. */
  _burning(ctx, b, time) {
    const cx = b.x, cy = b.y - 6, n = b.w * b.h > 1 ? 2 : 1, sh = this.assets.sheet('fx_small'), sm = this.assets.sheet('fx_smoke'), pen = this.pen;
    b._seed ??= hashId(b.id);
    for (let i = 0; i <= n; i++) { // smoke rising
      const t = (time * 0.5 + i / (n + 1) + (b._seed % 17) / 17) % 1;
      ctx.globalAlpha = 0.85 * Math.min(1, (1 - t) * 2.5);
      pen.put(ctx, sm, sm.at('smoke', i & 1, 2 + Math.min(9, Math.floor(t * 10))), cx + (i - n / 2) * 13 + t * 9, cy - 10 - t * 44, false, 0.34 + t * 0.4);
    }
    ctx.globalAlpha = 1;
    for (let i = 0; i < n; i++) pen.put(ctx, sh, sh.at('fire', 0, Math.floor(time * 12 + b._seed + i * 3) & 7), cx + (n > 1 ? i * 25 - 14 : -4), cy + (i ? 13 : 3), i > 0, i ? 0.42 : 0.56);
    this._light(cx, cy, 90, '#ff9a3a', 0.65);
    pen.world(ctx);
  }

  // ---- zombies ----------------------------------------------------------------------------------------------
  /** Pick this frame's sprite: which way it faces, where it is in its walk, attack or special move, and any tint. */
  _poseZombie(e, time, dt) {
    const row = e.row, type = ZOMBIE_BY_ID[row[1]] ?? 'walker', st = row[5], L = LOOKS[type], look = this._look(type, row), hp = row[4];
    if (e._hp !== undefined && hp < e._hp && time - (e._hitFx ?? -9) > 0.4) e._hit = time; // hit blink when the hp% drops (if no hit event did it already)
    e._hp = hp;
    if (e._st !== st) { e._was = e._st; e._st = st; e._stT = time; }
    e._under = st === 6;
    e._r = ZOMBIES[type].radius; e._type = type; e._boss = type === 'boss'; e._tall = tallness(type, look);
    if (e._px === undefined) { e._px = e.x; e._py = e.y; e._g = (row[0] * 0.37) % 1; }
    const moved = Math.hypot(e.x - e._px, e.y - e._py);
    e._px = e.x; e._py = e.y;
    e._g = (e._g + (moved < 60 ? moved / L.step : 0) + dt * 0.12) % 1;
    e._d = dir16(e.aim, e._d ?? -1);
    e._flip = flip16(e._d);
    const sh = (e._sh = this.assets.creature(type, look)), dir = row16(e._d), since = time - e._stT;
    let i;
    if (st === 9) i = sh.at('dead', dir, since < 0.14 ? 0 : 1); // down in the mud...
    else if (e._was === 9 && since < 0.3) i = sh.at('dead', dir, 0); // ...and up again
    else if (st === 8 && sh.has('cast')) i = sh.at('cast', dir, Math.floor(since * 9) & 1); // a boss in agony
    else if ((st === 3 || st === 7 || st === 5) && sh.has('cast')) i = sh.at('cast', dir, since < 0.28 ? 0 : 1); // winding up
    else if (e._boss && (e._was === 3 || e._was === 7) && st !== 4 && since < 0.32 && sh.has('cast')) i = sh.at('cast', dir, 2); // and letting go
    else if (st === 5 && !e._boss) i = sh.at('attack', dir, Math.floor(since * 11) & 3); // digging in
    else if (st === 4 && sh.has('charge')) i = sh.at('charge', dir, Math.floor(e._g * 8));
    else if (st === 1) { const t = (time * 1.5 + row[0] * 0.37) % 1; i = sh.at('attack', dir, t < 0.34 ? 0 : t < 0.54 ? 1 : t < 0.74 ? 2 : 3); } else i = sh.at('walk', dir, Math.floor(e._g * 8));
    e._i = i;
    // tints: white when hit, or the colour of what it is about to do
    if (e._hit > (e._blink ?? -9) + (e._boss ? 0.42 : type === 'brute' ? 0.28 : 0.17)) e._blink = e._hit; // under constant fire it still shows its own colours
    const hitT = time - (e._blink ?? -9);
    let tint = null, ta = 0;
    if (hitT < 0.1) { tint = '#ffffff'; ta = (e._boss ? 0.6 : 0.88) * (1 - hitT / 0.1); } else if (st === 2 && Math.sin(time * 30) > 0) { tint = '#fff2a8'; ta = 0.75; } // exploder fuse blink
    else if (st === 3) { tint = '#ff3b3b'; ta = 0.3 + 0.2 * Math.sin(time * 18); } // boss slam wind-up
    else if (st === 7) { tint = '#7be8ff'; ta = 0.35 + 0.25 * Math.sin(time * 24); } // storm nova charging
    else if (st === 8) { tint = '#ffffff'; ta = (0.25 + since * 0.5) * (Math.sin(time * 38) > 0 ? 1 : 0.3); } else if (this.quality !== 'low') { // frozen, electrified, burning or mad with rage
      if (e._ice > time) { tint = '#7fd8ff'; ta = 0.5 * Math.min(1, (e._ice - time) * 4); } else if (e._volt > time) { tint = '#dff9ff'; ta = Math.sin(time * 70 + row[0]) > 0 ? 0.7 : 0; } else if (e._fire > time) { tint = '#ff7a1a'; ta = 0.3 + 0.1 * Math.sin(time * 20 + row[0]); } else if (e._fury > time) { tint = '#ff2a2a'; ta = 0.24 + 0.1 * Math.sin(time * 14 + row[0]); }
      if (e._boss) ta *= 0.45; // it burns or freezes for as long as the fight lasts
    }
    e._ta = Math.min(1, ta);
    e._fl = tint && ta > 0.02 && !e._under ? this.ghosts.frame(sh, i, tint) : null;
  }

  _zombie(ctx, e, time, scale) {
    const st = e._st, r = e._r, pen = this.pen, sh = e._sh;
    if (e._under) { this._mole(ctx, e, time, r); return; }
    const hitT = time - (e._blink ?? -9);
    let x = e.x, y = e.y, tilt = 0;
    if (st === 4 || st === 5 || st === 8) x += Math.sin(time * 50) * (st === 8 ? 1 + 3 * (time - e._stT) : st === 5 ? 2.4 : 1); // rumble
    if (st === 9) { this._mud(ctx, e, time, r); x += Math.sin(time * 46) * Math.max(0, (time - e._stT) / RISE - 0.55) * 4; } // it stirs before it gets up
    if (e._ka !== undefined && hitT < 0.16) { // flinch: jolted the way the hit pushed, with a little twist
      const k = (1 - hitT / 0.16) ** 2 * (e._kick ?? 4);
      x += Math.cos(e._ka) * k; y += Math.sin(e._ka) * k;
      tilt = Math.cos(e._ka) * 0.045 * k;
    }
    const sink = st === 5 ? Math.min(1, (time - e._stT) / 0.9) ** 2 * e._tall : e._was === 6 && time - e._stT < 0.22 ? (1 - (time - e._stT) / 0.22) * e._tall * 0.7 : 0;
    if (sink > 1) { // half in the ground
      pen.upper(ctx, sh, e._i, x, y, e._flip, r * 0.5, sink);
      this._clods(ctx, e, time, r);
    } else {
      const sc = st === 8 ? 1 + 0.1 * (time - e._stT) : hitT < 0.12 ? 1.08 - hitT * 0.66 : 1; // jolt
      pen.spin(ctx, sh, e._i, x, y, e._flip, tilt, 0, 0, sc);
      if (e._fl) { ctx.globalAlpha = e._ta; pen.cell(ctx, e._fl, x, y, e._flip, tilt, 0, 0, sc); ctx.globalAlpha = 1; }
      if (this.quality !== 'low') { if (st !== 9) this._wading(ctx, x, y, r, time); this._afflicted(ctx, e, x, y, time); }
    }
    pen.world(ctx);
    if (st === 3 && !(e._marked > time)) { // slam wind-up: a ring closing in on the area it hits
      const t = Math.min(1, time - e._stT);
      ctx.strokeStyle = 'rgba(255,60,60,0.9)'; ctx.lineWidth = 3 / scale; ctx.beginPath(); ctx.arc(e.x, e.y, 120, 0, TAU); ctx.stroke();
      ctx.fillStyle = 'rgba(255,60,60,0.16)'; ctx.beginPath(); ctx.arc(e.x, e.y, 120 * t, 0, TAU); ctx.fill();
    } else if (st === 2) { ctx.strokeStyle = 'rgba(255,90,60,0.7)'; ctx.lineWidth = 2.4 / scale; ctx.setLineDash([7, 6]); ctx.lineDashOffset = -time * 30; ctx.beginPath(); ctx.arc(e.x, e.y, 75, 0, TAU); ctx.stroke(); ctx.setLineDash([]); this._light(e.x, e.y, 70, '#ff8a3a', 0.6); } else if (st === 7) this._glow(ctx, e.x, e.y - 30, 60 + Math.sin(time * 20) * 8, '#6fd2ff', 0.5);
    if (e._boss) this._light(e.x, e.y - 20, 150, BOSS[(e.row[7] ?? 0) % BOSS.length].light, 0.45);
    if (st === 8) return;
    const hp = e.row[4];
    if (hp < 100 || e._boss) this._bar(ctx, e.x, e.y - (st === 9 ? 24 : e._tall + 9), e._boss ? 64 : 24, hp / 100, e._boss ? '#ff5a5f' : '#7bd957');
  }

  /** Flames on whoever burns, ice around the feet of whoever is freezing. */
  _afflicted(ctx, e, x, y, time) {
    const id = e.row[0], r = e._r, pen = this.pen;
    if (e._fire > time) {
      const sh = this.assets.sheet('fx_small'), k = (0.36 + r * 0.012) * Math.min(1, (e._fire - time) * 3);
      pen.put(ctx, sh, sh.at('fire', 0, Math.floor(time * 13 + id) & 7), x - r * 0.3, y - e._tall * 0.3, false, k);
      pen.put(ctx, sh, sh.at('fire', 0, Math.floor(time * 13 + id + 4) & 7), x + r * 0.4, y - e._tall * 0.08, true, k * 0.8);
      this._light(x, y - 14, 80, '#ff9a3a', 0.7);
    }
    if (e._ice > time) {
      const sh = this.assets.sheet('fx_ice'), k = (0.3 + r * 0.014) * Math.min(1, (e._ice - time) * 4);
      pen.put(ctx, sh, sh.at('crystal', id & 3, 0), x - r * 0.62, y + 3, false, k);
      pen.put(ctx, sh, sh.at('crystal', (id + 1) & 3, 0), x + r * 0.66, y + 4, true, k * 0.86);
    }
  }

  /** The puddle a Drowned lies in until it gets up: it bubbles more and more. */
  _mud(ctx, e, time, r) {
    const t = time - e._stT, k = Math.min(1, t * 4), pen = this.pen;
    pen.world(ctx);
    ctx.fillStyle = 'rgba(28,30,18,0.5)'; ctx.beginPath(); ctx.ellipse(e.x, e.y + 1, r * 1.9 * k, r * 1.2 * k, 0, 0, TAU); ctx.fill();
    ctx.fillStyle = 'rgba(52,56,32,0.92)'; ctx.beginPath(); ctx.ellipse(e.x, e.y + 1, r * 1.65 * k, r * k, 0, 0, TAU); ctx.fill();
    ctx.strokeStyle = 'rgba(140,156,92,0.6)'; ctx.lineWidth = 1.3; ctx.beginPath(); ctx.ellipse(e.x, e.y + 1, r * 1.5 * k, r * 0.88 * k, 0, Math.PI * 1.1, TAU * 0.95); ctx.stroke();
    if (this.quality === 'low') return;
    for (let i = 0; i < 6; i++) { const u = (t * (0.7 + t * 0.35) + i / 6) % 1, a = i * 2.4 + Math.floor(t + i / 6) * 1.7; this._boil(ctx, e.x + Math.cos(a) * r * 1.2, e.y + 1 + Math.sin(a) * r * 0.7, u, 2.2 + (i % 3) * 0.6, false); }
    ctx.globalAlpha = 1;
  }

  /** Loose soil around something digging in or coming out. */
  _clods(ctx, e, time, r) {
    const sh = this.assets.sheet('fx_obj'), k = Math.floor(time * 14);
    for (let i = 0; i < 9; i++) {
      const a = i * 0.7 + 0.2, hop = Math.abs(Math.sin(time * 9 + i * 1.9)) * (i % 3) * 5;
      this.pen.put(ctx, sh, sh.at(`dirt${i & 1}`, 0, k + i), e.x + Math.cos(a) * r * 1.05, e.y + r * 0.3 + Math.sin(a) * r * 0.6 - hop, false, 1.5 + (i % 3) * 0.3);
    }
  }

  /** A boss travelling underground: a moving heap of soil. */
  _mole(ctx, e, time, r) {
    const pen = this.pen;
    pen.world(ctx);
    ctx.fillStyle = 'rgba(54,34,20,0.75)'; ctx.beginPath(); ctx.ellipse(e.x, e.y, r * 1.05, r * 0.72, 0, 0, TAU); ctx.fill();
    ctx.fillStyle = '#7a5532'; ctx.beginPath(); ctx.ellipse(e.x, e.y - 4, r * 0.8, r * 0.5, 0, 0, TAU); ctx.fill();
    ctx.fillStyle = '#93693f'; ctx.beginPath(); ctx.ellipse(e.x - 2, e.y - 8, r * 0.52, r * 0.28, 0, 0, TAU); ctx.fill();
    const sh = this.assets.sheet('fx_small'), t = (time * 2.2) % 1;
    this._clods(ctx, e, time, r * 0.9);
    pen.put(ctx, sh, sh.at('dust', 0, Math.floor(t * 9)), e.x - Math.cos(e.aim) * r * (0.6 + t), e.y - Math.sin(e.aim) * r * (0.6 + t), false, 1.1);
  }

  // ---- shots --------------------------------------------------------------------------------------------------
  /** Shots fly at gun height, so they are drawn above the point of the map they are over. */
  _projectile(ctx, pr, time) {
    const kind = pr.row[1], x = pr.x, y = pr.y - LIFT, pen = this.pen, art = this.assets, c = Math.cos(pr.aim), s = Math.sin(pr.aim);
    pr.t0 ??= time;
    const age = time - pr.t0, n = Number(pr.row[0]) || 0;
    const out = pr.x0 === undefined ? 1e9 : (pr.x - pr.x0) * c + (pr.y - pr.y0) * s; // how far it is out of the barrel
    if (out < 0) return;
    if (kind === 0) { // bullet: a hot tracer streak (styled per gun)
      const st = (pr.stars === MAX_STARS ? STAR_BULLET : BULLET)[pr.w] ?? BULLET.def, len = Math.min(st.len, out) * (pr.dead ? Math.max(0, 1 - pr.fade / 0.06) : 1);
      if (len < 1) return;
      const k = pen.k, sx = (len + 4) / 64, sy = st.w / 12;
      ctx.setTransform(k * c * sx, k * s * sx, -k * s * sy, k * c * sy, pen.ox + k * (x + c * 3), pen.oy + k * (y + s * 3));
      ctx.drawImage(art.streak(st.glow), -64, -6);
      if (this._night > 0.05) this._light(x, y, pr.w === 'sniper_rifle' ? 70 : 34, st.glow, 0.5);
      return;
    }
    const sh = art.sheet(kind === 3 || kind === 4 || kind === 5 ? 'fx_obj' : 'fx_small'), d = dir32(pr.aim), turn = wrapA(pr.aim - angle32(d));
    switch (kind) {
      case 1: { // flame: a puff that swells and burns out
        const f = Math.min(8, Math.floor((age / 0.42) * 9));
        pen.spin(ctx, sh, sh.at('flame', n & 1, f), x, y, (n & 2) > 0, (n % 7) * 0.5);
        if (f < 6) this._light(x, y, 64, '#ff9a3a', 0.6);
        break;
      }
      case 2: { // acid spit with a dripping trail
        for (let i = 3; i >= 1; i--) pen.put(ctx, sh, sh.at('acid', 0, Math.floor(time * 14) + i), x - c * i * 8, y - s * i * 8 + i * 1.6, false, 0.72 - i * 0.16);
        pen.put(ctx, sh, sh.at('acid', 0, Math.floor(time * 14)), x, y, false, 1.05);
        this._light(x, y, 48, '#7bff5a', 0.6);
        break;
      }
      case 3: pen.spin(ctx, sh, sh.at('bolt', row32(d), 0), x, y, flip32(d), turn); break;
      case 4: { // grenade: tumbling through the air in an arc
        if (pr.row[6]) { this._sticky(ctx, pr, time, age); break; }
        const hop = Math.sin(Math.min(1, age / 0.75) * Math.PI) * 16, land = age > 0.75 ? 0.4 : 1;
        ctx.globalAlpha = SHADE; this._blob(ctx, pen, pr.x, pr.y, 8, 7, 0); ctx.globalAlpha = 1;
        const gy = pr.y - 3 - (age < 0.75 ? LIFT * (1 - age / 0.75) : 0) - hop;
        pen.put(ctx, sh, sh.at('grenade', 0, Math.floor(age * 18 * land)), x, gy);
        if ((time * 8) % 1 > 0.5) { pen.world(ctx); this._glow(ctx, x, gy - 3, 8, '#ff5a3a', 0.9); }
        break;
      }
      case 5: { // rocket on a tail of fire
        const fx = art.sheet('fx_small'), q = 0.62 + 0.14 * Math.sin(time * 70);
        pen.spin(ctx, fx, fx.at('muzzle_long', 0, 0), x - c * 9, y - s * 9, false, pr.aim + Math.PI, 0, 0, q);
        pen.spin(ctx, sh, sh.at('rocket', row32(d), 0), x, y, flip32(d), turn);
        this._light(x, y, 90, '#ff9a3a', 0.8);
        break;
      }
      default: { // boss fireball
        pen.world(ctx);
        this._glow(ctx, x, y, 34, '#ff6a1a', 0.75);
        pen.spin(ctx, sh, sh.at('fireball', 0, Math.floor(time * 14 + n)), x, y, false, 0, 0, 0, 0.72);
        this._light(x, y, 100, '#ff8a3a', 0.8);
      }
    }
    pen.world(ctx);
  }

  /** A Demolisher's bomb: it tumbles through the air, sticks to whatever it hits (see MatchFx), and blinks faster and faster. */
  _sticky(ctx, pr, time, age) {
    const pen = this.pen, sh = this.assets.sheet('fx_obj'), on = pr._stuck !== undefined, burnt = on ? Math.min(1, (time - pr._stuck) / pr._fuse) : 0;
    // (thrown to a spot it goes up high and comes down there: the server says how long that takes)
    const air = pr.row[6] > 1 ? pr.row[6] / 100 : 0, f = Math.min(1, age / (air || 0.6));
    const x = pr.x, y = on ? pr.y - pr._high : pr.y - LIFT * (air ? 1 - f : Math.max(0.3, 1 - age)) - Math.sin(f * Math.PI) * (air ? 14 + air * 60 : 15);
    if (!pr._high) { ctx.globalAlpha = SHADE; this._blob(ctx, pen, x, pr.y + 1, 14, 11, 0); ctx.globalAlpha = 1; } // (nothing to throw a shadow on when it hangs on a zombie)
    pr._tick = (pr._tick ?? 0) + (time - (pr._tickT ?? time)) * (on ? 4 + burnt * 13 : 5); pr._tickT = time;
    const lit = pr._tick % 1 < 0.5;
    if (on) { // how far it will reach
      pen.world(ctx);
      ctx.strokeStyle = '#ff4a3a'; ctx.lineWidth = 2; ctx.globalAlpha = lit ? 0.6 : 0.25; ctx.setLineDash([10, 9]); ctx.lineDashOffset = -time * 30;
      ctx.beginPath(); ctx.arc(x, pr.y, pr._reach * (1 - (1 - Math.min(1, burnt * 6)) ** 2), 0, TAU); ctx.stroke();
      ctx.setLineDash([]); ctx.globalAlpha = 1;
    }
    if (lit) { pen.world(ctx); this._glow(ctx, x, y, 26 + burnt * 14, '#ff3b3b', 0.9); this._light(x, y, 70 + burnt * 60, '#ff5a3a', 0.7); }
    pen.spin(ctx, sh, sh.at('c4', 0, 0), x, y, false, on ? -0.25 : age * 12, 0, 0, 0.92 + (on ? 0.1 * burnt + (lit ? 0.05 : 0) : 0));
    if (lit) { pen.world(ctx); this._glow(ctx, x + 2, y - 3, 7, '#ffd0c0', 1); }
  }

  // ---- special moves -------------------------------------------------------------------------------------------
  /** A Medic's healing circle, as big as it reaches. The bright part of its edge is the time it has left. */
  _circle(ctx, q, time) {
    const pen = this.pen, art = this.assets, age = time - q.born, left = Math.max(0, q.until - time), r = q.r * (age < 0.35 ? 1 - (1 - age / 0.35) ** 3 : 1), a = Math.min(1, left / 0.4);
    if (r < 1) return;
    pen.world(ctx);
    const disc = (R) => { ctx.beginPath(); ctx.arc(q.x, q.y, R, 0, TAU); };
    ctx.fillStyle = '#4fe88a'; ctx.globalAlpha = 0.2 * a; disc(r); ctx.fill();
    this._glow(ctx, q.x, q.y, r * 1.2, '#2fbf6a', (0.3 + 0.06 * Math.sin(time * 3)) * a);
    if (this.quality !== 'low') { // a slowly turning pattern
      const k = pen.k, z = (k * r) / 128, c = Math.cos(time * 0.4) * z, s = Math.sin(time * 0.4) * z;
      ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = 0.5 * a;
      ctx.setTransform(c, s, -s, c, pen.ox + k * q.x, pen.oy + k * q.y);
      ctx.drawImage(art.tint('rune', '#7dffa8'), -128, -128);
      ctx.globalCompositeOperation = 'source-over';
      pen.world(ctx);
    }
    ctx.lineCap = 'round';
    ctx.globalAlpha = 0.75 * a; ctx.strokeStyle = '#1c7a45'; ctx.lineWidth = 5; disc(r); ctx.stroke();
    ctx.globalAlpha = a; ctx.strokeStyle = '#dcffe8'; ctx.lineWidth = 2.8;
    ctx.beginPath(); ctx.arc(q.x, q.y, r, -Math.PI / 2, -Math.PI / 2 + TAU * Math.min(1, left / q.life)); ctx.stroke();
    ctx.globalAlpha = 1;
    this._light(q.x, q.y, r * 1.5, '#7dffa8', 0.75 * a);
  }

  /** An Engineer's mini turret: the real one, only smaller. The ring around it is the time it has left. */
  _mini(ctx, q, time) {
    const pen = this.pen, art = this.assets, K = 0.72, left = Math.max(0, q.until - time), y = q.y - q.up, R = 25;
    const [name, frame] = art.building('basic_turret', 1, false, 0, false), sh = art.sheet(name, 1), hs = art.sheet('b_head_basic_turret', 1);
    if (!q.up) {
      const ring = (part, w, color) => { ctx.strokeStyle = color; ctx.lineWidth = w; ctx.beginPath(); ctx.ellipse(q.x, q.y + 3, R, R * SEEN_DEPTH, 0, -Math.PI / 2, -Math.PI / 2 + TAU * part); ctx.stroke(); };
      pen.world(ctx);
      ring(1, 4.5, 'rgba(16,24,38,0.45)');
      ring(Math.min(1, left / q.life), 2.6, left < 4 && (time * 4) % 1 < 0.45 ? '#ff5a5f' : '#ffc64a');
    }
    if (sh.img) pen.put(ctx, sh, sh.id(frame), q.x, y, false, K);
    if (!hs.img) return;
    const kick = Math.max(0, 1 - (time - q.fired) / 0.13), back = kick * kick * 4, c = Math.cos(q.aim), s = Math.sin(q.aim), d = dir32(q.aim);
    if (kick > 0) this._light(q.x + c * 22, y - TURRET_PIVOT + s * 22, 80, '#ffc46b', 0.9 * kick);
    pen.spin(ctx, hs, hs.id(`1/${row32(d)}`), q.x - c * back, y - TURRET_PIVOT * K - s * back, flip32(d), wrapA(q.aim - angle32(d)), 0, -8, K);
  }

  /** A Tank's shield: a bubble of light around them, brighter where something hits it. */
  _dome(ctx, p, time) {
    p._domeT ??= time;
    const t = Math.min(1, (time - p._domeT) / 0.22), R = 37 * (t < 1 ? 1.25 - 0.25 * t : 1 + 0.02 * Math.sin(time * 6)), x = p.x, y = p.y - 16, hot = p.hurt > 0 ? 0.35 : 0;
    this.pen.world(ctx);
    if (p.covers) { // friends in here are safer, too
      ctx.globalAlpha = 0.16 * t; ctx.fillStyle = '#4aa3ff'; ctx.beginPath(); ctx.arc(x, p.y, COVER * t, 0, TAU); ctx.fill();
      ctx.globalAlpha = 0.7 * t; ctx.strokeStyle = '#a8d8ff'; ctx.lineWidth = 2; ctx.setLineDash([12, 9]); ctx.lineDashOffset = -time * 22; ctx.stroke();
      ctx.setLineDash([]); ctx.globalAlpha = 1;
    }
    this._glow(ctx, x, y, R * 1.5, '#2f8fff', 0.4 + hot);
    const g = ctx.createRadialGradient(x, y, R * 0.35, x, y, R);
    g.addColorStop(0, `rgba(150,210,255,${0.05 + hot})`); g.addColorStop(0.75, `rgba(96,178,255,${0.2 + hot})`); g.addColorStop(1, 'rgba(150,215,255,0.62)');
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, R, 0, TAU); ctx.fill();
    ctx.lineCap = 'round';
    ctx.strokeStyle = 'rgba(28,92,180,0.75)'; ctx.lineWidth = 3.6; ctx.stroke();
    ctx.strokeStyle = '#d6efff'; ctx.lineWidth = 1.7; ctx.stroke();
    ctx.strokeStyle = 'rgba(214,239,255,0.42)'; ctx.lineWidth = 1.4; // rings running around it
    for (let i = 0; i < 2; i++) { const w = Math.cos(time * 1.7 + i * 1.57); ctx.beginPath(); ctx.ellipse(x, y, R * Math.abs(w), R, 0, 0, TAU); ctx.stroke(); }
    ctx.strokeStyle = 'rgba(255,255,255,0.92)'; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(x, y, R - 5.5, -2.62, -1.95); ctx.stroke(); // the shine on it
    this._light(x, y, 150, '#8fd0ff', 0.8);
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
    this._nameFont = null;
    if (m?.bx !== null && m?.bx !== undefined && (m.b === 'planted' || m.b === 'dropped')) {
      const x = m.bx, y = m.by, blink = m.b === 'planted' && (time * (m.t < 10 ? 4 : 1.5)) % 1 < 0.5, sh = this.assets.sheet('fx_obj');
      if (m.b === 'planted') this._light(x, y, 90, '#ff5a5f', blink ? 0.9 : 0.35);
      ctx.globalAlpha = SHADE; this._blob(ctx, this.pen, x + 1, y + 3, 17, 13, 0); ctx.globalAlpha = 1;
      this.pen.put(ctx, sh, sh.at('c4', 0, 0), x, y);
      this.pen.world(ctx);
      if (blink) this._glow(ctx, x, y - 8, 18, '#ff3b3b', 0.95);
    }
  }

  // ---- people --------------------------------------------------------------------------------------------------
  /** Hit blinks and dash afterimages need a tinted copy, made before the scene is drawn. */
  _poseHuman(p, isLocal, time) {
    p._gh = null;
    if (p._driver) return;
    const riding = p.vehicle && p.state === 0, flash = p.hurt > 0 && ((p.hurt * 28) | 0) % 2 === 0;
    if (p.dashing && !riding && p.state === 0) p._gh = this.ghosts.shot((pen, g) => drawPerson(pen, g, this.assets, p, p.x, p.y), p.x, p.y, 45, 70, 28, Math.min(2, this.pen.k), 'rgba(96,214,255,0.62)');
    else if (flash && !p._crew?.[1]) {
      const wide = riding ? 60 : 47;
      p._gh = this.ghosts.shot((pen, g) => (riding ? drawVehicle(pen, g, this.assets, p.vehicle, p._crew, p.x, p.y, time) : drawPerson(pen, g, this.assets, p, p.x, p.y, { pose: p.state === 1 ? 'down' : 'stand' })), p.x, p.y, wide, 72, riding ? 50 : 28, Math.min(2, this.pen.k), '#ffffff');
    }
  }

  /**
   * A ring on the ground: a bright one around yourself, with a small arrow the way you aim (and a blue arc while the dash recharges),
   * a red one around whoever is against you, and a thin one in the colour of their shirt around everybody else.
   */
  _ring(ctx, p, isLocal, time, downed) {
    const riding = p.vehicle && !downed, R = riding ? (p.vehicle === 2 ? 46 : 34) : isLocal ? 21 + Math.sin(time * 4) * 0.7 : 19, y = p.y + 1;
    const line = (w, color, to = TAU) => { ctx.lineWidth = w; ctx.strokeStyle = color; ctx.beginPath(); ctx.ellipse(p.x, y, R, R * SEEN_DEPTH, 0, -Math.PI / 2, to - Math.PI / 2); ctx.stroke(); };
    if (!isLocal) {
      if (downed) return; // (theirs is red and pulses already)
      if (this._foe?.(p)) { line(4.4, 'rgba(70,8,14,0.35)'); line(2.4, '#ff4a44'); } else { ctx.globalAlpha = this._teams ? 0.8 : 0.6; line(2, this._teams ? '#5cc8ff' : p.human ? '#9be8ff' : p.color); ctx.globalAlpha = 1; } // (a red shirt must not look like an enemy)
      return;
    }
    line(4.6, 'rgba(18,34,54,0.4)'); // (white on snow needs an edge)
    ctx.fillStyle = 'rgba(255,255,255,0.15)'; ctx.fill();
    line(2.4, 'rgba(255,255,255,0.95)');
    if (downed) return;
    if (p.dashCharge < 1) line(3, 'rgba(123,232,255,0.95)', TAU * p.dashCharge);
    if (riding) return;
    const c = Math.cos(p.aim), s = Math.sin(p.aim), r = R / Math.hypot(c, s / SEEN_DEPTH) + 4, at = (f, w) => [p.x + c * (r + f) - s * w, y + s * (r + f) + c * w];
    ctx.beginPath(); ctx.moveTo(...at(0, 5)); ctx.lineTo(...at(8, 0)); ctx.lineTo(...at(0, -5)); ctx.closePath();
    ctx.lineWidth = 2.4; ctx.lineJoin = 'round'; ctx.strokeStyle = 'rgba(18,34,54,0.55)'; ctx.stroke();
    ctx.fillStyle = '#ffffff'; ctx.fill();
  }

  _player(ctx, p, isLocal, time, scale) {
    if (p.state === 3 || p.state === 2) return; // eliminated, or dead and waiting to respawn
    if (p._driver) return; // drawn with the vehicle
    const downed = p.state === 1, pen = this.pen, art = this.assets;
    pen.world(ctx);
    if (this.showNames) this._ring(ctx, p, isLocal, time, downed);
    if (downed) { // pulsing red ring and revive progress
      ctx.strokeStyle = `rgba(255,70,70,${0.65 + Math.sin(time * 6) * 0.3})`; ctx.lineWidth = 3 / scale;
      ctx.beginPath(); ctx.ellipse(p.x, p.y, 27, 27 * SEEN_DEPTH, 0, 0, TAU); ctx.stroke();
      if (p.revive > 0) { ctx.strokeStyle = '#7bd957'; ctx.lineWidth = 5 / scale; ctx.beginPath(); ctx.ellipse(p.x, p.y, 33, 33 * SEEN_DEPTH, 0, -Math.PI / 2, -Math.PI / 2 + TAU * p.revive); ctx.stroke(); }
    }
    if (p.rage) { // a Soldier in a rage glows like hot iron
      const k = 0.5 + 0.5 * Math.sin(time * 13);
      this._glow(ctx, p.x, p.y - 10, 45 + k * 7, '#ff2f1a', 0.62 + 0.25 * k);
      this._light(p.x, p.y - 10, 150, '#ff6a3a', 0.8);
    }
    if (p.zombie) { ctx.fillStyle = 'rgba(120,220,70,0.26)'; ctx.beginPath(); ctx.ellipse(p.x, p.y, 29, 29 * SEEN_DEPTH, 0, 0, TAU); ctx.fill(); }
    if (p.kick > 0.3) this._light(p.x + Math.cos(p.aim) * 31, p.y - LIFT + Math.sin(p.aim) * 31, 90, '#ffc46b', p.kick * 0.9);
    else if (!isLocal) this._light(p.x, p.y - 12, 95, '#ffe9bd', 0.55);
    if (p.dashing && p._gh) { // dash: cyan afterimages trail behind
      const ca = Math.cos(p.dashA), sa = Math.sin(p.dashA);
      for (let i = 3; i >= 1; i--) { ctx.globalAlpha = 0.62 - i * 0.15; pen.cell(ctx, p._gh, p.x - ca * i * 15, p.y - sa * i * 15); }
      ctx.globalAlpha = 1;
    }
    if (p.vehicle && !downed) {
      const c = Math.cos(p.aim), s = Math.sin(p.aim);
      this._light(p.x + c * 90, p.y + s * 90, 130, '#fff1c9', 0.75); // headlights
      if (this._night > 0.15 && this.quality !== 'low') this._cone(ctx, p.x + c * 20, p.y + s * 20, p.aim, 190, 130, '#ffe9b0', 0.34 * this._night);
      if (p._crew) drawVehicle(pen, ctx, art, p.vehicle, p._crew, p.x, p.y, time);
    } else {
      const d = dir16(p.aim, p._d ?? -1), back = row16(d) > 4; // the bomb is on their back: in front of them when they face away
      if (p.bomb && !back) this._pack(ctx, p, d, time);
      drawPerson(pen, ctx, art, p, p.x, p.y, { pose: downed ? 'down' : 'stand', time, move: p.move });
      if (p.bomb && back) this._pack(ctx, p, d, time);
    }
    if (!p.dashing && p._gh) { ctx.globalAlpha = 0.75; pen.cell(ctx, p._gh, p.x, p.y); ctx.globalAlpha = 1; }
    if (!p.vehicle && !downed && this.quality !== 'low') this._wading(ctx, p.x, p.y, 15, time);
    if (p.hot) this._aflame(ctx, p, time);
    if (p.cold) { // chilled: frost glitters around the legs
      pen.world(ctx);
      this._glow(ctx, p.x, p.y - 10, 23, '#7fd6ff', 0.6);
      ctx.fillStyle = '#eefaff';
      for (let i = 0; i < 5; i++) { const a = time * 1.4 + i * 1.26, k = 1.2 + Math.sin(time * 9 + i * 2) * 0.9; if (k > 0.4) ctx.fillRect(p.x + Math.cos(a) * 16 - k, p.y - 4 + Math.sin(a) * 8 - k, k * 2, k * 2); }
    }
    if (p.shield && !downed) this._dome(ctx, p, time); else p._domeT = undefined;
    if (p.infected && !p.zombie) { // green bubbles rising over an infected player
      const sh = art.sheet('fx_small');
      for (let i = 0; i < 3; i++) { const k = (time * 0.8 + i / 3) % 1; pen.put(ctx, sh, sh.at('acid', 0, Math.floor(time * 10) + i), p.x - 11 + i * 11, p.y - 31 - k * 22, false, 0.55 * (1 - k) + 0.14); }
    }
  }

  /** Somebody is on fire: flames at the feet, on the back and over a shoulder. */
  _aflame(ctx, p, time) {
    const sh = this.assets.sheet('fx_small'), pen = this.pen, f = Math.floor(time * 13);
    for (const [x, y, s, flip, n] of [[-8, 2, 0.48, false, 0], [10, 4, 0.43, true, 3], [1, -18, 0.53, false, 5]]) pen.put(ctx, sh, sh.at('fire', 0, (f + n) & 7), p.x + x, p.y + y, flip, s);
    pen.world(ctx);
    if (this.quality !== 'low') this._glow(ctx, p.x, p.y - 14, 36 + Math.sin(time * 17) * 3, '#ff7a1a', 0.32);
    this._light(p.x, p.y - 10, 130, '#ff9a3a', 0.85);
  }

  /** A pet, with whatever it is bringing back: in the dog's mouth, or hanging under the drone. */
  _pet(ctx, q) {
    const it = q.has, s = Math.sin(q.aim), y = q.y - q.z;
    q.has = null;
    const carry = () => { this.pen.world(ctx); if (q.dog) this.assets.icon(ctx, DROPS[it.d].icon, q.x + Math.cos(q.aim) * 13, y - 11 + s * 7, 13); else this.assets.icon(ctx, DROPS[it.d].icon, q.x, y - HOVER + 13, 15); };
    if (it && q.dog && s < -0.2) carry();
    drawPet(this.pen, ctx, this.assets, q, q.x, y);
    if (it && !(q.dog && s < -0.2)) carry();
  }

  /** Loot on the ground: it hops out, bobs, and blinks before it is gone. */
  _loot(ctx, d, time) {
    const age = time - d.born, left = d.until - time, pop = Math.min(1, age * 5), hop = age < 0.45 ? Math.sin((age / 0.45) * Math.PI) * 16 : 0, y = d.y - 9 - hop - Math.sin(time * 3.2 + d.id) * 1.6;
    if (left < 0) return;
    this.pen.world(ctx);
    if (this.quality !== 'low') this._glow(ctx, d.x, y, 21, '#fff0b8', 0.42 + Math.sin(time * 4 + d.id) * 0.1);
    ctx.globalAlpha = left < 5 ? 0.45 + 0.55 * Math.abs(Math.sin(left * 5)) : 1;
    this.assets.icon(ctx, DROPS[d.d].icon, d.x, y, 21 * pop);
    ctx.globalAlpha = 1;
  }

  _pack(ctx, p, d, time) {
    const sh = this.assets.sheet('fx_obj'), q = bodyPoint((d * Math.PI) / 8, 0, -9.5 * BIG, 15 * BIG), x = p.x + q.x, y = p.y + q.y;
    this.pen.put(ctx, sh, sh.at('pack', row16(d), 0), x, y, flip16(d), BIG);
    if ((time * 2) % 1 < 0.5) { this.pen.world(ctx); this._glow(ctx, x, y - 2, 10, '#ff3b3b', 0.9); }
  }

  /** Names, health of survivors, speech bubbles and dizzy stars: over everybody's heads, also in a crowd. */
  _overhead(ctx, p, time, scale) {
    if (p.state === 3 || p.state === 2) return;
    const downed = p.state === 1, head = p.y - (p.vehicle || p._driver ? 55 : downed ? 40 : Math.max(49, headTop(this.assets, p) + 2)); // above the tallest hat, too
    p._up = p.y - head; // (what rises over a head starts above the name)
    this.pen.world(ctx);
    if (this.showNames && !p.seated) { // a passenger's name would sit on the driver's
      const fs = 13 / scale; // constant on-screen size regardless of zoom
      const f = `${Math.round(fs * 4) / 4}px ${NAME_FONT}`;
      if (f !== this._nameFont || ctx.font !== this._nameFontSet) { ctx.font = f; this._nameFont = f; this._nameFontSet = ctx.font; }
      ctx.textAlign = 'center';
      ctx.lineWidth = 3.5 / scale; ctx.strokeStyle = 'rgba(29,43,58,0.9)'; ctx.lineJoin = 'round';
      const who = p.tag ? `[${p.tag}] ${p.name}` : p.name;
      const base = p.human || p.bot ? p.name : p.lv ? `Lv ${p.lv} · ${who}` : who;
      const label = p.connected ? base : `${base} (offline)`, ny = head - (p.human && p.hpPct < 100 ? 9 : 2) / scale;
      const cls = p.zombie ? null : CLASSES[p.cls], mark = p.bot ? 'bot' : p.champ ? 'crown' : null, color = p.connected && p.nm && p.nm !== 'none', w = cls || mark || color || p === this._me ? ctx.measureText(label).width : 0;
      if (p === this._me) this._nameHalf = w / 2 + (!!cls + !!mark) * (18.4 / scale);
      ctx.strokeText(label, p.x, ny);
      ctx.fillStyle = p.human ? (p.state === 0 && p.stranded ? '#ffd34d' : '#9be8ff') : p.connected ? '#fff' : '#ff9a9a';
      if (color) { // the level in white, the name in the colours they chose
        const lv = label.slice(0, label.length - who.length), x = p.x - w / 2, at = lv ? ctx.measureText(lv).width : 0;
        ctx.textAlign = 'left';
        if (lv) ctx.fillText(lv, x, ny);
        writeName(ctx, who, x + at, ny, w - at, fs, p.nm, time);
        ctx.textAlign = 'center';
      } else ctx.fillText(label, p.x, ny);
      if (cls || mark) { // in front of the name: what they are good at, and who they are
        const s = 17 / scale;
        let x = p.x - w / 2 - s * 0.62;
        if (cls) { this.assets.icon(ctx, cls.icon, x, ny - fs * 0.34, s); x -= s * 1.08; }
        if (mark) this.assets.icon(ctx, mark, x, ny - fs * 0.34, s);
      }
    }
    if (p.human && p.hpPct < 100) this._bar(ctx, p.x, head - 1, 26, p.hpPct / 100, '#7be8ff');
    if (downed) for (let i = 0; i < 3; i++) { const a = time * 3 + (i * TAU) / 3; this.assets.icon(ctx, 'star', p.x + Math.cos(a) * 15, p.y - 34 + Math.sin(a) * 6, 10); }
    if (p.chat && p.chat.until > time) this._bubble(ctx, p, time, scale, head);
  }

  /** Quick-chat speech bubble above a player (screen-sized text; emojis are drawn bigger). */
  _bubble(ctx, p, time, scale, head) {
    const { until, emoji } = p.chat, dur = p.chat.dur ?? 3.2;
    const text = p.chat.text.length > 36 ? `${p.chat.text.slice(0, 34)}…` : p.chat.text;
    const left = until - time, pop = Math.min(1, (dur - left) * 8), fade = Math.min(1, left * 3);
    const fs = (emoji ? 22 : 13) / scale * (0.7 + 0.3 * pop);
    ctx.font = `${Math.round(fs * 4) / 4}px ${NAME_FONT}`;
    ctx.textAlign = 'center';
    const w = ctx.measureText(text).width + 14 / scale, h = fs + 10 / scale;
    const bx = p.x, by = head - (this.showNames ? 20 / scale : 2 / scale) - 6 / scale - h / 2; // the tail ends just above the name tag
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
  }
}

function bySortY(a, b) { return a.sortY - b.sortY; }
function wrap(v, m) { return ((v % m) + m) % m; }
function wrapA(a) { return a - Math.round(a / TAU) * TAU; }
/** Seconds since a building appeared (long ago for those that were already there). */
function time0(b, time) { return b.born >= 0 ? time - b.born : 9; }
function hashId(id) { let h = 7; const t = String(id); for (let i = 0; i < t.length; i++) h = (h * 31 + t.charCodeAt(i)) % 9973; return h; }

