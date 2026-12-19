import { createRequire } from 'node:module';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { build, preview } from 'vite';
import { createGameServer } from '../../backend/src/server.js';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');

// A real production build (service worker + manifest are only emitted by `vite build`),
// served by `vite preview` against a real game server with short prep timers.
let backend, server, browser, url, outDir;
const problems = [];

function watch(page, label) {
  page.on('console', (m) => m.type() === 'error' && problems.push(`[${label}] console: ${m.text()}`));
  page.on('pageerror', (e) => problems.push(`[${label}] pageerror: ${e.message}`));
}

beforeAll(async () => {
  backend = createGameServer({ port: 0, host: '127.0.0.1', corsOrigins: ['*'], gameRules: { firstPrepSeconds: 12, prepSeconds: 12 } });
  const bport = await backend.listen(0, '127.0.0.1');
  process.env.VITE_BACKEND_URL = `http://127.0.0.1:${bport}`;
  outDir = mkdtempSync(join(tmpdir(), 'zd-dist-'));
  // Vitest sets NODE_ENV=test, which would make Vite build a non-production bundle (no service worker).
  const nodeEnv = process.env.NODE_ENV;
  process.env.NODE_ENV = 'production';
  await build({ root: 'frontend', mode: 'production', configFile: 'frontend/vite.config.js', logLevel: 'error', build: { outDir, emptyOutDir: true } });
  process.env.NODE_ENV = nodeEnv;
  server = await preview({ root: 'frontend', configFile: 'frontend/vite.config.js', logLevel: 'error', build: { outDir }, preview: { port: 0, host: '127.0.0.1' } });
  url = `http://127.0.0.1:${server.httpServer.address().port}/`;
  browser = await chromium.launch();
}, 120000);

afterAll(async () => {
  await browser?.close();
  await new Promise((r) => (server ? server.httpServer.close(r) : r()));
  await backend?.close();
  if (outDir) rmSync(outDir, { recursive: true, force: true });
});

