// The helicopter: riding there, getting in, flying off, "Rescued!", and watching the ones who are still down there.
import { createRequire } from 'node:module';
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { createServer } from 'vite';
import { createGameServer } from '../../backend/src/server.js';
import { HELI, VEHICLES } from '../../shared/index.js';
import { played } from './helpers.js';

const { chromium } = createRequire(import.meta.url)('playwright');
const SHOTS = process.env.E2E_SHOTS || '/tmp/claude-0/s/155799717771/scratchpad/shots';

let backend, vite, browser, url;
const problems = [];

beforeAll(async () => {
  backend = createGameServer({ port: 0, host: '127.0.0.1', corsOrigins: ['*'], progressSecret: 'e2e-secret' });
  process.env.VITE_BACKEND_URL = `http://127.0.0.1:${await backend.listen(0, '127.0.0.1')}`;
  vite = await createServer({ root: 'frontend', server: { port: 0, host: '127.0.0.1' }, logLevel: 'error', configFile: 'frontend/vite.config.js' });
  await vite.listen();
  url = `http://127.0.0.1:${vite.httpServer.address().port}/`;
  browser = await chromium.launch();
});
afterAll(async () => { await browser?.close(); await vite?.close(); await backend?.close(); });

async function open(name, opts = {}) {
  const ctx = await browser.newContext({ viewport: { width: 900, height: 560 }, ...opts }), page = await ctx.newPage();
  await played(page, { 'zd.settings': JSON.stringify({ quality: 'low' }) });
  page.on('console', (m) => m.type() === 'error' && problems.push(`[${name}] ${m.text()}`));
  page.on('pageerror', (e) => problems.push(`[${name}] ${e.message}`));
  await page.goto(url);
  await page.fill('#player-name', name);
  return { ctx, page };
}

/** The match has begun on all these pages. Nothing happens in it, and its helicopter stands on the pad. */
async function begun(pages) {
  await pages[0].click('#btn-start:not([disabled])');
  for (const p of pages) { await p.waitForFunction(() => window.__zd.game?.prediction); await p.waitForSelector('.curtain', { state: 'detached', timeout: 60000 }); }
  const { game } = backend.rooms.rooms.get(await pages[0].evaluate(() => window.__zd.game.code)), l = game.map.landing;
  for (const wm of game.waves.values()) wm.timer = 999;
  const who = (name) => [...game.players.values()].find((p) => p.name === name);
  const land = () => { game.heli.waveCleared(HELI.waves); game.heli.lands = game.tick_n + 2; game.event({ k: 'heli', at: game.heli.lands }); };
  return { game, l, who, land, beside: (p) => { p.x = l.x + 24; p.y = l.y + 82; } };
}
const card = (page) => page.waitForSelector('.results-card', { timeout: 12000 }).then(() => page.textContent('.results-card'));

