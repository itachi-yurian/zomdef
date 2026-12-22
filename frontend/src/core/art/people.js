import { dir16, row16, flip16, dir32, row32, flip32, angle32 } from './sheets.js';
import { inks } from './dye.js';
import { GUNS, HAIRDOS, FULL_HATS, LIFT, SEEN_HEIGHT, bodyPoint, swingFrames } from './looks.js';

/**
 * SURVIVORS
 * A survivor is five sprites on one spot: legs, upper body with arms and weapon, head, hair, hat.
 * The body aims in 32 (guns) or 16 directions while the legs run wherever the feet go; shirt, skin,
 * hair and weapon parts are recoloured per player.
 */

/** What the infection does to your looks. */
const TURNED = { skin: '#8fbf6a', hair: '#4f6b35', color: '#7d8a6c' };

// seats of the vehicles in body space (side, forward) and how much higher you sit than you stand
const SEATS = { 1: [[0, -2], [0, -14]], 2: [[8.4, 1], [-8.4, 1], [8.4, -16], [-8.4, -16]] };
const SEAT_UP = { 1: 4.6, 2: 5.4 };
// where the server puts passengers (forward, to the right), in the order they got in
const PLACES = { 1: [null, [-14, 0]], 2: [null, [5, 7], [-12, -7], [-12, 7]] };

/** Which seat of `driver`'s vehicle passenger `q` is sitting in (1…). */
export function seatOf(driver, q) {
  const c = Math.cos(driver.aim), s = Math.sin(driver.aim), dx = q.x - driver.x, dy = q.y - driver.y, f = dx * c + dy * s, r = dy * c - dx * s;
  let best = 1, bd = 1e9;
  const l = PLACES[driver.vehicle] ?? PLACES[1];
  for (let i = 1; i < l.length; i++) { const d = (l[i][0] - f) ** 2 + (l[i][1] - r) ** 2; if (d < bd) { bd = d; best = i; } }
  return best;
}

/**
 * Draw a survivor with their feet at (x, y).
 * `p` is a ClientPlayer (or anything with the same fields); `pose`: 'stand', 'down' (hurt, on the ground),
 * 'drive' (hands on the wheel) or 'sit' (passenger, may shoot); `legs`: false hides them (in a car).
 */
export function drawPerson(pen, ctx, art, p, x, y, { pose = 'stand', legs = true, ride = false, time = 0 } = {}) {
  const z = p.zombie, skin = z ? TURNED.skin : p.skin, cloth = z ? TURNED.color : p.color, hair = z ? TURNED.hair : p.hair;
  const d = (p._d = dir16(p.aim, p._d ?? -1)), row = row16(d), flip = flip16(d);
  const dye = art.dye, down = pose === 'down', still = !p.moving || pose !== 'stand';

  // legs first; a run bobs everything above them
  let bob = 0;
  if (legs) {
    const sh = art.sheet('p_legs'), ld = down || ride ? d : (p._ld = dir16(p.legA ?? p.aim, p._ld ?? -1));
    const run = !still, f = run ? Math.floor((p.gait ?? 0) * 8) & 7 : 0;
    pen.put(ctx, sh, sh.at(down ? 'sit' : ride ? 'ride' : run ? 'run' : 'idle', row16(ld), f), x, y, flip16(ld));
    if (run) bob = 0.9 * Math.abs(Math.sin((p.gait ?? 0) * Math.PI * 2)) * SEEN_HEIGHT;
  }
  if (still && !down && time) bob = 0.35 + 0.35 * Math.sin(time * 2.4 + (p._breath ??= (p.x * 7 + p.y * 3) % 6)); // breathing
  let uy = y - bob;

  // upper body
  const weapon = z ? 'claws' : p.weapon ?? 'pistol', gun = GUNS.has(weapon);
  const ink = inks({ cloth, skin, gun: p.wskin });
  let sh = null;
  if (pose === 'stand' || pose === 'sit') {
    sh = art.upper(weapon, p.armor);
    if (sh.ready) {
      if (gun) { // 32 directions plus a few degrees of turn, so the barrel points exactly where you aim
        const g = dir32(p.aim), back = (p.kick ?? 0) ** 2 * KICK[weapon];
        const rot = wrap(p.aim - angle32(g)), c = Math.cos(p.aim), s = Math.sin(p.aim);
        pen.cell(ctx, dye.cell(sh, sh.at('hold', row32(g), 0), ink), x - c * back, uy - s * back, flip32(g), rot, 0, -LIFT);
      } else {
        const n = swingFrames(weapon), sw = weapon === 'grenade' ? p.kick ?? 0 : p.swing ?? 0;
        pen.cell(ctx, dye.cell(sh, sh.at('hold', row, sw > 0 ? 1 + Math.min(n - 2, Math.floor((1 - sw) * (n - 1))) : 0), ink), x, uy, flip);
      }
    }
  }
  if (!sh?.ready) { // hands on the wheel, hurt, or the weapon's sheet is still on its way
    let m = art.sheet(p.armor ? 'p_u_misc_a' : 'p_u_misc');
    if (!m.ready) m = art.sheet('p_u_misc');
    if (m.ready) pen.cell(ctx, dye.cell(m, m.at(down ? 'hurt' : pose === 'drive' ? 'drive' : 'empty', row, 0), ink), x, uy, flip);
  }

  // head, hair and hat
  const hs = art.sheet('p_head');
  if (!hs.ready) return;
  if (still && !down) uy -= bob * 0.3;
  if (down) uy += 3.6; // slumped
  const hat = z || !p.hat || p.hat === 'none' ? null : p.hat, style = HAIRDOS[p.style ?? 0] ?? 'short';
  pen.cell(ctx, dye.cell(hs, hs.at(z ? 'zombie' : down || p.mood === 'dizzy' ? 'dizzy' : 'brave', row, 0), inks({ skin })), x, uy, flip);
  if (hat && FULL_HATS.has(hat)) { // the hat presses the hair flat
    const under = style === 'ponytail' ? 'ponytail_under' : 'short_under';
    pen.cell(ctx, dye.cell(hs, hs.at(under, row, 0), inks({ hair })), x, uy, flip);
  } else pen.cell(ctx, dye.cell(hs, hs.at(style, row, 0), inks({ hair, cloth })), x, uy, flip);
  if (hat) {
    const ht = art.sheet('p_hats');
    if (ht.ready) pen.cell(ctx, dye.cell(ht, ht.at(hat, row, 0), inks({ cloth })), x, uy, flip);
  }
}

