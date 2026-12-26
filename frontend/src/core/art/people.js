import { dir16, row16, flip16, dir32, row32, flip32, angle32 } from './sheets.js';
import { inks, PURE_BODY } from './dye.js';
import { BIG, GUNS, hairSprite, FULL_HATS, LIFT, SEEN_HEIGHT, bodyPoint, swingFrames } from './looks.js';

/**
 * SURVIVORS
 * A survivor is five sprites on one spot: legs, upper body with arms and weapon, head, hair, hat.
 * The body aims in 32 (guns) or 16 directions while the legs run wherever the feet go; shirt, skin,
 * hair and weapon parts are recoloured per player.
 */

/** Which face somebody makes. */
const faceSprite = (p, down) => (p.zombie ? 'zombie' : down || p.mood === 'dizzy' ? 'dizzy' : p.woman ? 'brave_f' : 'brave');

/** What the infection does to your looks. */
const TURNED = { skin: '#8fbf6a', hair: '#4f6b35', color: '#7d8a6c' };

/** The colours somebody is painted in. */
const paints = (p) => (p.zombie ? { skin: TURNED.skin, cloth: TURNED.color, hair: TURNED.hair, shirt: undefined } : { skin: p.skin, cloth: p.color, hair: p.hair, shirt: p.shirt ?? undefined });
/** What they wear on their head (nothing, once they have turned). */
const hatOf = (p) => (p.zombie || !p.hat || p.hat === 'none' ? null : p.hat);

// seats of the vehicles in body space (side, forward) and how much higher you sit than you stand
const SEATS = { 1: [[0, -2], [0, -14]], 2: [[8.4, 1], [-8.4, 1], [8.4, -16], [-8.4, -16]] };
const SEAT_UP = { 1: 4.6, 2: 5.4 };
export const RIDER = 1; // (as big as the seats were made for)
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
 * `move`: the emote they are playing ({ e, at }, see drawMove). `big`: how much bigger than life.
 */
export function drawPerson(pen, ctx, art, p, x, y, { big = BIG, ...how } = {}) {
  const { k, ox, oy } = pen;
  pen.view(k * big, ox + k * x * (1 - big), oy + k * y * (1 - big)); // (their feet stay where they are)
  person(pen, ctx, art, p, x, y, how);
  pen.view(k, ox, oy);
}

