import { describe, it, expect, vi } from 'vitest';
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import { BUILDINGS, ZOMBIES, ZOMBIE_BY_ID, WEAPONS, generateMap, WORLD_SIZE } from '@zd/shared';
import { AudioEngine } from '../src/core/audio/AudioEngine.js';
import { MANIFEST as M } from '../src/core/audio/bank.js';
import { MIXED, VOICES, SECTIONS, TRACK_VOL, mixOf } from '../src/core/audio/mix.js';
import { ClientPlayer } from '../src/entities/Player.js';
import { ClientWorld } from '../src/systems/ClientWorld.js';
import { Effects } from '../src/core/Effects.js';
import { MatchFx, KNOWN } from '../src/core/MatchFx.js';

const root = fileURLToPath(new URL('../..', import.meta.url)), files = (d) => readdirSync(d).flatMap((n) => { const p = join(d, n); return statSync(p).isDirectory() ? files(p) : p.endsWith('.js') ? [p] : []; });
const source = (d) => files(join(root, d)).map((f) => readFileSync(f, 'utf8')).join('\n');
const all = (text, re) => [...new Set([...text.matchAll(re)].flatMap((m) => m.slice(1).filter(Boolean)))];

describe('the list of sounds', () => {
  const has = (n) => existsSync(join(root, 'frontend/src/assets/snd', `${n}.mp3`));

  it('has a file for every pack, loop and track', () => {
    for (const n of [...Object.keys(M.packs), ...Object.keys(M.loops)]) expect(has(n), n).toBe(true);
    for (const [n, i] of Object.entries(M.music)) { expect(has(`mus_${n}`), n).toBe(true); if (i.hot) expect(has(`mus_${n}_hot`), n).toBe(true); expect(TRACK_VOL[n], n).toBeGreaterThan(0); expect(SECTIONS[n], n).toBeGreaterThan(0); }
  });

  it('has takes that lie inside their pack and never overlap', () => {
    for (const [pack, len] of Object.entries(M.packs)) {
      const takes = Object.values(M.s).filter((s) => s.p === pack).flatMap((s) => s.v).sort((a, b) => a[0] - b[0]);
      expect(takes.length).toBeGreaterThan(0);
      takes.forEach(([at, d], i) => { expect(at).toBeGreaterThan(M.mark); expect(at + d).toBeLessThanOrEqual(takes[i + 1]?.[0] ?? len + 0.001); });
    }
  });

  it('knows how every sound sits in the mix, and only those', () => {
    const none = mixOf('there is no such sound');
    for (const n of Object.keys(M.s)) { expect(mixOf(n), n).not.toBe(none); expect(VOICES[mixOf(n).cat], n).toBeGreaterThan(0); }
    for (const n of MIXED) expect(M.s[n], n).toBeTruthy();
  });

  it('has everything the game asks for', () => {
    const src = source('frontend/src'), names = [
      ...all(src, /(?:\.a|audio|\be|sound|this)\.(?:play|at)\('([a-z]\w+)'/g), ...all(src, /\.later\([^,\n]+(?:\([^)]*\))?, '([a-z]\w+)'/g), ...all(src, /\.jingle\('(\w+)'/g),
      ...Object.keys(ZOMBIES).filter((t) => t !== 'boss').map((t) => `z_${t}`),
      ...all(source('frontend/src/core/audio').match(/const SHOT =[^]*?const PACKS/)[0].replace(/\/\*[^]*?\*\//g, ''), /'(\w+)'/g).filter((n) => !WEAPONS[n]),
    ].filter((n) => !['reload', 'reloaded'].includes(n)); // (these two are worked out by MatchAudio)
    expect(names.length).toBeGreaterThan(110);
    for (const n of names) expect(M.s[n], n).toBeTruthy();
    for (const n of [...all(src, /\.keep\((?:'\w+'|`[^`]+`), '(\w+)'/g), 'engine_car', 'engine_moto']) expect(M.loops[n], n).toBeTruthy();
    for (const n of [...all(src, /\.jingle\('\w+', '(\w+)'/g), ...all(src, /\.music\('(\w+)'/g)]) expect(M.music[n], n).toBeTruthy();
  });
});

/** Just enough of WebAudio to see what the engine does with it. */
function engine({ light = false } = {}) {
  vi.stubGlobal('document', { hidden: false });
  const param = () => ({ value: 0, setTargetAtTime() {}, setValueAtTime() {}, linearRampToValueAtTime() {}, cancelScheduledValues() {} });
  const node = (o = {}) => ({ gain: param(), pan: param(), frequency: param(), Q: param(), playbackRate: param(), threshold: param(), knee: param(), ratio: param(), attack: param(), release: param(), connect: (to) => to, disconnect() {}, start(...a) { this.started = a; }, stop(t) { this.stopped = t; }, ...o });
  const ctx = { currentTime: 10, state: 'running', destination: node(), createGain: () => node(), createBufferSource: () => node(), createStereoPanner: () => node(), createBiquadFilter: () => node(), createDynamicsCompressor: () => node() };
  const e = new AudioEngine({ sound: true, volume: 1, music: true, musicVolume: 0.6 }, { light });
  e.bank.get = () => ({ duration: 60 });
  e.bank.load = async () => ({ duration: 60 });
  e.attach(ctx);
  return { e, ctx };
}

describe('the sound engine', () => {
  it('makes things quieter and duller with distance, and puts them left or right', () => {
    const { e } = engine();
    e.listen(1000, 1000);
    const at = [0, 200, 400, 600, 800, 990].map((d) => e.place(1000 + d, 1000));
    expect(at[0]).toMatchObject({ v: 1, pan: 0, far: 0 });
    for (let i = 1; i < at.length; i++) { expect(at[i].v).toBeLessThan(at[i - 1].v); expect(at[i].far).toBeGreaterThanOrEqual(at[i - 1].far); }
    expect(e.place(1000 + 1001, 1000).v).toBe(0);
    expect(e.place(1000 + 1001, 1000, 2).v).toBeGreaterThan(0.05); // a sound with twice the reach
    expect(e.place(600, 1000).pan).toBeLessThan(-0.3);
    expect(e.place(1400, 1000).pan).toBeGreaterThan(0.3);
    expect(e.play('boom', { x: 9000, y: 9000 })).toBe(null);
  });

  it('keeps a crowd to a few voices, and lets the important sounds through', () => {
    for (const light of [false, true]) {
      const { e, ctx } = engine({ light });
      const sounding = (cat) => e.voices.filter((v) => !v.cut && (!cat || v.cat === cat)).length;
      for (let i = 0; i < 60; i++) { ctx.currentTime += 0.002; for (const id of Object.values(ZOMBIE_BY_ID)) if (id !== 'boss') e.play(`z_${id}`, { force: true }); e.play('imp_flesh', { force: true }); e.play('shot_mg', { force: true }); e.play('step_grass', { force: true }); }
      expect(sounding('zv')).toBeLessThanOrEqual(VOICES.zv);
      expect(sounding()).toBeLessThanOrEqual(light ? 18 : 34);
      expect(e.play('boom_big')).toBeTruthy();
      expect(e.play('shot_rifle', { cat: 'me', prio: 8 })).toBeTruthy();
    }
  });

  it('does not start the same sound twice at once, nor the same take twice in a row', () => {
    const { e, ctx } = engine();
    expect(e.play('hitme')).toBeTruthy();
    expect(e.play('hitme')).toBe(null);
    ctx.currentTime += 0.2;
    expect(e.play('hitme')).toBeTruthy();
    let was = -1;
    for (let i = 0; i < 40; i++) { const k = e._take('imp_flesh', 5); expect(k).not.toBe(was); expect(k).toBeGreaterThanOrEqual(0); expect(k).toBeLessThan(5); was = k; }
  });

  it('brings a track in exactly on the last beat of its jingle', () => {
    for (const [j, track] of [['j_wave', 'battle'], ['j_boss', 'boss'], ['j_bigboss', 'bigboss'], ['j_clear', 'calm'], ['j_bossdown', 'calm'], ['j_round', 'versus']]) {
      const { e } = engine();
      e.music('menu');
      expect(e.deck.name).toBe('menu');
      e.jingle(j, track);
      expect(e.deck.name).toBe(track);
      expect(e.deck.t).toBeCloseTo(10 + 0.05 + M.s[j].cue, 5);
      const deck = e.deck;
      e.music(track); // the match asks for it in every frame: nothing starts again
      expect(e.deck).toBe(deck);
    }
  });

  it('is silent when sound is switched off, and plays no music when only that is off', () => {
    const { e } = engine();
    e.settings.music = false; e.applySettings();
    e.music('menu');
    expect(e.deck).toBe(null);
    expect(e.play('tap')).toBeTruthy();
    e.settings.sound = false;
    expect(e.play('press')).toBe(null);
  });
});

describe('what a match looks like', () => {
  const map = generateMap(1234);

  it('knows what a bullet has hit', () => {
    const cw = new ClientWorld(map), of = (k) => map.objects.find((o) => o.kind === k && !map.objects.some((q) => q !== o && Math.hypot(q.x - o.x, q.y - o.y) < 60));
    expect(cw.stuffAt(of('tree').x, of('tree').y)).toBe('wood');
    expect(cw.stuffAt(of('rock').x, of('rock').y)).toBe('stone');
    const open = [...Array(400).keys()].map((i) => ({ x: 400 + (i * 137) % (WORLD_SIZE - 800), y: 400 + (i * 211) % (WORLD_SIZE - 800) })).find((p) => !map.objects.some((o) => Math.hypot(o.x - p.x, o.y - p.y) < 160 + (o.w ?? 0)));
    expect(cw.stuffAt(open.x, open.y)).toBe('dirt');
  });

  it('has an effect for every message the server sends', () => {
    const sent = [...all(source('backend/src'), /\bfx\('(\w+)'/g), 'slam', 'erupt', 'nova', 'zap', 'spike'];
    expect(sent.length).toBeGreaterThan(45);
    for (const f of sent) expect(KNOWN, f).toContain(f);
  });

  it('shows every one of them without a hitch, with effects on and off', () => {
    for (const quality of ['high', 'low']) {
      const any = () => new Proxy(function () {}, { get: (t, k) => (k === Symbol.toPrimitive ? () => 0 : k === 'propOf' ? () => ({}) : any()), apply: () => undefined, set: () => true });
      const cw = new ClientWorld(map), x = 2400, y = 2400, effects = new Effects();
      effects.setQuality?.(quality, quality !== 'low');
      const zombie = (id, type) => ({ id, x: x + id, y, row: [id, type, x, y, 80, 0, 0, 0], aim: 0, gait: 0, type: ZOMBIE_BY_ID[type] }), person = (id, dx) => Object.assign(new ClientPlayer({ id, name: id, team: 'coop' }, 0), { x: x + dx, y }), me = person('a', 0);
      const g = {
        init: { seed: 5, mode: 'coop' }, settings: { quality, particles: quality !== 'low', shake: true }, time: 5, me: 'a', myTeam: 'coop', night: 1, camera: { x, y, scale: 1, worldViewW: 900, worldViewH: 500 }, map, cw, effects, audio: any(), mates: any(), renderer: any(), hud: any(),
        entities: new Map([['a', me], ['b', person('b', 60)]]), zombies: new Map([[1, zombie(1, 0)], [2, zombie(2, 4)], [3, zombie(3, 3)]]), humans: [], humanEnts: new Map([[7, { hurt: 0 }]]), drawPlayers: [me], projectiles: new Map(), lc: new Proxy({ tracers: [], hits: [], mag: new Map() }, { get: (t, k) => t[k] ?? (() => undefined) }), wave: { n: 10, ph: 1, boss: true, t: 0 }, you: { hp: 50, maxHp: 100, st: 0, cur: 'pistol' },
      };
      const fx = g.fx = new MatchFx(g);
      for (const f of KNOWN) {
        const e = { k: 'fx', f, x: x + 30, y: y + 10, a: 0.4, d: 0.4, r: 90, i: 40, z: 2, p: 'a', s: 'a', by: 'a', n: 3, v: 1, t: 1, ty: 4, w: 'pistol', type: 'wood_wall', b: 'wood_wall', res: 'wood', id: 1, dmg: 20, kb: 40, c: 1, tx: x + 90, ty2: y, x2: x + 60, y2: y + 60, h: 7, found: [['wood', 2]], team: 'coop' };
        expect(() => fx.on(e), f).not.toThrow();
        expect(() => fx.on({ k: 'fx', f, x: x + 30, y: y + 10 }), `${f} without details`).not.toThrow();
      }
      for (let i = 0; i < 90; i++) { g.time += 0.05; effects.update?.(0.05); fx.frame(0.05); }
      expect(Number.isFinite(fx.dx) && Number.isFinite(fx.scale)).toBe(true);
    }
  });

  it('names real weapons and buildings only', () => {
    const src = readFileSync(join(root, 'frontend/src/core/audio/MatchAudio.js'), 'utf8').replace(/\/\*[^]*?\*\//g, '');
    for (const id of all(src.slice(src.indexOf('const SHOT'), src.indexOf('const HIT')), /[{ ,](\w+): (?:'|\[)/g).filter((n) => n !== 'def')) expect(WEAPONS[id] ?? BUILDINGS[id], id).toBeTruthy();
  });
});