/**
 * A close-up of a survivor looking a little to the right (sheet p_hero): portraits and the wardrobe.
 * `body`: 'empty' or 'assault_rifle'. Returns false while the pictures are loading.
 */
export function drawHero(pen, ctx, art, p, x, y, { body = 'empty', legs = false, bob = 0 } = {}) {
  const sh = art.sheet('p_hero');
  if (!sh.ready) return false;
  const z = p.zombie, skin = z ? TURNED.skin : p.skin, hair = z ? TURNED.hair : p.hair, cloth = z ? TURNED.color : p.color;
  const put = (name, ink, up) => { const i = sh.id(name); if (i >= 0) pen.cell(ctx, art.dye.cell(sh, i, inks(ink)), x, y - up, false); };
  const hat = z || !p.hat || p.hat === 'none' ? null : p.hat, style = HAIRDOS[p.style ?? 0] ?? 'short';
  if (legs) put('legs', {}, 0);
  put(`body/${z ? 'claws' : body}`, { cloth, skin, gun: p.wskin }, bob);
  put(`head/${z ? 'zombie' : p.mood === 'dizzy' ? 'dizzy' : 'brave'}`, { skin }, bob * 1.3);
  put(`hair/${hat && FULL_HATS.has(hat) ? (style === 'ponytail' ? 'ponytail_under' : 'short_under') : style}`, { hair, cloth }, bob * 1.3);
  if (hat) put(`hat/${hat}`, { cloth }, bob * 1.3);
  return true;
}

const KICK = { pistol: 3.4, smg: 2, shotgun: 6, assault_rifle: 2.6, sniper_rifle: 6.5, crossbow: 3, flamethrower: 0.8, rocket_launcher: 6 };

/**
 * A vehicle (1 motorcycle, 2 car) with everyone in it, between its back and front halves.
 * `crew[0]` is the driver, the others sit in their seats (null = free).
 */
export function drawVehicle(pen, ctx, art, kind, crew, x, y, time) {
  const sh = art.sheet(kind === 2 ? 'v_car' : 'v_motorcycle'), driver = crew[0];
  const d = (driver._vd = dir16(driver.aim, driver._vd ?? -1)), row = row16(d), flip = flip16(d);
  const rot = wrap(driver.aim - (d * Math.PI) / 8) * 0.8; // turn smoothly between the baked directions
  const shake = driver.moving ? Math.sin(time * 46) * 0.45 : Math.sin(time * 30) * 0.2, vy = y + shake;
  pen.spin(ctx, sh, sh.at('back', row, 0), x, vy, flip, rot);
  const seats = SEATS[kind], facing = (d * Math.PI) / 8 + rot, away = Math.sin(facing) < 0;
  for (let k = 0; k < seats.length; k++) { // whoever sits further from us first: front to back when it drives away
    const i = away ? k : seats.length - 1 - k, q = crew[i];
    if (!q) continue;
    const at = bodyPoint(facing, seats[i][0], seats[i][1], SEAT_UP[kind]), px = x + at.x, py = vy + at.y;
    q._sx = px - q.x; q._sy = py - q.y; // where they really are on screen (muzzle flashes follow)
    drawPerson(pen, ctx, art, q, px, py, { pose: i === 0 ? 'drive' : 'sit', legs: kind === 1, ride: true });
  }
  pen.spin(ctx, sh, sh.at('front', row, 0), x, vy, flip, rot);
}

const wrap = (a) => a - Math.round(a / (Math.PI * 2)) * Math.PI * 2;
