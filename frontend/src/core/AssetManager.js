import { TILE_SIZE, ZOMBIES, ZOMBIE_BY_ID } from '@zd/shared';
import { paintZombie, zombieHalf, paintSplat } from './art/characters.js';
import { paintBuilding, paintTurretHead, paintCrystal, MARGIN, BELOW } from './art/buildings.js';
import { paintTrunk, paintCanopy, paintRock, paintBush, paintCrate, paintNest, paintHouse, paintRuin, paintWreck, paintFence, paintHouseBase, paintHouseRoof, TREE_LOOKS } from './art/nature.js';

/**
 * GENERATED ART PIPELINE.
 * Every sprite is painted with Canvas 2D (the painters live in ./art/) into an offscreen canvas,
 * supersampled for crisp edges, either at start-up or the first time it is needed. There are no
 * image files, so there can be no broken asset paths. Every sprite is requested through this
 * class by name, so swapping one for a hand-drawn PNG/SVG later only touches this file.
 */
const SS = 2; // supersampling factor
const CHAR_SS = 2.5; // characters get a little more, they are what you look at most

function make(w, h, draw, ss = SS) {
  const c = document.createElement('canvas');
  c.width = Math.ceil(w * ss);
  c.height = Math.ceil(h * ss);
  const g = c.getContext('2d');
  g.scale(ss, ss);
  g.lineJoin = 'round';
  g.lineCap = 'round';
  draw(g, w, h);
  return c;
}
const INK = '#1d2b3a';

function blob(g, cx, cy, r, fill, stroke = INK, lw = 2) {
  g.beginPath();
  g.arc(cx, cy, r, 0, Math.PI * 2);
  g.fillStyle = fill;
  g.fill();
  if (stroke) { g.lineWidth = lw; g.strokeStyle = stroke; g.stroke(); }
}

export class AssetManager {
  constructor() {
    this.sprites = new Map();
    this._build();
  }

  /**
   * Zombie sprite for (type index, look, walk frame), painted on first use and cached.
   * Faces +x and is anchored on the zombie's centre.
   */
  zombie(typeIdx, look, frame) {
    const key = `Z${typeIdx}_${look}_${frame}`;
    let s = this.sprites.get(key);
    if (!s) {
      const type = ZOMBIE_BY_ID[typeIdx] ?? 'walker', H = zombieHalf(ZOMBIES[type].radius);
      s = { canvas: make(H * 2, H * 2, (g) => { g.translate(H, H); paintZombie(g, type, look, frame); }, CHAR_SS), w: H * 2, h: H * 2, ax: H, ay: H };
      this.sprites.set(key, s);
    }
    return s;
  }

  /** A flat-colour silhouette of a sprite (hit flash, fuse blink, boss wind-up), cached per colour. */
  tint(sprite, color) {
    sprite.tints ??= new Map();
    let c = sprite.tints.get(color);
    if (!c) {
      c = document.createElement('canvas');
      c.width = sprite.canvas.width; c.height = sprite.canvas.height;
      const g = c.getContext('2d');
      g.drawImage(sprite.canvas, 0, 0);
      g.globalCompositeOperation = 'source-in';
      g.fillStyle = color; g.fillRect(0, 0, c.width, c.height);
      sprite.tints.set(color, c);
    }
    return c;
  }

  /** Goo splat decal (48×48 world units, centred). */
  splat(color, shape) {
    const key = `S${color}_${shape}`;
    let s = this.sprites.get(key);
    if (!s) s = this._add(key, 48, 48, 24, 24, (g) => paintSplat(g, color, shape, 48));
    return s;
  }

  /** @returns {{canvas:HTMLCanvasElement,w:number,h:number,ax:number,ay:number}} */
  get(key) { return this.sprites.get(key); }

  _add(key, w, h, ax, ay, draw) {
    const s = { canvas: make(w, h, draw), w, h, ax, ay };
    this.sprites.set(key, s);
    return s;
  }

  /**
   * Player-built structures, cached per (type, level, size, open, join mask). `ax`/`ay` are the
   * offset of the footprint's top-left corner inside the sprite.
   */
  getBuilding(type, level, w, h, open, mask = 0) {
    const key = `B_${type}_${level}_${w}x${h}_${open ? 1 : 0}_${mask}`;
    let s = this.sprites.get(key);
    if (!s) {
      const W = w * TILE_SIZE, H = h * TILE_SIZE;
      s = this._add(key, W + MARGIN * 2, H + MARGIN + BELOW, MARGIN, MARGIN, (g) => { g.translate(MARGIN, MARGIN); paintBuilding(g, type, level, W, H, open, mask); });
    }
    return s;
  }