function person(pen, ctx, art, p, x, y, { pose = 'stand', legs = true, ride = false, time = 0, move = null }) {
  if (move && pose === 'stand' && drawMove(pen, ctx, art, p, x, y, move.e, move.at)) return;
  const z = p.zombie, { skin, cloth, hair, shirt } = paints(p);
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
  const pure = PURE_BODY, ink = inks({ cloth, skin, gun: p.wskin, shirt, pure });
  let sh = null;
  if (pose === 'stand' || pose === 'sit') {
    sh = art.upper(weapon, p.armor);
    if (sh.ready) {
      if (gun) { // 32 directions plus a few degrees of turn, so the barrel points exactly where you aim
        const g = dir32(p.aim), back = (p.kick ?? 0) ** 2 * KICK[weapon];
        const rot = wrap(p.aim - angle32(g)), c = Math.cos(p.aim), s = Math.sin(p.aim);
        pen.cell(ctx, dye.cell(sh, sh.at('hold', row32(g), 0), ink), x - c * back, uy - s * back, flip32(g), rot, 0, -GUN);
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
  const hat = hatOf(p), does = hairSprite(p.style ?? 'short', hat && FULL_HATS.has(hat));
  pen.cell(ctx, dye.cell(hs, hs.at(faceSprite(p, down), row, 0), inks({ skin, pure })), x, uy, flip);
  if (does) pen.cell(ctx, dye.cell(hs, hs.at(does, row, 0), inks(does === 'beanie' ? { hair, cloth, pure } : { hair, pure })), x, uy, flip);
  if (hat) {
    const ht = art.sheet('p_hats');
    if (ht.ready) pen.cell(ctx, dye.cell(ht, ht.at(hat, row, 0), inks({ cloth })), x, uy, flip);
  }
}

/** How high somebody reaches above their feet: to the top of their hair or hat. `close`: in the close-up (drawHero). */
export function headTop(art, p, close = false) {
  const hat = hatOf(p), does = hairSprite(p.style ?? 'short', hat && FULL_HATS.has(hat));
  if (close) return Math.max(art.sheet('p_hero').top(`hair/${does}`), art.sheet('p_hero').top(`hat/${hat}`));
  return BIG * Math.max(does ? art.sheet('p_head').top(does) : 0, hat ? art.sheet('p_hats').top(hat) : 0);
}

const MOODS = ['', 'happy', 'sad', 'wow', 'cool', 'dizzy'];
const NECK = -15.1; // a head tilts around this point (above the feet)
const GUN = LIFT / BIG; // and a gun turns around this one

/**
 * EMOTES: somebody in the middle of a move (sheet e_<id>). The body is one piece, legs and all; what is in front of the head
 * (arms, a guitar …) is a second one. The head goes in between, the way the five numbers of the frame say (see `pose` in
 * sheets.js): moved by x and y, tilted (degrees), turned to the side (degrees, 0 = towards us), and with which face.
 * `at`: how many rounds of the move have gone by; every other round of a `pair` is the mirror image.
 * Returns false while the sheet is loading.
 */
export function drawMove(pen, ctx, art, p, x, y, e, at) {
  const sh = art.sheet(`e_${e.id}`);
  if (!sh.ready || !sh.pose) return false;
  const n = sh.pose.length / 5, turn = Math.floor(at), i = Math.min(n - 1, Math.floor((at - turn) * n));
  figure(pen, ctx, art, p, x, y, sh, sh.at('b', 0, i), sh.at('f', 0, i), !!e.pair && (turn & 1) === 1);
  return true;
}

/** Its most telling moment, from one small sheet that has them all (for lists to choose from). */
export function drawKey(pen, ctx, art, p, x, y, id) {
  const sh = art.sheet('e_key');
  if (!sh.ready || !sh.pose) return false;
  const i = sh.id(`b/${id}`);
  if (i >= 0) figure(pen, ctx, art, p, x, y, sh, i, i + 1, false);
  return true;
}
/** How high the head, or the hat on it, reaches in that moment (somebody may be in the air). */
export function keyTop(art, p, id) {
  const sh = art.sheet('e_key'), i = sh.ready && sh.pose ? sh.id(`b/${id}`) : -1;
  return headTop(art, p) / BIG - (i >= 0 ? sh.pose[sh.poseAt(i) + 1] : 0);
}

function figure(pen, ctx, art, p, x, y, sh, body, front, mirror) {
  const { skin, cloth, hair, shirt } = paints(p), dye = art.dye, pure = PURE_BODY, ink = inks({ cloth, skin, shirt, pure });
  const q = sh.pose, o = sh.poseAt(body), m = mirror ? -1 : 1, hx = x + q[o] * m, hy = y + q[o + 1], rot = (q[o + 2] * m * Math.PI) / 180;
  const d = Math.round((90 - q[o + 3]) / 22.5) & 15, row = row16(d), flip = flip16(d) !== mirror;
  pen.cell(ctx, dye.cell(sh, body, ink), x, y, mirror);
  const hs = art.sheet('p_head'), mood = p.zombie ? '' : MOODS[q[o + 4]];
  if (hs.ready) {
    const on = (s, name, k) => pen.cell(ctx, dye.cell(s, s.at(name, row, 0), k), hx, hy, flip, rot, 0, NECK);
    const ms = mood && mood !== 'dizzy' && row < 6 ? art.sheet('p_mood') : null; // (from behind there is nothing to see of it)
    if (ms?.ready) on(ms, p.woman ? `${mood}_f` : mood, inks({ skin, pure })); else on(hs, mood === 'dizzy' ? mood : faceSprite(p, false), inks({ skin, pure }));
    const hat = hatOf(p), does = hairSprite(p.style ?? 'short', hat && FULL_HATS.has(hat)), ht = hat ? art.sheet('p_hats') : null;
    if (does) on(hs, does, inks(does === 'beanie' ? { hair, cloth, pure } : { hair, pure }));
    if (ht?.ready) on(ht, hat, inks({ cloth }));
  }
  pen.cell(ctx, dye.cell(sh, front, ink), x, y, mirror);
}

/**
 * A close-up of a survivor looking a little to the right (sheet p_hero): portraits and the wardrobe.
 * `body`: 'empty', 'assault_rifle' or '' (just the head). Returns false while the pictures are loading.
 */
export function drawHero(pen, ctx, art, p, x, y, { body = 'empty', legs = false, bob = 0 } = {}) {
  const sh = art.sheet('p_hero');
  if (!sh.ready) return false;
  const z = p.zombie, { skin, cloth, hair, shirt } = paints(p);
  const put = (name, ink, up) => { const i = sh.id(name); if (i >= 0) pen.cell(ctx, art.dye.cell(sh, i, inks({ ...ink, pure: PURE_BODY })), x, y - up, false); };
  const hat = hatOf(p), does = hairSprite(p.style ?? 'short', hat && FULL_HATS.has(hat));
  if (legs) put('legs', {}, 0);
  if (body) put(`body/${z ? 'claws' : body}`, { cloth, skin, gun: p.wskin, shirt }, bob);
  put(`head/${faceSprite(p)}`, { skin }, bob * 1.3);
  if (does) put(`hair/${does}`, { hair, cloth }, bob * 1.3);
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
    drawPerson(pen, ctx, art, q, px, py, { pose: i === 0 ? 'drive' : 'sit', legs: kind === 1, ride: true, big: RIDER });
  }
  pen.spin(ctx, sh, sh.at('front', row, 0), x, vy, flip, rot);
}

const wrap = (a) => a - Math.round(a / (Math.PI * 2)) * Math.PI * 2;
