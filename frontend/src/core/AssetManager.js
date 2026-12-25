import { BUILDINGS, ZOMBIE_BY_ID } from '@zd/shared';
import iconsUrl from '../assets/art/icons.webp?url';
import iconMap from '../assets/art/icons.json';
import { SheetBank } from './art/sheets.js';
import { Dye, flatInk, rgb } from './art/dye.js';
import { heliSheet } from './art/heli.js';
import { LOOKS, TURRET_PIVOT } from './art/looks.js';
import { worldSheets } from './art/worlds.js';
import { softShapes } from './fx/soft.js';

/**
 * Everything the renderer draws with: the baked spritesheets (loaded on demand, see art/sheets.js),
 * recoloured copies of them (art/dye.js) and a few soft gradients that are quicker to paint than to
 * download. There is one instance for the whole app, so the menu and the match share what is loaded.
 */

function canvas(w, h, draw, opts) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  draw(c.getContext('2d', opts), w, h);
  return c;
}

const ALWAYS = ['fx_small', 'fx_goo', 'fx_ground', 'fx_boom', 'fx_obj', 'fx_hurt', 'fx_smoke', 'fx_bits', 'p_legs', 'p_head', 'p_u_misc'];

export class AssetManager {
  constructor() {
    this.bank = new SheetBank();
    this.dye = new Dye();
    this.tints = new Map();
    this.soft = { // gradients
      // round shadow under a character: dense in the middle, soft at the rim
      shadow: canvas(64, 64, (g) => {
        const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
        gr.addColorStop(0, 'rgba(10,24,40,1)'); gr.addColorStop(0.5, 'rgba(10,24,40,0.9)'); gr.addColorStop(0.8, 'rgba(10,24,40,0.4)'); gr.addColorStop(1, 'rgba(10,24,40,0)');
        g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
      }),
      // light pool: falls off like light does
      glow: canvas(128, 128, (g) => {
        const gr = g.createRadialGradient(64, 64, 0, 64, 64, 64);
        for (let i = 0; i <= 10; i++) { const t = i / 10; gr.addColorStop(t, `rgba(255,255,255,${((1 - t) ** 2 * (1 + t * 0.6)).toFixed(3)})`); }
        g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
      }),
      // screen edges, stretched over the whole view
      vignette: canvas(128, 128, (g) => {
        const gr = g.createRadialGradient(64, 60, 34, 64, 64, 92);
        gr.addColorStop(0, 'rgba(8,12,34,0)'); gr.addColorStop(0.6, 'rgba(8,12,34,0.2)'); gr.addColorStop(1, 'rgba(8,12,34,0.62)');
        g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
      }),
      cloud: canvas(200, 128, (g) => {
        for (const [x, y, r] of [[62, 66, 40], [104, 54, 48], [142, 70, 38], [88, 84, 36], [126, 86, 30], [40, 74, 26]]) {
          const gr = g.createRadialGradient(x, y, 0, x, y, r);
          gr.addColorStop(0, 'rgba(10,24,40,0.5)'); gr.addColorStop(0.5, 'rgba(10,24,40,0.32)'); gr.addColorStop(1, 'rgba(10,24,40,0)');
          g.fillStyle = gr; g.fillRect(0, 0, 200, 128);
        }
      }),
      ...softShapes(canvas), // light beams, rays, sparkles, fog …
    };
    this.flat = flatInk;
    this.iconMap = iconMap;
    this.iconImg = new Image();
    this.iconImg.src = iconsUrl;
  }

  /** A soft gradient in some colour. */
  tint(name, color) {
    const key = name + color;
    let c = this.tints.get(key);
    if (!c) {
      const s = this.soft[name];
      c = canvas(s.width, s.height, (g) => { g.drawImage(s, 0, 0); g.globalCompositeOperation = 'source-in'; g.fillStyle = color; g.fillRect(0, 0, s.width, s.height); });
      this.tints.set(key, c);
    }
    return c;
  }

