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

const { Pen, SheetBank } = await import('../src/core/art/sheets.js');
const { drawPerson } = await import('../src/core/art/people.js');
const { BIG, LIFT, bodyPoint, muzzleAt } = await import('../src/core/art/looks.js');
const { peopleTier, tierFor } = await import('../src/core/Renderer.js');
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
    vi.stubGlobal('fetch', async () => ({ ok: true, blob: async () => ({}) }));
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
