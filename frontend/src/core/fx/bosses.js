import { gooColor, SEEN_DEPTH } from '../art/looks.js';

const TAU = Math.PI * 2;
const rnd = (a, b) => a + Math.random() * (b - a);

/** How each boss announces itself, by variant: sound and take, colour of its magic and of the light around it. */
export const BOSS = [
  { roar: ['roar', 0], color: '#b45cff', light: '#c48aff' }, // Plaguelord
  { roar: ['roar', 1], color: '#ff5a3c', light: '#ff9f8a' }, // Juggernaut
  { roar: ['roar', 2], color: '#7be04a', light: '#a8ff8a' }, // Spitter Queen
  { roar: ['roar_dig', 0], color: '#d8a45a', light: '#ffd9a0' }, // Gravedigger
  { roar: ['roar_fire', 0], color: '#ff8a2a', light: '#ff9a3a' }, // Inferno Titan
  { roar: ['roar_bone', 0], color: '#e8dfc4', light: '#fff0c8' }, // Bone Colossus
  { roar: ['roar_storm', 0], color: '#7be8ff', light: '#8fd6ff' }, // Storm Howler
];

const DIES_AT = 1.28; // seconds into its last roar it bursts (the sound does so too) …
const FALLS_AT = 1.95; // … and what is left hits the ground

/** What surrounds a boss while it lives, called about eight times a second while one is in view. */
export function bossAura(m, z, v) {
  const fx = m.fx, { x, y } = z, st = z.row[5], n = m.beat; // `beat` counts these calls
  if (st === 6 || fx.low) return;
  const hurt = z.row[4] < 30; // nearly beaten: it smokes and shakes
  if (hurt && n % 2) fx.smoke(x + rnd(-16, 16), y, { s: rnd(0.5, 0.75), z: rnd(26, 50), vz: 40, life: 1, a: 0.75 });
  switch (v) {
    case 0: // plague: bubbles rise from it, and it leaves a trail of filth
      for (let i = fx._n(1.6); i > 0; i--) fx.parts.add('bubble', x + rnd(-24, 24), y + rnd(-8, 8), { z: rnd(4, 50), vz: rnd(18, 40), sway: 14, c: i & 1 ? '#c98aff' : '#a6ff6a', s: rnd(1.8, 4.2), life: rnd(0.6, 1.2) });
      if (n % 7 === 0 && z._walks) fx.add('pool', x + rnd(-10, 10), y + rnd(-4, 8), 3.4, { r: rnd(13, 19), color: '#8d46c8', row: n & 1 });
      break;
    case 1: // steam out of its armour
      if (n % 3 === 0 || st === 4) fx.puff(x + rnd(-1, 1) * 22, y, { kind: 'snow', s: 0.5, z: rnd(48, 60), vz: 40, vx: rnd(-20, 20), life: 0.6, a: 0.5 });
      break;
    case 2: // drips
      fx.drops(x, y + 4, 1.4, '#8ee04a', { z: rnd(30, 52), v: 26, up: 20, s: 2.4 });
      if (n % 9 === 0) fx.add('pool', x + rnd(-14, 14), y + rnd(-4, 8), 3, { r: rnd(11, 17), color: '#7ed03e', row: n & 1 });
      break;
    case 3: // soil keeps falling off it
      fx.chips(x + rnd(-20, 20), y, 'dirt', 0.9, { z: rnd(20, 60), v: 16, up: 10, s: 0.8 });
      if (z._walks && n % 3 === 0) fx.puff(x + rnd(-16, 16), y + 4, { s: 0.6, z: 4, life: 0.7, a: 0.7 });
      break;
    case 4: // it burns
      fx.embers(x, y, 2.4, 26, { z: rnd(10, 60), up: 70, wait: 0.1, life: 1 });
      if (n % 3 === 0) fx.smoke(x + rnd(-12, 12), y, { s: rnd(0.5, 0.8), z: rnd(56, 70), vz: 44, life: 1.2, a: 0.7 });
      if (z._walks && n % 4 === 0) fx.parts.add('fire', x + rnd(-14, 14), y + rnd(-3, 9), { s: rnd(0.34, 0.5), life: 2.2, low: true, flip: (n & 4) > 0 });
      break;
    case 5: // the restless dead
      if (n % 4 === 0) fx.wisps(x, y, 1.4, '#efe6c8', { r: 24, up: 54 });
      break;
    default: // sparks jump across its fur
      if (n % 3 === 0) { const a = rnd(0, TAU), r = rnd(18, 34); fx.add('bolt', x + rnd(-10, 10), y - rnd(30, 62), 0.13, { x2: x + Math.cos(a) * r, y2: y - 24 + Math.sin(a) * r * 0.8, color: '#7be8ff', w: 0.55, arms: 0 }); }
      if (n % 2) fx.stars(x, y - 20, 1, '#bff3ff', { r: 30, up: 30, s: 6, life: 0.6 });
  }
}

/** A boss sets a foot down. */
export function bossStep(m, z, v) {
  const fx = m.fx, side = z._foot ? 1 : -1, x = z.x - Math.sin(z.aim) * side * 13, y = z.y + Math.cos(z.aim) * side * 9;
  m.a.at('boss_step', x, y, 0.9);
  m.shakeAt(x, y, 0.16);
  fx.dust(x, y, 16, { ttl: 0.55, from: 0.3, a: 0.8 });
  if (v === 4 && !fx.low) fx.add('coals', x, y, 1.6, { r: 20, color: '#ff6a1a' });
}

