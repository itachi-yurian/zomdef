import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const store = new Map();
let coarse = true;
beforeEach(() => {
  store.clear(); coarse = true;
  vi.stubGlobal('sessionStorage', { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, String(v)) });
  vi.stubGlobal('window', { devicePixelRatio: 3, matchMedia: () => ({ matches: coarse }) });
  vi.stubGlobal('navigator', { userAgent: 'iPhone', platform: 'iPhone', maxTouchPoints: 5, hardwareConcurrency: 4, onLine: true });
});
afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); });

const { Pen, Sheet, SheetBank } = await import('../src/core/art/sheets.js');
const { drawPerson, headTop } = await import('../src/core/art/people.js');
const { BIG, LIFT, bodyPoint, muzzleAt } = await import('../src/core/art/looks.js');
const { Renderer, peopleTier, tierFor } = await import('../src/core/Renderer.js');
const { graphicsLevel, lowerAutoQuality, sharpness } = await import('../src/ui/Settings.js');

describe('people are easy to see', () => {
  it('on a phone they come from the big sheets, while the world stays light', () => {
    const scale = 0.65, dpr = sharpness({ quality: 'auto' }); // an iPhone held sideways
    expect(dpr).toBe(2);
    expect([tierFor('medium', dpr, scale), peopleTier('medium', dpr, scale)]).toEqual(['l', 'h']);
    expect([tierFor('low', 1, scale), peopleTier('low', 1, scale)]).toEqual(['l', 'l']);
    expect([tierFor('high', 2, 1.4), peopleTier('high', 2, 1.4)]).toEqual(['h', 'h']); // a big screen
  });

  it('and do not flip between the two on the border', () => {
    for (const s of [0.48, 0.5, 0.52]) for (const now of ['h', 'l']) expect(peopleTier('medium', 2, s, now), `${s} ${now}`).toBe(now);
  });

  it('loads them and the world in different sizes, and changes only what has to change', async () => {
    vi.stubGlobal('fetch', async (u) => ({ ok: true, blob: async () => ({}), json: async () => JSON.parse(readFileSync(new URL(`../src/assets/art/${/([hl])\.json/.exec(u)[1]}.json`, import.meta.url), 'utf8')) }));
    vi.stubGlobal('createImageBitmap', async () => ({ width: 8, height: 8, close() {} }));
    vi.stubGlobal('document', { createElement: () => ({ getContext: () => ({ drawImage() {}, getImageData: () => ({ data: new Uint8ClampedArray(8 * 8 * 4) }) }) }) });
    const bank = new SheetBank(), names = ['w_house0', 'p_legs', 'e_key'], sizes = () => names.map((n) => bank.get(n).tier), pass = () => vi.waitFor(() => { if (names.some((n) => bank.get(n).want)) throw new Error('not yet'); });
    bank.setTier('l', 'h');
    await bank.load(names);
    expect(sizes()).toEqual(['l', 'h', 'h']);
    bank.setTier('l', 'l'); await pass();
    expect(sizes()).toEqual(['l', 'l', 'l']);
    bank.setTier('h'); await pass();
    expect(sizes()).toEqual(['h', 'h', 'h']);
  });

  it('they are bigger around their feet, and whatever is drawn next is not', () => {
    const pen = new Pen(), at = [];
    pen.view(2, 30, 40);
    const sheet = { ready: true, at: () => 0, img: {} };
    pen.put = (ctx, sh, i, x, y) => at.push([pen.ox + pen.k * x, pen.oy + pen.k * y, pen.k]);
    pen.cell = pen.put;
    drawPerson(pen, {}, { sheet: () => sheet, upper: () => sheet, dye: { cell: () => null } }, { aim: 0, weapon: 'pistol', hat: 'none' }, 100, 50);
    expect(at[0]).toEqual([230, 140, 2 * BIG].map((v) => expect.closeTo(v))); // the legs: where they stand
    expect([pen.k, pen.ox, pen.oy]).toEqual([2, 30, 40]);
  });

  it('the flash is at the end of the barrel, also for somebody in a car and for a raider', () => {
    const at = (w, a, big) => { const q = muzzleAt(w, a, big); return [q.x, q.y]; };
    const [x, y] = at('assault_rifle', 0);
    expect(x).toBeGreaterThan(34);
    expect(Math.abs(y + LIFT)).toBeLessThan(2); // as high as the shots fly
    expect(at('assault_rifle', 0, 1)[0]).toBeCloseTo(x / BIG);
    const p = bodyPoint(0, 1.6, 22.4, 18.6), was = [p.x, p.y];
    expect(at('raider', 0)).toEqual(was);
  });
});