describe('PWA (production build)', () => {
  it('serves a valid manifest with real 192/512 icons, including maskable ones', async () => {
    const ctx = await browser.newContext();
    const page = await ctx.newPage();
    await page.goto(url);
    const href = await page.getAttribute('link[rel="manifest"]', 'href');
    const res = await page.request.get(new URL(href, url).href);
    expect(res.ok()).toBe(true);
    const m = await res.json();
    expect(m.name).toBe('Zombie Defense');
    expect(m.short_name).toBe('Zombie Defense');
    expect(m.display).toBe('standalone');
    expect(m.start_url).toBeTruthy();
    const sizes = (purpose) => m.icons.filter((i) => (i.purpose || 'any').includes(purpose)).map((i) => i.sizes);
    expect(sizes('any')).toEqual(expect.arrayContaining(['192x192', '512x512']));
    expect(sizes('maskable')).toEqual(expect.arrayContaining(['192x192', '512x512']));
    for (const icon of m.icons) {
      const dims = await page.evaluate(async (src) => {
        const img = new Image(); img.src = src; await img.decode();
        return `${img.naturalWidth}x${img.naturalHeight}`;
      }, new URL(icon.src, url).href);
      expect(dims, icon.src).toBe(icon.sizes);
    }
    const apple = await page.getAttribute('link[rel="apple-touch-icon"]', 'href');
    expect((await page.request.get(new URL(apple, url).href)).ok()).toBe(true);
    await ctx.close();
  });

  it('registers a service worker that keeps the app shell available offline', async () => {
    const ctx = await browser.newContext();
    const page = await ctx.newPage();
    watch(page, 'sw');
    await page.goto(url);
    await page.evaluate(() => navigator.serviceWorker.ready.then(() => true));
    await page.reload(); // now controlled by the worker
    expect(await page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true);
    // the worker must never cache the multiplayer server or auth
    const cached = await page.evaluate(async () => {
      const urls = [];
      for (const k of await caches.keys()) for (const r of await (await caches.open(k)).keys()) urls.push(r.url);
      return urls;
    });
    expect(cached.length).toBeGreaterThan(3);
    expect(cached.every((u) => u.startsWith(new URL(url).origin))).toBe(true);
    expect(cached.some((u) => /socket\.io|supabase|\/api\//.test(u))).toBe(false);

    await ctx.setOffline(true);
    await page.reload();
    await page.waitForSelector('#btn-play');
    expect(await page.textContent('#menu-status')).toMatch(/offline/i);
    // an unknown page while offline shows the offline fallback, not the browser's error page
    await page.goto(url + 'some/missing/page');
    expect(await page.textContent('body')).toMatch(/offline|Zombie Defense/i);
    await ctx.setOffline(false);
    await ctx.close();
  });

  it('Settings > Application explains install honestly (no fake install button)', async () => {
    const ctx = await browser.newContext();
    const page = await ctx.newPage();
    await page.goto(url);
    await page.click('#btn-settings');
    await page.click('#stab-app');
    const card = page.locator('#install-card');
    await card.waitFor();
    const text = await card.textContent();
    // Headless Chromium never fires beforeinstallprompt, so no Install button may be offered.
    expect(await page.locator('#btn-install').count()).toBe(0);
    expect(text.length).toBeGreaterThan(20);

    // iPhone Safari: Share -> Add to Home Screen steps, still no install button.
    const ios = await browser.newContext({ userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1', viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
    const ip = await ios.newPage();
    await ip.goto(url);
    await ip.click('#btn-settings');
    await ip.click('#stab-app');
    const iosText = await ip.locator('#install-card').textContent();
    expect(iosText).toMatch(/Add to Home Screen/);
    expect(iosText).toMatch(/Share/);
    expect(await ip.locator('#btn-install').count()).toBe(0);
    await ios.close();

    // A captured beforeinstallprompt turns into a real Install button that calls prompt().
    await page.evaluate(() => {
      const e = new Event('beforeinstallprompt');
      e.prompt = () => { window.__prompted = true; return Promise.resolve(); };
      e.userChoice = Promise.resolve({ outcome: 'dismissed' });
      window.dispatchEvent(e);
    });
    await page.waitForSelector('#btn-install');
    await page.click('#btn-install');
    expect(await page.evaluate(() => window.__prompted)).toBe(true);
    await ctx.close();
  });
});

describe('mobile sizes', () => {
  const sizes = [[320, 568], [360, 640], [375, 667], [390, 844], [414, 896], [430, 932], [844, 390], [667, 375]];
  for (const [w, h] of sizes) {
    it(`${w}x${h}: menu, lobby and game fit with no horizontal scroll`, async () => {
      const ctx = await browser.newContext({ viewport: { width: w, height: h }, hasTouch: true, isMobile: true, deviceScaleFactor: 1 });
      const page = await ctx.newPage();
      watch(page, `${w}x${h}`);
      await page.goto(url);
      await page.fill('#player-name', 'Tiny');
      const noHScroll = () => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth);
      expect(await noHScroll()).toBe(true);
      await page.click('#btn-create');
      await page.waitForSelector('#room-code');
      expect(await noHScroll()).toBe(true);
      await page.click('#btn-start');
      await page.waitForFunction(() => window.__zd.game?.prediction);
      await page.waitForTimeout(300);
      expect(await noHScroll()).toBe(true);
      // every visible control lies fully on screen and is a usable touch target
      const bad = await page.evaluate(() => [...document.querySelectorAll('#hud button')].filter((b) => b.offsetParent).map((b) => ({ id: b.id || b.className, r: b.getBoundingClientRect() }))
        .filter(({ r }) => r.left < -1 || r.top < -1 || r.right > innerWidth + 1 || r.bottom > innerHeight + 1 || Math.min(r.width, r.height) < 40).map((o) => o.id));
      expect(bad).toEqual([]);
      await ctx.close();
    });
  }
});

describe('pre-wave countdown', () => {
  it('counts down the last seconds before a wave, then hides when the wave starts', async () => {
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 } });
    const page = await ctx.newPage();
    await page.goto(url);
    await page.fill('#player-name', 'Clock');
    await page.click('#btn-create');
    await page.waitForSelector('#btn-start:not([disabled])');
    await page.click('#btn-start');
    await page.waitForSelector('#wave-countdown:not([hidden])', { timeout: 15000 });
    const first = Number(await page.textContent('#wave-countdown .cd-num'));
    expect(first).toBeGreaterThan(0);
    expect(first).toBeLessThanOrEqual(10);
    expect(await page.textContent('#wave-countdown')).toMatch(/WAVE 1/i);
    await page.waitForTimeout(1600);
    expect(Number(await page.textContent('#wave-countdown .cd-num'))).toBeLessThan(first);
    await page.waitForSelector('#wave-countdown', { state: 'hidden', timeout: 15000 });
    expect(await page.evaluate(() => window.__zd.game.wave?.ph)).toBe(1);
    await ctx.close();
  });

  it('had no page errors or console errors', () => {
    expect(problems).toEqual([]);
  });
});