/** The first moment a boss comes into view. */
export function bossEnters(m, z, v) {
  const fx = m.fx, L = BOSS[v] ?? BOSS[1];
  fx.add('wave', z.x, z.y, 0.6, { r: 190, color: L.color });
  fx.dust(z.x, z.y, 74, { ttl: 1 });
  fx.add('lamp', z.x, z.y, 1, { r: 240, color: L.color, a: 0.7 });
  m.light(z.x, z.y, 320, L.light, 0.9);
  m.shakeAt(z.x, z.y, 0.55);
  m.a.at(L.roar[0], z.x, z.y, 0.9, { take: L.roar[1] });
}

/**
 * A boss dies slowly: it stands there roaring, things burst out of it, then it blows up and what is left
 * crashes to the ground. `z` is how we saw it last.
 */
export function bossDies(m, z, a) {
  const { g, fx, r } = m, v = (z.row[7] ?? 0) % BOSS.length, L = BOSS[v], color = gooColor('boss', v), x = z.x, y = z.y;
  const last = { ...z, dead: false, row: [...z.row], _agony: g.time };
  last.row[5] = 8; // a state only we know: see Renderer._poseZombie
  r.dying.push(last);
  m.a.at('boss_die', x, y);
  m.flash('#ffffff', 0.3);
  m.shakeAt(x, y, 0.6);
  fx.gore(x, y, color, { a, size: 1.7, power: 1.2, bones: 2, z: 30 });
  for (let k = 0; k < 5; k++) m.later(0.22 + k * 0.2, () => { // it comes apart
    const bx = x + rnd(-22, 22), by = y + rnd(-6, 6), z0 = rnd(16, 62);
    fx.gore(bx, by, color, { size: rnd(1, 1.5), power: 0.8, bones: 1, z: z0 });
    fx.add('pow', bx, by - z0, 0.11, { r: rnd(14, 24), color: L.color, n: 9 });
    m.shakeAt(x, y, 0.3 + k * 0.08);
  });
  m.later(DIES_AT, () => {
    const i = r.dying.indexOf(last);
    if (i >= 0) r.dying.splice(i, 1);
    r.addRemains(x, y, 4, last, a !== undefined ? { a, d: 8 } : null);
    fx.splash(x, y, 96, color);
    fx.gore(x, y, color, { size: 2.7, power: 2.4, bones: 9, z: 26 });
    fx.wisps(x, y, 9, L.color, { r: 40, up: 70 });
    fx.pillar(x, y, '#ffe08a', { h: 260, w: 74, ttl: 1.7, stars: 18, rays: 150, ring: 130 });
    m.light(x, y, 460, '#ffe08a', 1.1);
    m.flash('#fff3d0', 0.5);
    m.zoom(0.05);
    m.shakeAt(x, y, 1);
    for (const p of g.drawPlayers) if (p.state === 0) fx.motes(x, y, 9, p, '#ffd34d');
    LAST[v](m, x, y);
  });
  m.later(FALLS_AT, () => { fx.dust(x, y, 104, { ttl: 1.1 }); r.addScorch(x, y, 84, true); m.shakeAt(x, y, 0.6); });
}

/** Everyone leaves in their own way. */
const LAST = [
  ({ fx }, x, y) => { fx.wisps(x, y, 12, '#c98aff', { r: 60, up: 60 }); for (let i = 0; i < 5; i++) fx.add('pool', x + Math.cos(i * 2.4) * (30 + i * 9), y + Math.sin(i * 2.4) * (24 + i * 7), 6, { r: rnd(18, 28), color: '#8d46c8', row: i & 1 }); },
  ({ fx }, x, y) => { fx.explosion(x, y, 96); fx.chips(x, y, 'metal', 12, { v: 230, up: 330, s: 1.4 }); },
  ({ fx }, x, y) => { for (let i = 0; i < 7; i++) fx.add('pool', x + Math.cos(i * 2.4) * (26 + i * 9), y + Math.sin(i * 2.4) * (20 + i * 7), 6, { r: rnd(18, 30), color: '#7ed03e', row: i & 1 }); },
  ({ fx }, x, y) => { fx.chips(x, y, 'dirt', 26, { v: 210, up: 420, s: 1.6 }); fx.dust(x, y, 130, { ttl: 1.3 }); },
  (m, x, y) => { m.fx.explosion(x, y, 128); m.r.addScorch(x, y, 100); m.fx.embers(x, y, 26, 70, { up: 90, life: 2 }); },
  ({ fx }, x, y) => { for (let i = fx._n(22); i > 0; i--) { const d = rnd(0, TAU), w = rnd(60, 250); fx.parts.add('bone', x, y, { row: i % 3, z: rnd(20, 60), vx: Math.cos(d) * w, vy: Math.sin(d) * w * SEEN_DEPTH, vz: rnd(150, 380), rot: rnd(0, 8), vr: rnd(8, 20), s: rnd(1, 1.8), life: rnd(1.6, 2.6) }); } fx.dust(x, y, 110, { kind: 'snow', ttl: 1.2, a: 0.6 }); },
  (m, x, y) => { for (let i = 0; i < 6; i++) m.later(i * 0.09, () => { const d = (i / 6) * TAU; m.strike(x + Math.cos(d) * 74, y + Math.sin(d) * 60, 1.3); }); m.fx.add('nova', x, y, 0.8, { i: 20, r: 190 }); },
];
