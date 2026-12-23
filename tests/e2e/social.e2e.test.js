import { createRequire } from 'node:module';
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { createServer } from 'vite';
import { createGameServer } from '../../backend/src/server.js';
import { ProgressTokens } from '../../backend/src/auth/ProgressTokens.js';
import { EMOTES, LEVELS_WITH_LOOKS, SEASON_TIERS, canEmote, levelForXp, seasonAt, xpForLevel } from '../../shared/index.js';

const require = createRequire(import.meta.url);
const { chromium, devices } = require('playwright');
const SHOTS = process.env.E2E_SHOTS || '/tmp/claude-0/s/155799717771/scratchpad/shots';

let backend, vite, browser, url;
const problems = [];
const tokens = new ProgressTokens('e2e-secret');

beforeAll(async () => {
  backend = createGameServer({ port: 0, host: '127.0.0.1', corsOrigins: ['*'], reconnectGraceMs: 5000, progressSecret: 'e2e-secret', resultsLingerMs: 500 });
  const bport = await backend.listen(0, '127.0.0.1');
  process.env.VITE_BACKEND_URL = `http://127.0.0.1:${bport}`;
  vite = await createServer({ root: 'frontend', server: { port: 0, host: '127.0.0.1' }, logLevel: 'error', configFile: 'frontend/vite.config.js' });
  await vite.listen();
  url = `http://127.0.0.1:${vite.httpServer.address().port}/`;
  browser = await chromium.launch();
});
afterAll(async () => { await browser?.close(); await vite?.close(); await backend?.close(); });

/** Somebody who has already played for this much xp. `season`: how far they are in it. */
async function open(name, opts, xp = 0, { look = null, coins = 0, season = null } = {}) {
  const ctx = await browser.newContext(opts), page = await ctx.newPage();
  const had = { 'zd.tut': '1', 'zd.tree': '1', ...(xp && { 'zd.progress': tokens.sign(xp, 0, coins, [], season, levelForXp(xp)), 'zd.xp': String(xp), 'zd.coins': String(coins) }), ...(look && { 'zd.look': JSON.stringify(look) }) };
  await page.addInitScript((l) => { for (const [k, v] of Object.entries(l)) if (!localStorage.getItem(k)) localStorage.setItem(k, v); }, had);
  page.on('console', (m) => m.type() === 'error' && problems.push(`[${name}] console: ${m.text()}`));
  page.on('pageerror', (e) => problems.push(`[${name}] pageerror: ${e.message}`));
  await page.goto(url);
  await page.fill('#player-name', name);
  return { ctx, page, name };
}
/** What `page` sees of the player called `name`. */
const sees = (page, name) => page.evaluate((n) => { const p = [...window.__zd.game.entities.values()].find((x) => x.name === n); return { move: p.move?.e.id ?? null, at: p.move?.at ?? null, nm: p.nm, trail: p.trail }; }, name);
const doing = (page, name, id) => page.waitForFunction(([n, m]) => ([...window.__zd.game.entities.values()].find((x) => x.name === n)?.move?.e.id ?? null) === m, [name, id], { timeout: 5000 });
const inside = async (page, sel) => {
  const b = await page.locator(sel).boundingBox(), v = page.viewportSize();
  expect(b.x, sel).toBeGreaterThanOrEqual(0); expect(b.y, sel).toBeGreaterThanOrEqual(0);
  expect(b.x + b.width, sel).toBeLessThanOrEqual(v.width + 0.5); expect(b.y + b.height, sel).toBeLessThanOrEqual(v.height + 0.5);
};
/** Pictures that are shown wider or taller than they were painted. */
const squeezed = (page) => page.evaluate(() => [...document.querySelectorAll('canvas.look-pic')].filter((c) => c.offsetWidth && Math.abs((c.offsetWidth / c.offsetHeight) / (c.width / c.height) - 1) > 0.05).map((c) => `${c.className} ${c.offsetWidth}x${c.offsetHeight}`));

