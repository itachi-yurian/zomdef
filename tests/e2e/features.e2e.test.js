import { createRequire } from 'node:module';
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { createServer } from 'vite';
import { createGameServer } from '../../backend/src/server.js';
import { ProgressTokens } from '../../backend/src/auth/ProgressTokens.js';

const require = createRequire(import.meta.url);
const { chromium, devices } = require('playwright');
const SHOTS = process.env.E2E_SHOTS || '/tmp/claude-0/s/155799717771/scratchpad/shots';

let backend, vite, browser, url;
const problems = [];
function watch(page, label) {
  page.on('console', (m) => m.type() === 'error' && problems.push(`[${label}] console: ${m.text()}`));
  page.on('pageerror', (e) => problems.push(`[${label}] pageerror: ${e.message}`));
}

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

async function soloCoop(page, name) {
  await page.goto(url);
  await page.fill('#player-name', name);
  await page.click('#btn-create');
  await page.waitForSelector('#btn-start:not([disabled])');
  const code = (await page.textContent('#room-code')).trim();
  await page.click('#btn-start');
  await page.waitForFunction(() => window.__zd.game?.prediction && window.__zd.game.you);
  return backend.rooms.rooms.get(code).game;
}

describe('new features in the browser', () => {
  it('rude names are refused before connecting', async () => {
    const page = await browser.newPage();
    await page.goto(url);
    await page.fill('#player-name', 'Sh1t Lord');
    await page.click('#btn-play');
    await page.waitForSelector('.toast');
    expect(await page.locator('.toast').first().textContent()).toMatch(/different name/);
    await page.close();
  });

  it('new zombies, crossbow + grenade, quick chat, perk cards, looks in the match', async () => {
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 } });
    const page = await ctx.newPage();
    watch(page, 'desk');
    // a player who has earned level 21 picks some looks first
    await page.goto(url);
    await page.evaluate((t) => { localStorage.setItem('zd.progress', t); localStorage.setItem('zd.xp', '250000'); localStorage.setItem('zd.look', JSON.stringify({ hat: 'viking', color: 'navy', skin: 'gold' })); }, new ProgressTokens('e2e-secret').sign(250000));
    const room = await soloCoop(page, 'Looker');
    const me = [...room.players.values()][0];
    expect(me).toMatchObject({ hat: 'viking', skin: 'gold', color: '#3d5afe' });
    expect(await page.evaluate(() => { const g = window.__zd.game, p = g.entities.get(g.me); return [p.hat, p.wskin]; })).toEqual(['viking', 'gold']);

    // zombies of the three new types in front of the player
    for (const [t, dx, dy] of [['crawler', 120, -60], ['shielder', 150, 0], ['splitter', 130, 70]]) { const z = room.zsys.spawn(t, 'coop', me.x + dx, me.y + dy); z.aim = Math.PI; z.cd = 99; }
    for (const z of room.zombies.values()) z.tp = null;
    me.giveWeapon('crossbow'); me.giveWeapon('grenade'); me.reserve.bolt = 30; me.reserve.grenade = 6;
    await page.waitForTimeout(400);
    expect(await page.locator('#hotbar .slot').count()).toBe(6);
    expect(await page.textContent('#hotbar .slot[data-w="grenade"] .k')).toBe('6'); // keys follow the weapons you own
    await page.keyboard.press('Digit5');
    await page.waitForFunction(() => window.__zd.game.you.cur === 'crossbow');
    await page.screenshot({ path: `${SHOTS}/f1-new-zombies.png` });
    await page.evaluate(() => window.__zd.game.camera.setZoom(2.6));
    await page.waitForTimeout(500);
    await page.screenshot({ path: `${SHOTS}/f1b-closeup.png` });
    await page.evaluate(() => window.__zd.game.camera.setZoom(1));

    // quick chat: button -> phrase -> bubble over our head
    await page.click('#btn-chat');
    await page.click('#chat-panel [data-chat="0"]');
    await page.waitForFunction(() => { const g = window.__zd.game; return g.entities.get(g.me).chat?.text === 'Help!'; });
    await page.waitForTimeout(150);
    await page.screenshot({ path: `${SHOTS}/f2-chat.png` });

    // perk offer after a cleared wave
    room.offerPerk(me);
    await page.waitForSelector('#perk-box:not([hidden]) .perk-card');
    await page.screenshot({ path: `${SHOTS}/f3-perks.png` });
    const pick = await page.getAttribute('#perk-box .perk-card', 'data-perk');
    await page.click('#perk-box .perk-card');
    await page.waitForSelector('#perk-box', { state: 'hidden' });
    expect(me.perks[pick]).toBe(1);

    // throw a grenade at the group
    await page.keyboard.press('Digit6');
    await page.waitForFunction(() => window.__zd.game.you.cur === 'grenade');
    const hpBefore = [...room.zombies.values()].reduce((a, z) => a + z.hp, 0);
    const s = await page.evaluate(() => { const g = window.__zd.game, p = g.entities.get(g.me); return { x: g.camera.worldToScreenX(p.x + 140), y: g.camera.worldToScreenY(p.y) }; });
    await page.mouse.move(s.x, s.y);
    await page.mouse.down(); await page.waitForTimeout(400); await page.mouse.up(); // the weapon switch has a 0.2 s delay
    await page.waitForTimeout(220);
    await page.screenshot({ path: `${SHOTS}/f4-grenade.png` });
    await page.waitForTimeout(700);
    const hpAfter = [...room.zombies.values()].reduce((a, z) => a + z.hp, 0);
    expect(hpAfter).toBeLessThan(hpBefore);
    expect(problems).toEqual([]);
    await ctx.close();
  });

  it('Customize screen: level, locked items, choosing a look (phone)', async () => {
    const ctx = await browser.newContext({ ...devices['iPhone 13'] });
    const page = await ctx.newPage();
    watch(page, 'phone');
    await page.goto(url);
    await page.evaluate((t) => { localStorage.setItem('zd.progress', t); localStorage.setItem('zd.xp', '3200'); }, new ProgressTokens('e2e-secret').sign(3200));
    await page.reload();
    expect(await page.textContent('#btn-customize .lvl-pip')).toBe('Lv 4');
    await page.click('#btn-customize');
    await page.waitForSelector('.customize');
    expect(await page.locator('.look-tile.locked').count()).toBeGreaterThan(5);
    expect(await page.isDisabled('[data-look="hat:crown"]')).toBe(true);
    await page.click('[data-look="hat:bandana"]');
    await page.click('[data-look="color:teal"]');
    await page.waitForTimeout(150);
    await page.screenshot({ path: `${SHOTS}/f5-customize-phone.png` });
    expect(JSON.parse(await page.evaluate(() => localStorage.getItem('zd.look')))).toMatchObject({ hat: 'bandana', color: 'teal' });
    expect(problems).toEqual([]);
    await ctx.close();
  });

  it('perk cards fit an iPhone in landscape', async () => {
    const ctx = await browser.newContext({ ...devices['iPhone 13 landscape'] });
    const page = await ctx.newPage();
    watch(page, 'land');
    const room = await soloCoop(page, 'Thumbs');
    room.offerPerk([...room.players.values()][0]);
    await page.waitForSelector('#perk-box:not([hidden]) .perk-card');
    await page.waitForTimeout(300);
    const box = await page.locator('#perk-box').boundingBox();
    const vp = page.viewportSize();
    expect(box.y).toBeGreaterThanOrEqual(0);
    expect(box.y + box.height).toBeLessThanOrEqual(vp.height);
    await page.click('#btn-chat');
    await page.waitForTimeout(200);
    await page.screenshot({ path: `${SHOTS}/f7-phone-landscape.png` });
    expect(problems).toEqual([]);
    await ctx.close();
  });

  it('guest earns XP at match end and the token is stored', async () => {
    const page = await browser.newPage();
    watch(page, 'xp');
    await page.goto(url);
    await page.evaluate(() => localStorage.clear());
    const room = await soloCoop(page, 'Grinder');
    [...room.players.values()][0].xpEarned = 500;
    room.buildings.damage(room.buildings.coreOf('coop'), 1e6, null);
    await page.waitForFunction(() => Number(localStorage.getItem('zd.xp')) === 500);
    expect(await page.evaluate(() => localStorage.getItem('zd.progress'))).toMatch(/\./);
    await page.waitForSelector('.toast');
    await page.screenshot({ path: `${SHOTS}/f6-levelup.png` });
    expect(problems).toEqual([]);
    await page.close();
  });
});