describe('the name over a head', () => {
  const man = JSON.parse(readFileSync(new URL('../src/assets/art/h.json', import.meta.url), 'utf8')), sheets = {}, art = { sheet: (n) => sheets[n], icon() {} };
  for (const n of ['p_head', 'p_hats']) { sheets[n] = new Sheet(n); sheets[n]._index(man[n]); sheets[n].f = man[n].f; sheets[n].s = man[n].s; }
  /** How high over the feet the name is written. */
  const name = (p) => {
    let up = null;
    const ctx = new Proxy({ measureText: () => ({ width: 40 }), fillText(t, x, y) { up = -y; } }, { get: (o, k) => o[k] ?? (() => {}), set: () => true });
    Renderer.prototype._overhead.call({ assets: art, pen: { world() {} }, showNames: true }, ctx, { x: 0, y: 0, name: 'Mika', connected: true, state: 0, ...p }, 0, 0.65);
    return up;
  };

  it('stands above every hat and all hair, and close to a bare head', () => {
    const hats = man.p_hats.a.map(([n]) => n), hair = ['short', 'buzz', 'spiky', 'beard', 'long', 'ponytail', 'bun', 'bob', 'pigtails', 'curly', 'beanie', 'none'];
    expect(name({ hat: 'ufo' })).toBeLessThan(55); // (its picture is still loading)
    for (const n in sheets) sheets[n].img = {};
    expect(hats.length).toBeGreaterThan(40);
    for (const style of hair) for (const hat of ['none', ...hats]) expect(name({ hat, style }), `${style} ${hat}`).toBeGreaterThan(headTop(art, { hat, style }) + 3);
    expect(headTop(art, { hat: 'ufo' })).toBeGreaterThan(60);
    expect(name({ hat: 'none', style: 'buzz' })).toBeLessThan(55);
    expect(name({ hat: 'ufo', zombie: true })).toBeLessThan(57); // who has turned wears no hat
  });
});

describe('the ring people stand on', () => {
  /** The colours it is drawn in, the clearest line last. */
  const ring = (p, { me = false, teams = false, foe = false } = {}) => {
    const colors = [], nothing = () => {}, ctx = new Proxy({ stroke() { colors.push(this.strokeStyle); } }, { get: (o, k) => o[k] ?? nothing });
    Renderer.prototype._ring.call({ _teams: teams, _foe: () => foe }, ctx, { x: 0, y: 0, aim: 0, dashCharge: 1, color: '#ff5a5f', ...p }, me, 0, false);
    return colors;
  };

  it('is red for an enemy, and never for a friend in a red shirt when teams fight each other', () => {
    expect(ring({}, { teams: true, foe: true }).at(-1)).toBe('#ff4a44');
    expect(ring({}, { teams: true })).toEqual(['#5cc8ff']);
    expect(ring({})).toEqual(['#ff5a5f']); // playing together it has the colour of the shirt
  });

  it('is bright under yourself, and fills up while the dash recharges', () => {
    const blue = 'rgba(123,232,255,0.95)';
    expect(ring({}, { me: true })).toContain('rgba(255,255,255,0.95)');
    expect(ring({}, { me: true })).not.toContain(blue);
    expect(ring({ dashCharge: 0.4 }, { me: true })).toContain(blue);
  });
});

describe('how sharp the picture is', () => {
  it('Auto goes down in small steps when a phone is too slow', () => {
    const s = { quality: 'auto' }, now = () => [graphicsLevel(s), sharpness(s)], steps = [now()];
    while (lowerAutoQuality(s)) steps.push(now());
    expect(steps).toEqual([['medium', 2], ['medium', 1.5], ['low', 1]]);
  });

  it('a screen without more pixels skips the step that would change nothing', () => {
    coarse = false; window.devicePixelRatio = 1;
    const s = { quality: 'auto' }, steps = [graphicsLevel(s)];
    while (lowerAutoQuality(s)) steps.push(graphicsLevel(s));
    expect(steps).toEqual(['high', 'medium', 'low']);
  });

  it('what somebody picks in Settings stays', () => {
    lowerAutoQuality({ quality: 'auto' });
    expect(['low', 'medium', 'high'].map((quality) => [graphicsLevel({ quality }), sharpness({ quality })])).toEqual([['low', 1], ['medium', 2], ['high', 2.5]]);
  });
});