  /** Rotating turret head (faces +x, centred). */
  turretHead(type, level) {
    const key = `TH_${type}_${level}`;
    let s = this.sprites.get(key);
    if (!s) s = this._add(key, 92, 92, 46, 46, (g) => { g.translate(46, 46); paintTurretHead(g, type, level); });
    return s;
  }

  /** Floor+walls and roof sprites of one walk-in house (cached per house). ax/ay = house top-left inside the sprite. */
  house(h, T) {
    const key = `H_${h.id}`;
    let s = this.sprites.get(key);
    if (!s) {
      const W = h.tw * T, H = h.th * T, M = 10;
      s = {
        base: this._add(`${key}_b`, W + M * 2, H + M * 2, M, M, (g) => { g.translate(M, M); paintHouseBase(g, h, T); }),
        roof: this._add(`${key}_r`, W + M * 2, H + M * 2, M, M, (g) => { g.translate(M, M); paintHouseRoof(g, h, T); }),
      };
      this.sprites.set(key, s);
    }
    return s;
  }

  /** Lazily creates sprites that depend on dimensions (buildings, ruins). */
  getSized(kind, variant, w, h) {
    const key = `${kind}${variant}_${w}x${h}`;
    let s = this.sprites.get(key);
    if (!s) {
      const draw = kind === 'house' ? paintHouse : kind === 'wreck' ? paintWreck : kind === 'fence' ? paintFence : paintRuin;
      s = this._add(key, w + 14, h + 18, 7 + w / 2, 6 + h / 2, (g) => draw(g, 7, 6, w, h, variant));
    }
    return s;
  }