describe('the helicopter', () => {
  it('on your own: ride there, get in, fly off, and you have won', async () => {
    const { ctx, page } = await open('Mika');
    await page.click('#btn-create'); await page.waitForSelector('#room-code');
    const { game, l, who, land, beside } = await begun([page]), me = who('Mika');
    expect(await page.evaluate(() => [window.__zd.game.heli.here, window.__zd.game.heli.at])).toEqual([false, 0]);
    land();
    await page.waitForFunction(() => window.__zd.game.heli.here);
    await page.waitForFunction(() => /helicopter has landed/.test(document.querySelector('#toasts')?.textContent ?? ''));
    // on a ride an arrow shows the way
    me.vehicles.motorcycle = VEHICLES.motorcycle.hp; me.dirty = true;
    await page.waitForFunction(() => window.__zd.game.you.veh.own.motorcycle);
    await page.keyboard.press('v');
    await page.waitForFunction(() => { const { way } = window.__zd.game.heli; return window.__zd.game.entities.get(window.__zd.game.me).vehicle === 1 && way.k === 1 && way.d > 7000; });
    // through the gas
    me.x = l.x - Math.cos(l.a) * 900; me.y = l.y - Math.sin(l.a) * 900;
    await page.waitForFunction(() => window.__zd.game.heli.way.d < 1000);
    await page.screenshot({ path: `${SHOTS}/heli-gas.png` });
    expect(me.health).toBe(me.maxHealth);
    beside(me);
    await page.waitForFunction(() => /get in the helicopter/.test(document.querySelector('.use-hint').textContent));
    // letting go too early: you stay
    await page.keyboard.down('e');
    await page.waitForFunction(() => window.__zd.game.heli.getIn > 0.2 && /Getting in/.test(document.querySelector('.use-hint').textContent), null, { polling: 16 });
    await page.keyboard.up('e');
    await page.waitForFunction(() => window.__zd.game.heli.getIn === 0);
    expect(me.rescued).toBe(false);
    await page.keyboard.down('e');
    await page.waitForFunction(() => window.__zd.game.rescued);
    await page.keyboard.up('e');
    expect(game.over).toBe(true); // (nobody is left)
    await page.waitForFunction(() => window.__zd.game.heli.view.h > 60);
    expect(await page.locator('.results-card').count()).toBe(0); // first you see it fly
    expect(await page.textContent('.state-overlay')).toMatch(/^Rescued!You won!/); expect(await page.isHidden('.spec-bar')).toBe(true); // (nobody to watch)
    await page.screenshot({ path: `${SHOTS}/heli-off.png` });
    const text = await card(page);
    expect(text).toMatch(/^Rescued!The helicopter got you out\./); expect(text).toContain('Back to Lobby');
    await page.click('#btn-results-lobby');
    await page.waitForSelector('#screen-lobby:not([hidden])');
    expect(problems.splice(0)).toEqual([]);
    await ctx.close();
  }, 90000);

  it('two players: whoever is in can watch the other, and the match goes on until nobody is left', async () => {
    const A = await open('Alice'), B = await open('Bobby', { viewport: { width: 740, height: 360 }, isMobile: true, hasTouch: true });
    await A.page.click('#btn-create'); await A.page.waitForSelector('#room-code');
    await B.page.fill('#join-code', (await A.page.textContent('#room-code')).trim()); await B.page.click('#btn-join'); await B.page.waitForSelector('#btn-ready'); await B.page.click('#btn-ready');
    const { game, who, land, beside } = await begun([A.page, B.page]), alice = who('Alice'), bobby = who('Bobby');
    land(); beside(alice);
    await A.page.waitForFunction(() => /get in the helicopter/.test(document.querySelector('.use-hint').textContent));
    await A.page.keyboard.down('e'); await A.page.waitForFunction(() => window.__zd.game.rescued); await A.page.keyboard.up('e');
    await B.page.waitForFunction(() => /Alice got away!/.test(document.querySelector('#toasts')?.textContent ?? ''));
    const own = await card(A.page);
    expect(own).toMatch(/^Rescued!The helicopter got you out after/); expect(own).toContain('Watch the others'); expect(own).not.toContain('Bobby');
    expect(game.over).toBe(false);
    await A.page.click('#btn-results-lobby');
    await A.page.waitForFunction(() => /You won\. The others are still playing\..*Bobby/s.test(document.querySelector('.state-overlay')?.textContent ?? ''));
    expect(await A.page.isHidden('#btn-start-wave')).toBe(true); expect(await B.page.isVisible('#btn-start-wave')).toBe(true); // (who watches has no say in it)
    await A.page.waitForFunction(() => { const g = window.__zd.game, b = [...g.entities.values()].find((p) => p.name === 'Bobby'); return Math.hypot(g.camera.x - b.x, g.camera.y - b.y) < 60; });
    await A.page.screenshot({ path: `${SHOTS}/heli-watch.png` });
    // Bobby does the same, with the button on the phone
    beside(bobby);
    await B.page.waitForFunction(() => /get in the helicopter/.test(document.querySelector('.use-hint').textContent));
    const b = await B.page.locator('#btn-use').boundingBox(), cdp = await B.ctx.newCDPSession(B.page);
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: b.x + b.width / 2, y: b.y + b.height / 2 }] });
    await B.page.waitForFunction(() => window.__zd.game.rescued);
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    for (const p of [A.page, B.page]) {
      const all = await card(p);
      expect(all).toMatch(/^Rescued!The helicopter got you out\. Your team/); expect(all).toContain('Alice'); expect(all).toContain('Bobby'); expect(all).toContain('Back to Lobby');
      expect(await p.locator('.results-card').count()).toBe(1);
    }
    await B.page.screenshot({ path: `${SHOTS}/heli-end.png` });
    await A.page.click('#btn-results-lobby'); await A.page.waitForSelector('#screen-lobby:not([hidden])');
    expect(problems.splice(0)).toEqual([]);
    await A.ctx.close(); await B.ctx.close();
  }, 90000);
});