  /** A tracer: white-hot at the tip, `color` around it, fading out towards the tail (64×12, flying right). */
  streak(color) {
    const key = `streak${color}`;
    let c = this.tints.get(key);
    if (!c) {
      const lay = (g, col, h) => { const gr = g.createLinearGradient(0, 0, 64, 0); gr.addColorStop(0, `${col}00`); gr.addColorStop(0.75, `${col}cc`); gr.addColorStop(1, col); g.fillStyle = gr; g.beginPath(); g.moveTo(0, 6); g.quadraticCurveTo(50, 6 - h, 61, 6 - h * 0.8); g.quadraticCurveTo(66, 6, 61, 6 + h * 0.8); g.quadraticCurveTo(50, 6 + h, 0, 6); g.fill(); };
      c = canvas(64, 12, (g) => { lay(g, color, 5.6); lay(g, '#ffffff', 2.5); });
      this.tints.set(key, c);
    }
    return c;
  }

  /** A glowing crumb: a small halo in this colour around a white-hot dot (32×32). */
  ember(color) {
    const key = `ember${color}`;
    let c = this.tints.get(key);
    if (!c) {
      c = canvas(32, 32, (g) => { g.drawImage(this.tint('glow', color), 0, 0, 32, 32); g.fillStyle = '#fff3c4'; g.beginPath(); g.arc(16, 16, 3, 0, 7); g.fill(); });
      this.tints.set(key, c);
    }
    return c;
  }

  /** A drop of something thick in this colour: dark rim, a highlight (24×24, radius 10). */
  blob(color) {
    const key = `blob${color}`;
    let c = this.tints.get(key);
    if (!c) {
      const [r, g, b] = rgb(color), mix = (k, w) => `rgb(${[r, g, b].map((v) => Math.round(v * k + 255 * w)).join(',')})`;
      c = canvas(24, 24, (x) => {
        for (const [col, dx, dy, q] of [[mix(0.32, 0), 0, 0, 11.4], [mix(0.72, 0), 0, 0, 9.2], [color, -0.8, -1, 7.6], [mix(0.7, 0.3), -2.4, -2.8, 3.6], ['#ffffff', -3.2, -3.8, 1.6]]) { x.fillStyle = col; x.beginPath(); x.arc(12 + dx, 12 + dy, q, 0, 7); x.fill(); }
      });
      this.tints.set(key, c);
    }
    return c;
  }

  sheet(name, priority = 0) { return this.bank.get(name, priority); }

  /** The sheet of a creature. Until its own look is there, another look of the same kind (or a walker) stands in. */
  creature(type, look) {
    const sh = this.bank.get(`z_${type}_${look}`);
    if (sh.img !== null) return sh;
    for (let i = 0; i < (LOOKS[type]?.looks ?? 0); i++) { const o = this.bank.sheets.get(`z_${type}_${i}`); if (o?.img) return o; }
    if (type !== 'boss') for (let i = 0; i < 4; i++) { const o = this.bank.sheets.get(`z_walker_${i}`); if (o?.img) return o; }
    return sh;
  }

  /** Upper body holding a weapon (`armor`: with a vest over the shirt). Falls back to what is loaded. */
  upper(weapon, armor) {
    const plain = `p_u_${weapon}`;
    if (armor) { const sh = this.bank.get(`${plain}_a`); if (sh.img !== null) return sh; }
    return this.bank.get(plain);
  }

  /** Draw a UI icon (see ui/icons.js) at (x, y), centred. */
  icon(ctx, name, x, y, size) {
    const m = this.iconMap, i = m.names.indexOf(name), img = this.iconImg;
    if (i < 0 || !img.complete || !img.naturalWidth) return;
    const c = img.naturalWidth / m.cols;
    ctx.drawImage(img, (i % m.cols) * c, Math.floor(i / m.cols) * c, c, c, x - size / 2, y - size / 2, size, size);
  }

