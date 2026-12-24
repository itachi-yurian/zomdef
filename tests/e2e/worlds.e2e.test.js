// Every mode in every world: the match starts and the picture is drawn, frame after frame, without an error in the browser.
import { createRequire } from 'node:module';
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { createServer } from 'vite';
import { createGameServer } from '../../backend/src/server.js';
import { ProgressTokens } from '../../backend/src/auth/ProgressTokens.js';
import { TestClient } from '../../backend/tests/helpers.js';
import { MODE_RULES, THEMES, WORLDS_VERSION, xpForLevel } from '../../shared/index.js';
import { played } from './helpers.js';

const { chromium } = createRequire(import.meta.url)('playwright');
const SECRET = 'e2e-secret', XP = xpForLevel(Math.max(...Object.values(THEMES).map((t) => t.level))); // (a level that opens every map)
const SHOTS = process.env.E2E_SHOTS || '/tmp/claude-0/s/155799717771/scratchpad/shots';

let backend, server, vite, browser, url;

beforeAll(async () => {
  backend = createGameServer({ port: 0, host: '127.0.0.1', corsOrigins: ['*'], progressSecret: SECRET });
  server = `http://127.0.0.1:${await backend.listen(0, '127.0.0.1')}`;
  process.env.VITE_BACKEND_URL = server;
  vite = await createServer({ root: 'frontend', server: { port: 0, host: '127.0.0.1' }, logLevel: 'error', configFile: 'frontend/vite.config.js' });
  await vite.listen();
  url = `http://127.0.0.1:${vite.httpServer.address().port}/`;
  browser = await chromium.launch();
});
afterAll(async () => { await browser?.close(); await vite?.close(); await backend?.close(); });

describe.each(Object.keys(THEMES))('the world "%s"', (theme) => {
  it.each(Object.keys(MODE_RULES))('is drawn in the mode "%s"', async (mode) => {
    const problems = [], ctx = await browser.newContext({ viewport: { width: 640, height: 400 } }), page = await ctx.newPage();
    page.on('console', (m) => m.type() === 'error' && problems.push(m.text()));
    page.on('pageerror', (e) => problems.push(e.message));
    await played(page, { 'zd.name': 'First', 'zd.progress': new ProgressTokens(SECRET).sign(XP), 'zd.xp': String(XP), 'zd.settings': JSON.stringify({ quality: 'high', sound: false, music: false }) }); // (every detail)
    const other = await TestClient.connect(server, 'Second', { maps: 1, worlds: WORLDS_VERSION });
    try {
      await page.goto(url);
      await page.waitForSelector('#btn-create');
      await page.evaluate((m) => window.__zd.menu.setMode(m), mode);
      await page.click('#btn-create');
      const code = (await page.textContent('#room-code')).trim();
      expect((await other.call('lobby:join', { code })).ok).toBe(true);
      await other.call('lobby:ready', { ready: true });
      expect(await page.evaluate((t) => window.__zd.socket.request('lobby:setTheme', { theme: t }), theme)).toMatchObject({ ok: true });
      await page.click('#btn-start:not([disabled])');
      await page.waitForFunction(() => window.__zd.game?.you);
      const { game } = backend.rooms.rooms.get(code);
      expect([game.mode, game.theme]).toEqual([mode, theme]);
      // water, ice and whatever else a world has: stand right beside it
      const spot = game.map.ponds?.[0], me = game.players.get(await page.evaluate(() => window.__zd.game.me));
      if (spot) { me.x = spot.x; me.y = spot.y + spot.r * 0.9; }
      await page.evaluate(() => { const r = window.__zd.game.renderer, draw = r.render.bind(r); window.__drawn = 0; r.render = (...a) => { draw(...a); window.__drawn++; }; });
      await page.waitForFunction(() => window.__drawn >= 12 && !document.querySelector('.curtain'), null, { timeout: 15000 }).catch(() => { throw new Error(`the picture stands still: ${problems[0] ?? 'no error in the browser'}`); });
      await page.screenshot({ path: `${SHOTS}/world-${theme}-${mode}.png` });
      expect(problems).toEqual([]);
    } finally { other.close(); await ctx.close(); }
  }, 40000);
});
