import { createRequire } from 'node:module';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { build, preview } from 'vite';
import { createGameServer } from '../../backend/src/server.js';
import { played } from './helpers.js';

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

/** A browser of somebody who played here before: straight to the menu. */
const context = async (opts) => played(await browser.newContext(opts));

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
    const ctx = await context();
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
    const ctx = await context();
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

    const seen = problems.length;
    await ctx.setOffline(true);
    await page.reload();
    await page.waitForSelector('#link-again'); // the connect screen, which waits for the network
    expect(await page.textContent('.link-text')).toMatch(/offline/i);
    // an unknown page while offline shows the offline fallback, not the browser's error page
    await page.goto(url + 'some/missing/page');
    expect(await page.textContent('body')).toMatch(/offline|Zombie Defense/i);
    await ctx.close();
    // (the browser logs every download that is not kept yet, some of them late)
    problems.splice(seen, problems.length - seen, ...problems.slice(seen).filter((p) => !/ERR_INTERNET_DISCONNECTED|ERR_FAILED/.test(p)));
  });

  it('Settings > Application explains install honestly (no fake install button)', async () => {
    const ctx = await context();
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
    const ios = await context({ userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1', viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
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
      const ctx = await context({ viewport: { width: w, height: h }, hasTouch: true, isMobile: true, deviceScaleFactor: 1 });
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
    const ctx = await context({ viewport: { width: 1280, height: 720 } });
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
    expect(await page.textContent('#hud-wave')).toMatch(/wave 1/i); // it counts in the wave panel, nothing pops up over the game
    const box = await page.locator('#wave-countdown').boundingBox();
    expect(box.y + box.height).toBeLessThan(720 * 0.2);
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

const SHOTS = process.env.E2E_SHOTS || '/tmp/claude-0/s/155799717771/scratchpad/shots';
const PHONE = { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, deviceScaleFactor: 1 };

async function soloMatch(name, opts = PHONE) {
  const ctx = await context(opts);
  const page = await ctx.newPage();
  watch(page, name);
  await page.goto(url);
  await page.fill('#player-name', name);
  await page.click('#btn-create');
  await page.waitForSelector('#btn-start:not([disabled])');
  await page.click('#btn-start');
  await page.waitForFunction(() => window.__zd.game?.prediction && window.__zd.game.you);
  await page.waitForTimeout(300);
  return { ctx, page };
}
const hudProblems = (page) => page.evaluate(() => [...document.querySelectorAll('#hud button, #hud .panel, #joystick')].filter((b) => b.offsetParent).map((b) => ({ id: b.id || b.className, r: b.getBoundingClientRect() }))
  .filter(({ r }) => r.left < -1 || r.top < -1 || r.right > innerWidth + 1 || r.bottom > innerHeight + 1).map((o) => o.id));

describe('phone: rotation, settings, invites, reconnecting', () => {
  it('rotating mid-match re-lays out the HUD and canvas (portrait -> landscape -> portrait)', async () => {
    const { ctx, page } = await soloMatch('Spin');
    const state = () => page.evaluate(() => ({
      w: innerWidth, canvas: document.querySelector('#game-canvas').getBoundingClientRect().width,
      portrait: document.body.classList.contains('touch-portrait'),
      waveInLeft: !!document.querySelector('.hud-left #hud-wave'),
      scroll: document.documentElement.scrollWidth > innerWidth || document.documentElement.scrollHeight > innerHeight,
    }));
    let s = await state();
    expect(s.portrait).toBe(true);
    expect(s.waveInLeft).toBe(true);
    await page.setViewportSize({ width: 844, height: 390 });
    await page.waitForTimeout(300);
    s = await state();
    expect(s).toMatchObject({ w: 844, canvas: 844, portrait: false, waveInLeft: false, scroll: false });
    expect(await hudProblems(page)).toEqual([]);
    await page.screenshot({ path: `${SHOTS}/rotate-landscape.png` });
    await page.setViewportSize({ width: 390, height: 844 });
    await page.waitForTimeout(300);
    s = await state();
    expect(s).toMatchObject({ w: 390, canvas: 390, portrait: true, waveInLeft: true, scroll: false });
    expect(await hudProblems(page)).toEqual([]);
    await ctx.close();
  });

  it('Graphics effects/shadows switches and joystick sensitivity change the running game', async () => {
    const { ctx, page } = await soloMatch('Tweak', { ...PHONE, viewport: { width: 844, height: 390 } });
    await page.evaluate(() => { window.__zd.settings.quality = 'high'; window.dispatchEvent(new CustomEvent('zd:settings')); });
    expect(await page.evaluate(() => [window.__zd.game.effects.low, window.__zd.game.renderer.shadows])).toEqual([false, true]);
    await page.click('#btn-pause');
    await page.click('.dialog >> text=Settings');
    await page.click('#stab-graphics');
    await page.click('label[for="set-particles"]');
    await page.click('label[for="set-shadows"]');
    expect(await page.evaluate(() => [window.__zd.game.effects.low, window.__zd.game.renderer.shadows])).toEqual([true, false]);
    await page.click('#stab-controls');
    await page.screenshot({ path: `${SHOTS}/settings-controls-landscape.png` });
    // same 20px drag: higher sensitivity moves faster
    const mag = (sens) => page.evaluate((v) => {
      const i = window.__zd.game.input; i.settings.stickSens = v;
      const saved = { ...i.stick }; Object.assign(i.stick, { ox: 0, oy: 0, x: 20, y: 0 });
      const m = i._stickVec().mag; Object.assign(i.stick, saved); return m;
    }, sens);
    const [lo, mid, hi] = [await mag(0.6), await mag(1), await mag(1.6)];
    expect(lo).toBeLessThan(mid);
    expect(mid).toBeLessThan(hi);
    // the slider in Controls writes the same setting
    await page.locator('#set-stickSens').fill('1.4');
    expect(await page.evaluate(() => JSON.parse(localStorage.getItem('zd.settings')).stickSens)).toBe(1.4);
    await ctx.close();
  });

  it('an invite link opened in the installed (home-screen) app joins the right room', async () => {
    const host = await context();
    const H = await host.newPage();
    await H.goto(url);
    await H.fill('#player-name', 'Hosty');
    await H.click('#btn-create');
    await H.waitForSelector('#room-code');
    const code = (await H.textContent('#room-code')).trim();

    const ctx = await context({ ...PHONE, userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1' });
    const page = await ctx.newPage();
    watch(page, 'standalone');
    // Chromium can't emulate display-mode: standalone, so use the iOS home-screen signal instead
    await ctx.addInitScript(() => Object.defineProperty(Navigator.prototype, 'standalone', { get: () => true }));
    await page.goto(url);
    await page.evaluate(() => localStorage.setItem('zd.name', 'Guesty')); // a returning player: the name is remembered
    await page.goto(`${url}?join=${code}`);
    await page.waitForSelector('#btn-ready', { timeout: 15000 });
    expect((await page.textContent('#room-code')).trim()).toBe(code);
    expect(new URL(page.url()).search).toBe(''); // the code is removed from the address after joining
    await H.waitForFunction(() => document.querySelector('#members').textContent.includes('Guesty'));
    // Settings recognises the installed app
    await page.click('#btn-leave');
    await page.waitForSelector('#btn-settings');
    await page.click('#btn-settings');
    await page.click('#stab-app');
    expect(await page.textContent('#install-card')).toMatch(/You’re playing the installed version/);
    await ctx.close();
    await host.close();
  });

  it('losing the connection mid-match shows reconnecting, then resumes the same match', async () => {
    const { ctx, page } = await soloMatch('Tunnel');
    const seen = problems.length;
    const before = await page.evaluate(() => ({ code: window.__zd.game.code, me: window.__zd.game.me }));
    await ctx.setOffline(true);
    await page.evaluate(() => window.__zd.socket.socket.io.engine.close()); // drop the open socket like a lost signal
    await page.waitForFunction(() => window.__zd.socket.status === 'reconnecting', null, { timeout: 5000 });
    await page.waitForTimeout(1500);
    await ctx.setOffline(false);
    await page.waitForFunction(() => window.__zd.socket.status === 'connected', null, { timeout: 15000 });
    await page.evaluate(() => { const g = window.__zd.game; const orig = g.onSnapshot.bind(g); window.__snaps = 0; g.onSnapshot = (x) => { window.__snaps++; orig(x); }; });
    await page.waitForTimeout(800);
    const after = await page.evaluate(() => ({ code: window.__zd.game?.code, me: window.__zd.game?.me, snaps: window.__snaps }));
    expect(after.code).toBe(before.code);
    expect(after.me).toBe(before.me);
    expect(after.snaps).toBeGreaterThan(5); // live snapshots flow again
    // a download that was cut off (sounds are fetched while you play) is tried again
    await page.waitForFunction(() => { const b = window.__zd.audio.bank; return ['game', 'mus_battle'].map((n) => { b.load(n); return b.get(n); }).every(Boolean); }, null, { timeout: 20000, polling: 300 });
    // the browser itself logs failed reconnect attempts and downloads while offline: expected, not an app error
    problems.splice(seen, problems.length - seen, ...problems.slice(seen).filter((p) => !/ERR_INTERNET_DISCONNECTED|ERR_FAILED/.test(p)));
    await ctx.close();
  });

  it('results and account screens fit a small phone', async () => {
    const small = { ...PHONE, viewport: { width: 360, height: 640 } };
    const { ctx, page } = await soloMatch('Ender', small);
    const code = await page.evaluate(() => window.__zd.game.code);
    const room = backend.rooms.rooms.get(code).game;
    room.buildings.damage(room.buildings.coreOf('coop'), 1e6, null);
    await page.waitForSelector('#results .dialog', { timeout: 8000 });
    await page.waitForTimeout(400);
    const fits = () => page.evaluate(() => [...document.querySelectorAll('.dialog')].every((d) => { const r = d.getBoundingClientRect(); return r.left >= -1 && r.right <= innerWidth + 1 && r.top >= -1 && r.bottom <= innerHeight + 1; })
      && document.documentElement.scrollWidth <= innerWidth);
    expect(await fits()).toBe(true);
    await page.screenshot({ path: `${SHOTS}/phone-results.png` });
    await page.click('#btn-results-lobby');
    await page.waitForSelector('#btn-leave');
    await page.click('#btn-leave');
    // A guest's account button leads to the login screen, and its arrow back to the menu
    await page.click('#btn-account');
    await page.waitForSelector('#screen-login .login-card');
    await page.waitForTimeout(450);
    const outside = await page.evaluate(() => {
      const box = document.querySelector('#screen-login .login-card').getBoundingClientRect();
      return { left: box.left < -1, right: box.right > innerWidth + 1, sideways: document.documentElement.scrollWidth > innerWidth };
    });
    expect(outside).toEqual({ left: false, right: false, sideways: false });
    await page.screenshot({ path: `${SHOTS}/phone-account.png` });
    await page.click('#login-back');
    for (const id of ['#btn-friends', '#btn-leaderboard']) {
      await page.click(id);
      await page.waitForSelector('.dialog');
      await page.waitForTimeout(450); // let the sheet finish sliding in
      expect(await fits(), id).toBe(true);
      await page.screenshot({ path: `${SHOTS}/phone-${id.slice(5)}.png` });
      await page.keyboard.press('Escape');
      await page.waitForSelector('.dialog', { state: 'detached' });
    }
    // Guests get their own profile (level, coins, best wave) and a way to sign in
    await page.click('#btn-stats');
    await page.waitForSelector('#guest-profile');
    await page.waitForTimeout(450);
    expect(await fits(), 'guest profile').toBe(true);
    await page.screenshot({ path: `${SHOTS}/phone-guest-profile.png` });
    await page.keyboard.press('Escape');
    await ctx.close();
  });

  it('had no page errors or console errors', () => {
    expect(problems).toEqual([]);
  });
});