describe('together', () => {
  it('two friends, one with a PC and one with a phone: they dance in step, and swap wood for a weapon', async () => {
    const A = await open('Dancer', { viewport: { width: 1280, height: 720 } }, xpForLevel(LEVELS_WITH_LOOKS), { look: { name: 'name_neon', trail: 'paw_trail' } });
    const B = await open('Buddy', { ...devices['iPhone 13'] });
    await A.page.click('#btn-create');
    await A.page.waitForSelector('#room-code');
    const code = (await A.page.textContent('#room-code')).trim();
    await B.page.fill('#join-code', code);
    await B.page.click('#btn-join');
    await B.page.click('#btn-ready');
    await A.page.click('#btn-start:not([disabled])');
    for (const p of [A.page, B.page]) await p.waitForFunction(() => window.__zd.game?.prediction && window.__zd.game.you && !document.querySelector('.curtain'));
    const { game } = backend.rooms.rooms.get(code), [a, b] = ['Dancer', 'Buddy'].map((n) => [...game.players.values()].find((p) => p.name === n));

    // --- what high levels give is seen by the other one, too
    expect(await sees(B.page, 'Dancer')).toMatchObject({ nm: 'name_neon', trail: 'paw_trail' });

    // --- a dance: chosen from the little window, seen by both, over when you walk
    await A.page.click('#btn-emotes');
    await inside(A.page, '#emote-panel');
    expect(await A.page.locator('.emote-tile').count()).toBe(EMOTES.filter((e) => canEmote(e.id, LEVELS_WITH_LOOKS, [])).length);
    await A.page.click('[data-emote="disco"]');
    expect(await A.page.locator('#emote-panel').isVisible()).toBe(false);
    await doing(A.page, 'Dancer', 'disco');
    await doing(B.page, 'Dancer', 'disco');
    const [mine, theirs] = await Promise.all([sees(A.page, 'Dancer'), sees(B.page, 'Dancer')]);
    expect(Math.abs(mine.at - theirs.at)).toBeLessThan(0.2); // the same step on both screens (asked at nearly the same moment)
    await A.page.screenshot({ path: `${SHOTS}/so1-dance.png` });
    await A.page.keyboard.down('d'); await A.page.waitForTimeout(250); await A.page.keyboard.up('d');
    await doing(A.page, 'Dancer', null);
    await doing(B.page, 'Dancer', null);

    // --- the phone: a few to begin with, the next one says at which level it comes
    await B.page.tap('#btn-emotes');
    await inside(B.page, '#emote-panel');
    expect(await B.page.locator('.emote-tile:not(.locked)').count()).toBe(EMOTES.filter((e) => canEmote(e.id, 1, [])).length);
    expect(await B.page.locator('.emote-tile.locked').textContent()).toMatch(/Lv \d/);
    await B.page.tap('[data-emote="wave"]');
    await doing(A.page, 'Buddy', 'wave');
    await doing(A.page, 'Buddy', null); // a gesture ends by itself

    // --- a trade: ask, yes, both see the same deal
    b.x = a.x + 70; b.y = a.y;
    b.giveWeapon('shotgun');
    a.dirty = b.dirty = true;
    game.poolOf(a).res.wood = 60;
    const had = game.poolOf(b).res.wood;
    await A.page.waitForFunction(() => { const g = window.__zd.game, o = [...g.entities.values()].find((p) => p.name === 'Buddy'), me = g.entities.get(g.me); return Math.hypot(o.x - me.x, o.y - me.y) < 100 && g.you.res.wood === 60; });
    await A.page.keyboard.press('x');
    await A.page.click(`[data-ask="${b.id}"]`);
    const asked = B.page.locator('.toast', { hasText: 'Dancer wants to trade' });
    await asked.waitFor({ timeout: 5000 });
    await asked.locator('button', { hasText: 'Yes' }).tap();
    for (const { page } of [A, B]) await page.waitForSelector('.trade-deal');
    await B.page.screenshot({ path: `${SHOTS}/so2-trade.png` });
    const wood = '.trade-stock [data-side="give"] [data-good="wood"]';
    for (let i = 0; i < 2; i++) await A.page.click(wood);
    await B.page.tap('.trade-stock [data-side="give"] [data-good="w_shotgun"]');
    await A.page.waitForSelector('.trade-box[data-side="get"] [data-good="w_shotgun"]');
    await B.page.waitForFunction(() => document.querySelector('.trade-box[data-side="get"] [data-good="wood"] b')?.textContent === '20');
    expect([...game.trades.of(a).give.values()]).toEqual([{ wood: 20 }, { w_shotgun: 1 }]);
    // one yes is not enough, and a change takes it back
    await A.page.click('#btn-trade-yes:not([disabled])');
    await B.page.waitForSelector('.trade-box[data-side="get"].ok');
    await A.page.click(wood);
    await B.page.waitForSelector('.trade-box[data-side="get"]:not(.ok)');
    expect(a.weapons.has('shotgun')).toBe(false);
    await B.page.waitForFunction(() => document.querySelector('.trade-box[data-side="get"] [data-good="wood"] b')?.textContent === '30');
    await A.page.click('#btn-trade-yes:not([disabled])');
    await B.page.tap('#btn-trade-yes:not([disabled])');
    await A.page.locator('.toast', { hasText: 'Buddy gave you Shotgun' }).waitFor({ timeout: 5000 });
    await B.page.locator('.toast', { hasText: 'Dancer gave you 30 Wood' }).waitFor({ timeout: 5000 });
    expect([a.weapons.has('shotgun'), b.weapons.has('shotgun'), game.poolOf(a).res.wood, game.poolOf(b).res.wood]).toEqual([true, false, 30, had + 30]);
    for (const { page } of [A, B]) expect(await page.locator('.trade-deal').isVisible()).toBe(false); // the window closes by itself
    await A.page.waitForFunction(() => window.__zd.game.you.owned.includes('shotgun') && window.__zd.game.you.res.wood === 30);

    // --- somebody who walks away ends it, and nothing changes hands
    await A.page.waitForTimeout(3000); // (you can ask the same friend again after a moment)
    await A.page.keyboard.press('x');
    await A.page.click(`[data-ask="${b.id}"]:not([disabled])`);
    await asked.locator('button', { hasText: 'Yes' }).tap();
    await A.page.waitForSelector('.trade-deal');
    await A.page.click(wood);
    b.x += 400;
    await A.page.locator('.toast', { hasText: 'Too far apart' }).waitFor({ timeout: 5000 });
    expect(game.poolOf(a).res.wood).toBe(30);
    await A.ctx.close(); await B.ctx.close();
  }, 90000);

  it('the season has fifty steps, the levels go up to a hundred, and dances can be tried on (phone)', async () => {
    const n = seasonAt(Date.now()).n;
    const { ctx, page } = await open('Collector', { ...devices['iPhone 13'] }, xpForLevel(42), { coins: 700, season: { n, xp: 40000, tier: 0 } });
    // --- the season page
    await page.waitForFunction(() => document.querySelector('.lvl-pip')?.textContent.includes('42'));
    await page.locator('#btn-season:visible, #btn-season-mini:visible').first().tap();
    await page.waitForSelector('.season-track');
    expect(await page.locator('.season-step[data-step]').count()).toBe(SEASON_TIERS);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    expect(await squeezed(page)).toEqual([]);
    await page.screenshot({ path: `${SHOTS}/so3-season.png` });
    await page.keyboard.press('Escape');
    // --- the levels page: every level has something, the ten you are in is open
    await page.locator('#btn-levels:visible, #btn-levels-mini:visible').first().tap();
    await page.waitForSelector('.lv-step.next[data-level="43"]');
    expect(await page.locator('.lv-step:visible').count()).toBe(10);
    await page.locator('.lv-ten').last().locator('summary').tap();
    await page.waitForSelector('.lv-step[data-level="100"]');
    await page.evaluate(() => { for (const d of document.querySelectorAll('.lv-ten')) d.open = true; });
    expect(await squeezed(page)).toEqual([]);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await page.keyboard.press('Escape');
    // --- the wardrobe: a dance can be watched before you have it, a trail and a coloured name are put on
    await page.locator('#btn-customize').tap();
    await page.locator('.look-tabs [data-tab="emote"]').tap();
    expect(await page.locator('.look-tile').count()).toBe(EMOTES.filter((e) => !e.gift).length + 1); // (of the monthly ones only this month's)
    expect(await squeezed(page)).toEqual([]);
    await page.locator('.look-tabs [data-tab="name"]').tap();
    await page.locator('.look-tile:not(.locked)').nth(1).tap();
    await page.locator('.look-tabs [data-tab="trail"]').tap();
    await page.locator('.look-tile:not(.locked)').nth(1).tap();
    const look = await page.evaluate(() => JSON.parse(localStorage.getItem('zd.look')));
    expect(look.name).toMatch(/^name_/); expect(look.trail).toMatch(/_trail$|^trail_/);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await ctx.close();
  }, 60000);

  it('without errors in the browser', () => expect(problems).toEqual([]));
});