  /** What every match needs, whatever happens in it: the world it is in first of all. */
  essentials(mode = 'coop', theme = 'forest') {
    const l = [...worldSheets(theme, { arena: mode === 'bomb' }), ...ALWAYS, 'p_hats', 'p_u_pistol', 'p_u_bat'];
    if (mode === 'bomb') l.push('w_fence', 'p_u_assault_rifle');
    else {
      l.push('b_struct', 'z_walker_0', 'z_walker_1', 'z_walker_2', 'z_walker_3', 'z_runner_0', 'z_runner_1', 'z_runner_2');
      l.push('b_walls', 'b_gates', 'b_head_basic_turret');
    }
    return l;
  }

  /** Sheets for creatures that are on their way (type indices), so they are there when they show up. */
  expect(typeIdx) {
    const type = ZOMBIE_BY_ID[typeIdx];
    if (!type || type === 'boss') return;
    for (let i = 0; i < LOOKS[type].looks; i++) this.bank.get(`z_${type}_${i}`, 3);
  }

  expectBoss(variant) { this.bank.get(`z_boss_${variant}`, 2); }

  /** Seldom-needed things, fetched when nothing else is waiting. (`map`: of a match, not in the menu.) */
  extras(map = null) {
    return [...(map?.heli ? ['w_gas', 'w_pad', heliSheet(map.landing)] : []), 'b_head_machine_gun_turret', 'b_head_sniper_turret', 'b_head_flame_turret', 'fx_rubble', 'fx_splash', 'fx_ice', 'p_u_axe', 'p_u_pickaxe', 'p_u_shotgun', 'p_u_smg', 'p_u_assault_rifle', 'v_car', 'v_motorcycle', 'fx_trail', 'e_key', 'p_mood'];
  }

  /** The sprite of a structure: [sheet, frame name]. */
  building(type, lv, open = false, mask = 0, vertical = false) {
    if (type.endsWith('_wall')) return ['b_walls', `${type}/${lv}/${(mask & 8 ? 1 : 0) | (mask & 2 ? 2 : 0)}`];
    if (type.endsWith('_gate')) return ['b_gates', `${type}/${lv}/${vertical ? 'v' : 'h'}${open ? 1 : 0}`];
    return ['b_struct', type === 'core' ? 'core/1' : `${type}/${lv}`];
  }

  /**
   * A picture of a structure for the build menu, as a data URL (null while its sheets are loading).
   * Turrets are shown with their head on, the core with its crystal.
   */
  thumb(type, size = 128, lv = 1) {
    const [name, frame] = this.building(type, lv), sh = this.sheet(name), head = BUILDINGS[type].turret ? this.sheet(`b_head_${type}`) : null;
    if (!sh.ready || (head && !head.ready)) return null;
    const parts = [[sh, sh.id(frame), 0]];
    if (head) parts.push([head, head.id(`${lv}/3`), -TURRET_PIVOT]);
    if (type === 'generator') parts.push([sh, sh.id('fan'), 0, -8, -23.8]);
    let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
    const box = parts.map(([s, i, dy, ox = 0, oy = 0]) => {
      const f = s.f, o = i * 6, w = f[o + 2] / s.s, h = f[o + 3] / s.s, x = ox - f[o + 4] / 8 / s.s, y = oy + dy - f[o + 5] / 8 / s.s;
      x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x + w); y1 = Math.max(y1, y + h);
      return [s, o, x, y, w, h];
    });
    const k = (size - 6) / Math.max(x1 - x0, y1 - y0);
    const c = canvas(size, size, (g) => {
      g.imageSmoothingQuality = 'high';
      g.translate(size / 2 - ((x0 + x1) / 2) * k, size / 2 - ((y0 + y1) / 2) * k);
      g.scale(k, k);
      for (const [s, o, x, y, w, h] of box) g.drawImage(s.img, s.f[o], s.f[o + 1], s.f[o + 2], s.f[o + 3], x, y, w, h);
    });
    return c.toDataURL();
  }
}

let shared = null;
/** The one AssetManager of the app. */
export function getAssets() { return (shared ??= new AssetManager()); }