  _build() {
    // A soft ground shadow, stretched under characters (cheaper than an ellipse path each frame).
    this._add('shadow', 64, 40, 32, 20, (g) => {
      g.setTransform(SS, 0, 0, SS * 0.625, 0, 0); // a circle squashed into an ellipse
      const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
      gr.addColorStop(0, 'rgba(0,0,0,0.34)'); gr.addColorStop(0.62, 'rgba(0,0,0,0.26)'); gr.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = gr; g.beginPath(); g.arc(32, 32, 32, 0, Math.PI * 2); g.fill();
    });

    this._add('crystal', 24, 30, 12, 16, (g) => { g.translate(12, 16); paintCrystal(g); });
    this._add('fan', 28, 28, 14, 14, (g) => { // generator fan blades
      g.translate(14, 14); g.fillStyle = '#9aa4b2'; g.strokeStyle = INK; g.lineWidth = 1.4;
      for (let i = 0; i < 3; i++) { g.rotate((Math.PI * 2) / 3); g.beginPath(); g.ellipse(6, 0, 6.5, 3, 0.35, 0, Math.PI * 2); g.fill(); g.stroke(); }
      blob(g, 0, 0, 3, '#5a6270', INK, 1.4);
    });
    // Soft additive glow, tinted per use by drawing it over a colour (used for lights at night and the core).
    this._add('glow', 64, 64, 32, 32, (g) => {
      const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
      gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.35, 'rgba(255,255,255,0.45)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
    });

    // Screen-edge vignette (stretched over the whole view) and a drifting cloud shadow.
    this._add('vignette', 128, 128, 0, 0, (g) => {
      const gr = g.createRadialGradient(64, 64, 30, 64, 64, 92);
      gr.addColorStop(0, 'rgba(8,12,28,0)'); gr.addColorStop(0.65, 'rgba(8,12,28,0.28)'); gr.addColorStop(1, 'rgba(8,12,28,0.7)');
      g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
    });
    this._add('cloud', 160, 100, 80, 50, (g) => {
      g.fillStyle = 'rgba(0,0,0,1)';
      for (const [x, y, r] of [[52, 52, 30], [84, 44, 36], [112, 56, 28], [72, 64, 26], [100, 66, 22]]) {
        const gr = g.createRadialGradient(x, y, 0, x, y, r);
        gr.addColorStop(0, 'rgba(0,0,0,0.55)'); gr.addColorStop(1, 'rgba(0,0,0,0)');
        g.fillStyle = gr; g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill();
      }
    });

    // Resource icons drawn next to floating numbers (instead of emoji, which render differently everywhere).
    const ICON_SS = 3;
    const icon = (name, draw) => { const sp = { canvas: make(16, 16, draw, ICON_SS), w: 16, h: 16, ax: 8, ay: 8 }; this.sprites.set(`icon_${name}`, sp); return sp; };
    this.icons = {
      gold: icon('gold', (g) => {
        blob(g, 8, 8.6, 6.6, '#e0a526', INK, 1.6);
        blob(g, 8, 8, 6.6, '#ffd34d', INK, 1.6);
        g.strokeStyle = '#e0a526'; g.lineWidth = 1.4; g.beginPath(); g.arc(8, 8, 4, 0, Math.PI * 2); g.stroke();
        g.fillStyle = '#fff6c4'; g.beginPath(); g.ellipse(6, 5.6, 1.6, 1, -0.6, 0, Math.PI * 2); g.fill();
      }),
      wood: icon('wood', (g) => {
        g.fillStyle = '#a8703a'; g.strokeStyle = INK; g.lineWidth = 1.5;
        g.beginPath(); g.roundRect(1.5, 5, 12, 7, 3); g.fill(); g.stroke();
        blob(g, 12, 8.5, 3.6, '#e8c48a', INK, 1.4);
        g.strokeStyle = '#a8703a'; g.lineWidth = 0.9; g.beginPath(); g.arc(12, 8.5, 1.8, 0, Math.PI * 2); g.stroke();
        g.strokeStyle = '#7a4d26'; g.lineWidth = 1; g.beginPath(); g.moveTo(3.5, 7.4); g.lineTo(8, 7.4); g.moveTo(4.5, 10); g.lineTo(9, 10); g.stroke();
      }),
      stone: icon('stone', (g) => {
        g.fillStyle = '#a3abb5'; g.strokeStyle = INK; g.lineWidth = 1.5;
        g.beginPath(); g.moveTo(2, 12); g.lineTo(3.5, 6); g.lineTo(8, 2.8); g.lineTo(13, 5); g.lineTo(14.5, 11); g.lineTo(11, 13.6); g.lineTo(4.5, 13.6); g.closePath(); g.fill(); g.stroke();
        g.fillStyle = '#d6dce2'; g.beginPath(); g.moveTo(5, 6.4); g.lineTo(8, 4.4); g.lineTo(11, 6); g.lineTo(8, 8.4); g.closePath(); g.fill();
      }),
      iron: icon('iron', (g) => {
        g.fillStyle = '#5d6b86'; g.strokeStyle = INK; g.lineWidth = 1.5;
        g.beginPath(); g.moveTo(2, 12); g.lineTo(3.5, 6); g.lineTo(8, 2.8); g.lineTo(13, 5); g.lineTo(14.5, 11); g.lineTo(11, 13.6); g.lineTo(4.5, 13.6); g.closePath(); g.fill(); g.stroke();
        blob(g, 6.5, 8, 2, '#ff9d4d', INK, 1); blob(g, 10.5, 9.6, 1.6, '#ff9d4d', INK, 1); blob(g, 10, 5.8, 1.2, '#ffb87a', null);
      }),
    };

    // ---- natural objects ---------------------------------------------------
    // Trees are a trunk plus a separate canopy, so the canopy can sway and fade when you walk behind it.
    this._add('trunk', 76, 44, 34, 34, (g) => paintTrunk(g, 34, 34));
    for (const kind of Object.keys(TREE_LOOKS)) {
      TREE_LOOKS[kind].forEach((_, look) => this._add(`canopy_${kind}${look}`, 64, 64, 32, 32, (g) => paintCanopy(g, 32, 32, kind, look)));
    }
    for (let v = 0; v < 3; v++) {
      this._add(`rock${v}`, 60, 48, 28, 26, (g) => paintRock(g, 28, 24, v, false));
      this._add(`iron${v}`, 60, 48, 28, 26, (g) => paintRock(g, 28, 24, v, true));
      this._add(`gold${v}`, 60, 48, 28, 26, (g) => paintRock(g, 28, 24, v, 'gold'));
      this._add(`crate${v}`, 34, 34, 17, 17, (g) => paintCrate(g, 17, 17, v));
      this._add(`bush${v}`, 46, 38, 22, 20, (g) => paintBush(g, 22, 20, v));
    }
    this._add('nest', 100, 84, 50, 44, (g) => paintNest(g, 50, 44));
  }
}
