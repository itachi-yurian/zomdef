import { readFileSync } from 'node:fs';
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { BLOCK_MAX, CLAN_REPORTS, FAIR_RULES, MIN_AGE, REPORT_DAYS, REPORTS, VERDICTS } from '@zd/shared';

const store = new Map();
vi.stubGlobal('localStorage', { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k) });
const fresh = async () => { vi.resetModules(); return import('../src/auth/fairStore.js'); };
const { ago, reasons } = await import('../src/ui/Owner.js');
const { chatOffText, errorText } = await import('../src/ui/dom.js');
const page = (name) => readFileSync(new URL(`../public/${name}`, import.meta.url), 'utf8');
afterAll(() => vi.unstubAllGlobals());
beforeEach(() => store.clear());

const word = (kind, letter) => kind + letter.repeat(32), GUS = word('g', 'a'), ANN = word('a', 'b'), BEN = word('a', 'c');

describe('the rules', () => {
  it('are asked for once, and again when they change', async () => {
    const { rulesAgreed, agreeToRules } = await fresh();
    expect(rulesAgreed()).toBe(false);
    agreeToRules();
    expect(rulesAgreed()).toBe(true);
    store.set('zd.rules', String(FAIR_RULES - 1));
    expect(rulesAgreed()).toBe(false);
    store.set('zd.rules', 'yes');
    expect(rulesAgreed()).toBe(false);
  });

  it('both pages say what the game does', () => {
    const rules = page('rules.html'), privacy = page('privacy.html');
    for (const [name, text] of [['rules', rules], ['privacy', privacy]]) {
      expect(text, name).toContain(`${MIN_AGE} or older`);
      expect(text, name).toMatch(/class="back" href="\/"/);
      expect(text, name).not.toMatch(/<script/i);
    }
    expect(rules).toContain('href="/privacy.html"'); expect(privacy).toContain('href="/rules.html"');
    expect(privacy).toContain(`after ${REPORT_DAYS} days`);
    expect(privacy).toContain('id="delete"'); // (the store links there)
  });
});

describe('whom somebody has blocked', () => {
  it('a guest\'s list stays on the device and goes along when they connect', async () => {
    let { blockStore } = await fresh();
    expect([blockStore.list, blockStore.words(false)]).toEqual([[], undefined]);
    blockStore.set(GUS, 'Gus', true, true);
    blockStore.set(ANN, 'Ann', true, true);
    ({ blockStore } = await fresh()); // another day
    expect(blockStore.words(false)).toEqual([ANN, GUS]);
    expect([blockStore.named('ann'), blockStore.named('Gus'), blockStore.named('Ben')]).toEqual([true, false, false]); // (only accounts are the same person by their name)
    blockStore.set(ANN, 'Ann', false);
    expect(blockStore.words(false)).toEqual([GUS]);
  });

  it('an account\'s list comes from the server; what they blocked as a guest is handed over', async () => {
    const { blockStore } = await fresh();
    blockStore.set(GUS, 'Gus', true, true); // as a guest
    expect(blockStore.words(true)).toEqual([GUS]);
    blockStore.sync([BEN]); // signed in: the server doesn't know about Gus yet
    expect(blockStore.list).toEqual([{ k: BEN, n: '' }, { k: GUS, n: 'Gus', g: 1 }]);
    blockStore.sync([BEN, GUS]); // now it does
    expect(blockStore.list).toEqual([{ k: BEN, n: '' }, { k: GUS, n: 'Gus' }]);
    expect(blockStore.words(true)).toBeUndefined();
    blockStore.sync([]); // unblocked on another device
    expect(blockStore.list).toEqual([]);
  });

  it('nothing on the device can keep somebody from connecting', async () => {
    for (const bad of ['', 'null', '{}', '[1,null,"x"]', '[{"k":"gxyz","n":"?"}]', '[{"k":5}]']) {
      store.set('zd.blocked', bad);
      const { blockStore } = await fresh();
      expect([bad, blockStore.words(false)]).toEqual([bad, undefined]);
    }
    store.set('zd.blocked', JSON.stringify(Array.from({ length: BLOCK_MAX + 20 }, (_, i) => ({ k: `g${[...i.toString(16).padStart(32, '0')].map((c) => 'abcdefghijklmnop'[parseInt(c, 16)]).join('')}`, n: 'x' }))));
    const { blockStore } = await fresh();
    expect(blockStore.words(false)).toHaveLength(BLOCK_MAX);
  });
});

describe('the words around it', () => {
  it('how long ago, and why', () => {
    const now = 1e12, min = 60e3;
    expect([0, 1, 59, 60, 47 * 60, 48 * 60, 90 * 24 * 60].map((m) => ago(now - m * min, now))).toEqual(['just now', '1 min ago', '59 min ago', '1 h ago', '47 h ago', '2 days ago', '90 days ago']);
    expect(ago(now + 5000, now)).toBe('just now'); // (another clock)
    expect(reasons({ name: 1, chat: 3 })).toBe('Bad chat ×3, Bad name');
  });

  it('short enough for a phone', () => {
    for (const [text, more] of Object.values(REPORTS)) expect([text.length <= 20, more.length <= 70], text).toEqual([true, true]);
    for (const [text] of Object.values(VERDICTS)) expect(text.length, text).toBeLessThanOrEqual(20);
    expect(CLAN_REPORTS.every((id) => REPORTS[id])).toBe(true);
  });

  it('every answer of the server is explained', () => {
    const other = errorText('something_new');
    for (const e of ['rules_first', 'chat_off', 'that_is_you', 'too_many_reports', 'too_many_blocked', 'you_blocked_them', 'wrong_code', 'code_used', 'not_the_owner', 'no_report', 'shut_out']) expect([e, errorText(e) !== other && !errorText(e).includes('_')]).toEqual([e, true]);
    expect(chatOffText(0)).toMatch(/off/);
    expect(chatOffText(Date.now() + 86400e3)).toMatch(/until/);
  });
});
