import { danceTime, emoteInfo, gestureTime, isDance, petInfo, trailInfo } from '@zd/shared';
import { getAssets } from '../core/AssetManager.js';
import { BIG } from '../core/art/looks.js';
import { drawHero, drawPerson, headTop } from '../core/art/people.js';
import { drawPetPicture } from '../core/art/pets.js';
import { writeName } from '../core/art/names.js';
import { Pen } from '../core/art/sheets.js';
import { Particles } from '../core/fx/Particles.js';
import { Trails } from '../core/fx/trails.js';
import { sound } from '../core/audio/bus.js';
import { dress } from './pictures.js';

const TAU = Math.PI * 2;
const FONT = '"Lilita One", "Trebuchet MS", system-ui, sans-serif';
const EVERYWHERE = { sees: () => true };
const PAUSE = 0.7; // seconds between two rounds of a gesture

/**
 * The character preview: you and your pet from close by, and next to that (`runner`) the way you run around in a
 * match, drawn with the game's own sprites. `getLook()` returns what to show; it may also say
 *   emote  the dance or gesture you are doing      laps  you run in circles, so that your trail can be seen
 *   loud   ... and it is heard, too                big   your name is what matters
 * `name`: written below you, in its colours. Runs until its canvas leaves the page.
 */
export function runPreview(canvas, getLook, { runner = true, name = '' } = {}) {
  const g = canvas.getContext('2d'), art = getAssets(), pen = new Pen(), calm = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  const hero = { zombie: false }, dancer = { zombie: false, weapon: 'pistol', aim: Math.PI / 2, legA: Math.PI / 2, moving: false, gait: 0, kick: 0, swing: 0, armor: false };
  const small = { weapon: 'axe', moving: true, gait: 0, legA: 0, aim: 0, kick: 0, swing: 0, zombie: false, armor: false, x: 0, y: 0 };
  const parts = new Particles(160), trails = new Trails(parts);
  let last = performance.now(), t = 0, since = 0, doing = null, lap = 0, music = false, voice = null;
  const stage = (rx, ry) => { // the round patch of sand you stand on
    pen.world(g);
    for (const [k, y, c] of [[1.06, 1.3, '#8c6d40'], [1, 0, '#dcc593']]) { g.fillStyle = c; g.beginPath(); g.ellipse(0, 1 + y, rx * k, ry * k, 0, 0, TAU); g.fill(); }
  };
  const shadow = (x, w, a, y = 0) => { pen.world(g); g.globalAlpha = a; g.drawImage(art.soft.shadow, x - w / 2, y - w * 0.36, w, w * 0.72); g.globalAlpha = 1; };
  /** Everything about whoever runs, and what they leave behind. */
  const run = (dt, laps) => {
    trails.update(dt); parts.update(dt);
    small.gait = calm ? 0 : (small.gait + dt * 1.5) % 1; small.moving = !calm;
    shadow(small.x, 30, 0.4, small.y);
    trails.draw(g, EVERYWHERE);
    parts.draw(g, pen, art, EVERYWHERE, true);
    const front = !laps || small.y > 0; // (things in the air are in front of who runs behind them)
    if (!front) drawPerson(pen, g, art, small, small.x, small.y, { time: t, big: 1 });
    parts.draw(g, pen, art, EVERYWHERE, false);
    if (front) drawPerson(pen, g, art, small, small.x, small.y, { time: t, big: 1 });
  };
  const frame = (now) => {
    if (!canvas.isConnected) { if (music) sound.dance(null); sound.stop(voice); return; }
    const dt = Math.min(0.1, (now - last) / 1000);
    last = now; t += dt;
    const dpr = Math.min(3, window.devicePixelRatio || 1), W = canvas.clientWidth || 200, H = canvas.clientHeight || 240;
    if (canvas.width !== Math.round(W * dpr) || canvas.height !== Math.round(H * dpr)) { canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr); }
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.clearRect(0, 0, canvas.width, canvas.height);
    g.save();
    g.beginPath(); g.rect(14 * dpr, 14 * dpr, canvas.width - 28 * dpr, canvas.height - 28 * dpr); g.clip(); // nothing runs out of the picture
    g.imageSmoothingQuality = 'high';
    art.bank.now = now / 1000;
    const look = getLook(), pet = petInfo(look.pet), dog = pet?.body === 'dog', high = (H - (name ? 45 : 28)) * dpr, across = (W - 28) * dpr; // (your name has the lowest 17 px to itself)
    dress(hero, look); dress(small, look);
    const hat = headTop(art, small) / BIG; // how high the small one reaches
    // the muzzle ends 12 units below the ground, and you with a pet (or with wings on your hat) are 56 wide; 14 px of frame all around
    const up = Math.max(46.5, headTop(art, hero, true) + 1), tall = up + 14.5; // (a very tall hat makes room for itself)
    const wide = runner && W > H * 1.25, k = wide ? high / tall : Math.min(high / tall, across / 56); // wide: there is room for everybody in one row
    const ground = 14 * dpr + up * k + (high - tall * k) / 2, left = wide ? W * dpr * 0.4 : 14 * dpr + (across - 56 * k) / 2 + 23.5 * k;
    const e = emoteInfo(look.emote);
    if (e !== doing) {
      doing = e; since = now;
      if (e) art.bank.load([`e_${e.id}`], 0);
      sound.stop(voice);
      voice = e && !isDance(e) && look.loud ? sound.play(`em_${e.tune}`, { vol: 0.8 }) : null; // (once: you see it much longer than anybody wants to hear it)
    }
    const s = (now - since) / 1000; // by the clock, because music does not wait for a slow picture
    if (e && isDance(e) && look.loud) { sound.dance(e.tune, s); music = true; } else if (music) { sound.dance(null); music = false; }
    if (look.laps && !e) { // round and round
      const sk = Math.min(high / 92, across / 92), rx = across / sk / 2.12 - 14, ry = Math.min(15, rx * 0.5), x0 = small.x, y0 = small.y;
      if (!calm) lap = (lap + (dt * 104) / Math.sqrt(((rx * Math.sin(lap)) ** 2 + (ry * Math.cos(lap)) ** 2) || 1)) % TAU;
      small.x = Math.cos(lap) * rx; small.y = Math.sin(lap) * ry;
      if (small.x !== x0 || small.y !== y0) small.aim = small.legA = Math.atan2(ry * Math.cos(lap), -rx * Math.sin(lap));
      pen.view(sk, (W / 2) * dpr, 14 * dpr + high * 0.69);
      stage(rx + 13, ry + 9);
      trails.follow(small, !calm);
      run(dt, true);
    } else if (e) { // in the middle, and not as close: dances are not baked as big as you are
      const at = isDance(e) ? s / danceTime(e) : (s % (gestureTime(e) + PAUSE)) / e.secs, top = Math.max(50, hat + 4), sk = Math.min(high / (top + 16), across / 60, 2.7 * dpr);
      dress(dancer, look);
      pen.view(sk, (W / 2) * dpr, 14 * dpr + high / 2 + (top / 2 - 8) * sk);
      stage(22, 8); shadow(0, 34, 0.45);
      drawPerson(pen, g, art, dancer, 0, 0, { time: t, big: 1, move: isDance(e) || at < e.times ? { e, at: calm ? 0.3 : at } : null });
    } else {
      pen.view(k, left, ground);
      stage(18.5, 6.5); shadow(0, 34, 0.45);
      drawHero(pen, g, art, hero, 0, 0, { body: 'assault_rifle', legs: true, bob: calm ? 0 : 0.35 + 0.35 * Math.sin(t * 2.2) });
      if (pet) {
        const x = wide ? 28 : dog ? 22.5 : 21.3; // (a drone just fits in beside you)
        shadow(x, dog ? 22 : 17, dog ? 0.42 : 0.3);
        drawPetPicture(pen, g, art, pet, x, dog ? 4 : wide ? -4 : -16, calm ? 0 : t, dog || wide ? 1 : 0.66);
      }
      if (runner) {
        const sk = Math.min(k * 0.42, 2.4 * dpr), right = (W - 14) * dpr - 21.5 * sk; // (as far as the axe reaches)
        const top = wide || (pet && !dog) ? ground + 4 * k : 14 * dpr + Math.max(47, hat + 1) * sk; // up in the corner when a dog sits there
        small.aim = small.legA = Math.PI / 2 - 0.2 + (calm ? 0 : Math.sin(t * 0.7) * 1.15); // your face stays in view
        const v = trailInfo(look.trail) && !calm ? 92 * dt : 0; // on the spot: the ground moves instead
        small.x += Math.cos(small.aim) * v; small.y += Math.sin(small.aim) * v * 0.766;
        trails.follow(small, v > 0);
        pen.view(sk, right, top);
        stage(12, 4.6);
        pen.view(sk, right - small.x * sk, top - small.y * sk);
        run(dt, false);
      }
    }
    if (name) {
      const fs = (look.big ? 27 : 15) * dpr, y = (H - (look.big ? 24 : 20)) * dpr;
      g.setTransform(1, 0, 0, 1, 0, 0);
      g.font = `${fs}px ${FONT}`; g.textAlign = 'center'; g.lineJoin = 'round'; g.lineWidth = fs * 0.27; g.strokeStyle = 'rgba(29,43,58,0.92)';
      const w = g.measureText(name).width, x = (W / 2) * dpr;
      g.strokeText(name, x, y);
      if (!writeName(g, name, x - w / 2, y, w, fs, look.name, calm ? 1 : t)) { g.fillStyle = '#fff'; g.fillText(name, x, y); }
    }
    g.restore();
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
}
