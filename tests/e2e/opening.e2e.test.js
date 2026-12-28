import { createRequire } from 'node:module';
import { createServer, request } from 'node:http';
import { connect } from 'node:net';
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { build } from 'vite';
import { createGameServer } from '../../backend/src/server.js';
import { MemoryRepo } from '../../backend/src/services/MemoryRepo.js';
import { AUTH_URL, FakeAuth } from './auth.helpers.js';
import { played } from './helpers.js';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');

// The way into the built game when something goes wrong: files that are missing, as in the moment an update goes live (see the
// script in frontend/index.html), and a line to the server that dies, or a server that is away (SocketClient.js, main.js).
const TYPES = { html: 'text/html', js: 'text/javascript', css: 'text/css', json: 'application/json', webmanifest: 'application/manifest+json', webp: 'image/webp', png: 'image/png', woff2: 'font/woff2', mp3: 'audio/mpeg' };
const PHONE = { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true }, repo = new MemoryRepo();
let backend, net, browser, outDir, main, style;

beforeAll(async () => {
  backend = createGameServer({ port: 0, host: '127.0.0.1', corsOrigins: ['*'], accountRepo: repo });
  net = await between(await backend.listen(0, '127.0.0.1'));
  Object.assign(process.env, { VITE_BACKEND_URL: net.url, VITE_SUPABASE_URL: AUTH_URL, VITE_SUPABASE_ANON_KEY: 'public' });
  outDir = mkdtempSync(join(tmpdir(), 'zd-open-'));
  const nodeEnv = process.env.NODE_ENV; // (Vitest's would make a build without a service worker)
  process.env.NODE_ENV = 'production';
  await build({ root: 'frontend', mode: 'production', configFile: 'frontend/vite.config.js', logLevel: 'error', build: { outDir, emptyOutDir: true } });
  process.env.NODE_ENV = nodeEnv;
  [main, style] = [/^index-.*\.js$/, /^index-.*\.css$/].map((f) => readdirSync(join(outDir, 'assets')).find((n) => f.test(n)));
  browser = await chromium.launch();
}, 120000);
afterAll(async () => {
  await browser?.close(); net?.close(); await backend?.close();
  delete process.env.VITE_SUPABASE_URL; delete process.env.VITE_SUPABASE_ANON_KEY;
  if (outDir) rmSync(outDir, { recursive: true, force: true });
});

/**
 * The internet between the page and the game server. `hold`: the next so many WebSockets get no answer. `noWs`: none gets
 * through. `away`: the server is awake, but nobody gets in. `cut()`: all WebSockets break. `asked`: how often somebody tried.
 */
async function between(port) {
  const lines = new Set(), all = { hold: 0, noWs: false, away: false, asked: 0 }, it = { ...all };
  const srv = createServer((q, r) => {
    if (!q.url.startsWith('/health')) { it.asked++; if (it.away) { r.writeHead(503).end(); return; } } // (a line that just closes: the browser asks once more by itself)
    const to = request({ host: '127.0.0.1', port, path: q.url, method: q.method, headers: q.headers }, (a) => { r.writeHead(a.statusCode, a.headers); a.pipe(r); });
    to.on('error', () => r.destroy()); r.on('close', () => to.destroy()); q.pipe(to);
  }).on('upgrade', (q, s, head) => {
    it.asked++; lines.add(s); s.on('error', () => {}).on('close', () => lines.delete(s));
    if (it.away || it.noWs) { s.destroy(); return; }
    if (it.hold > 0) { it.hold--; return; }
    const to = connect(port, '127.0.0.1', () => { to.write(`GET ${q.url} HTTP/1.1\r\n${Object.entries(q.headers).map((h) => h.join(': ')).join('\r\n')}\r\n\r\n`); to.write(head); s.pipe(to); to.pipe(s); });
    to.on('error', () => s.destroy()).on('close', () => s.destroy()); s.on('close', () => to.destroy());
  });
  await new Promise((ok) => { srv.listen(0, '127.0.0.1', ok); });
  return Object.assign(it, { url: `http://127.0.0.1:${srv.address().port}`, well: () => Object.assign(it, all), cut: () => { for (const s of lines) s.destroy(); }, close: () => { it.cut(); srv.closeAllConnections(); srv.close(); } });
}

/** A website with the built game. `site.missing(name, times)`: this file is not there the next `times` times. `site.asked`: every file somebody wanted. */
async function website() {
  const gone = new Map(), held = [], site = { asked: [], html: (t) => t };
  const srv = createServer((req, res) => {
    const path = new URL(req.url, 'http://x').pathname, file = path === '/' ? '/index.html' : path, name = file.split('/').pop(), left = gone.get(name) ?? 0;
    site.asked.push(name);
    if (left > 0) gone.set(name, left - 1);
    if (left === 'slow') { held.push(res); return; }
    const at = join(outDir, site.names?.[file] ?? file);
    if (left > 0 || !existsSync(at)) { res.writeHead(404, { 'content-type': 'text/plain' }).end('The page could not be found'); return; }
    const body = readFileSync(at);
    res.writeHead(200, { 'content-type': TYPES[name.split('.').pop()] ?? 'text/plain', 'cache-control': 'public, max-age=0, must-revalidate' }).end(name === 'index.html' ? site.html(String(body)) : body);
  });
  await new Promise((ok) => { srv.listen(0, '127.0.0.1', ok); });
  return Object.assign(site, {
    url: `http://127.0.0.1:${srv.address().port}/`, missing: (name, times = Infinity) => gone.set(name, times), slow: (name) => gone.set(name, 'slow'), back: () => gone.clear(),
    opened: () => site.asked.filter((n) => n === 'index.html').length, close: () => { srv.closeAllConnections(); srv.close(); },
  });
}

/** Somebody who was here before opens the game (and no longer than that: the page's own steps count). */
async function visit(site, { sw = false, before = null, device = {} } = {}) {
  net.well();
  const ctx = await browser.newContext({ ...PHONE, serviceWorkers: sw ? 'allow' : 'block' }); if (device) await played(ctx, device);
  const page = await ctx.newPage(), errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await before?.(page, ctx);
  await page.goto(site.url, { waitUntil: 'commit' });
  return Object.assign(page, { errors, done: async () => { expect(errors).toEqual([]); await ctx.close(); site.close(); } });
}
const inMenu = (page) => page.waitForSelector('#screen-menu:not([hidden]) #btn-play', { timeout: 15000 });
const says = (page) => page.evaluate(() => ['.link-text', '.link-sub', '.link-acts:not([hidden])'].map((s) => document.querySelector(`#screen-connect ${s}`)?.textContent ?? ''));
const back = (page) => page.evaluate(() => document.dispatchEvent(new Event('visibilitychange'))); // from another app
const by = (page) => page.evaluate(() => window.__zd.socket.socket?.io.engine.transport.name);
const counted = (page) => page.evaluate(() => sessionStorage.getItem('zd.again'));

describe('opening the game while files are missing', () => {
  it('with everything there it opens once', async () => {
    const site = await website(), page = await visit(site);
    await inMenu(page); await page.waitForTimeout(500);
    expect([site.opened(), await counted(page)]).toEqual([1, null]);
    await page.done();
  });

  it('the game itself is not there for a moment: it tries again until it is', async () => {
    const site = await website(); site.missing(main, 2);
    const page = await visit(site);
    await inMenu(page);
    expect([site.opened(), await counted(page)]).toEqual([3, null]);
    await page.done();
  });

  it('never opens without its look', async () => {
    const site = await website(); site.missing(style, 1);
    const page = await visit(site, { before: (p) => p.addInitScript(() => { if (!sessionStorage.getItem('zd.again')) sessionStorage.setItem('zd.again', `2 ${Date.now()}`); }) }); // (the third try waits for three seconds: long enough for the game to start)
    await page.waitForFunction(() => window.__opening?.stuck); await page.waitForTimeout(2000);
    expect([site.opened(), site.asked.includes(main), await page.evaluate(() => !!window.__zd)]).toEqual([1, true, false]);
    expect(await says(page)).toEqual(['Loading…', 'One moment, trying again…', '']);
    await inMenu(page);
    expect(site.opened()).toBe(2);
    expect(await page.evaluate(() => getComputedStyle(document.querySelector('#btn-play')).cursor)).toBe('pointer');
    await page.done();
  });

  it('gives up after a few tries, says so, and goes on with a tap', async () => {
    const site = await website(); site.missing(main);
    const page = await visit(site, { before: (p) => p.addInitScript(() => { if (!sessionStorage.getItem('zd.again')) sessionStorage.setItem('zd.again', `5 ${Date.now()}`); }) }); // (it has tried five times)
    await page.waitForSelector('#load-again');
    expect(await says(page)).toEqual(['The game could not load', 'Check your internet connection and try once more.', 'Try again']);
    expect(await page.isVisible('#screen-connect .bar')).toBe(false);
    await page.waitForTimeout(700);
    expect(site.opened()).toBe(1); // not for ever
    site.missing(main, 1);
    await back(page); // once more, and it counts from the start
    await inMenu(page);
    expect(site.opened()).toBe(3);
    await page.done();
  });

  it('goes on with a tap, too, and forgets old tries', async () => {
    const site = await website(); site.missing(main);
    const tried = (ago) => ({ before: (p) => p.addInitScript((ms) => { if (!sessionStorage.getItem('zd.again')) sessionStorage.setItem('zd.again', `5 ${Date.now() - ms}`); }, ago) });
    const page = await visit(site, tried(0));
    await page.waitForSelector('#load-again'); site.back();
    await page.tap('#load-again');
    await inMenu(page);
    expect(site.opened()).toBe(2);
    await page.context().close();
    site.missing(main, 1); site.asked.length = 0;
    const later = await visit(site, tried(61000));
    await inMenu(later);
    expect(site.opened()).toBe(2);
    await later.done();
  });

  it('does not care about files that are not ours', async () => {
    const site = await website(); site.html = (t) => t.replace('</head>', '<script src="https://somewhere.invalid/x.js"></script></head>');
    const page = await visit(site);
    await inMenu(page); await page.waitForTimeout(500);
    expect(site.opened()).toBe(1);
    await page.done();
  });

  it('waits for the internet instead of trying in vain', async () => {
    const site = await website();
    const page = await visit(site, { before: async (p) => {
      await p.addInitScript(() => { window.__net = !!sessionStorage.getItem('net'); Object.defineProperty(navigator, 'onLine', { get: () => window.__net }); });
      await p.route(`**/${main}`, (r) => r.abort('internetdisconnected'), { times: 2 }); // (Chromium may ask twice)
    } });
    await page.waitForSelector('#screen-connect.failed');
    expect(await says(page)).toEqual(['You are offline', 'The game needs the internet. It goes on by itself as soon as you are back online.', '']);
    await back(page); await page.waitForTimeout(300); // (nothing has changed)
    expect(site.opened()).toBe(1);
    await page.unrouteAll();
    await page.evaluate(() => { sessionStorage.setItem('net', '1'); window.__net = true; window.dispatchEvent(new Event('online')); });
    await inMenu(page);
    await page.done();
  });

  it('says when it takes long', async () => {
    const site = await website(); site.slow(main);
    const page = await visit(site, { before: (p) => p.clock.install() });
    await page.waitForSelector('#screen-connect .link-text');
    expect(await says(page)).toEqual(['Loading…', '', '']);
    await page.clock.fastForward(21000);
    expect(await says(page)).toEqual(['Loading…', 'This takes longer than usual. Hold on…', 'Try again']);
    site.back();
    await page.tap('#load-again');
    await page.waitForFunction(() => window.__zd);
    await page.done();
  });

  it('its look is on its way for ever: it starts anew instead of showing nothing at all', async () => {
    const site = await website(), page = await visit(site, { before: async (p) => { site.slow(style); await p.clock.install(); } });
    await expect.poll(() => site.asked.includes(style)).toBe(true);
    await page.clock.runFor(19000); expect(site.opened()).toBe(1);
    site.back(); await page.clock.runFor(2000);
    await expect.poll(() => site.opened()).toBe(2);
    for (let i = 0; i < 20 && !(await page.isVisible('#btn-play')); i++) { await page.clock.runFor(300); await page.waitForTimeout(100); }
    expect(await page.evaluate(() => [window.__zd.at, document.styleSheets.length > 0])).toEqual(['menu', true]);
    await page.done();
  });

  it('a list of pictures that is gone makes it start anew once, not again and again', async () => {
    const site = await website(), lists = readdirSync(join(outDir, 'assets')).filter((n) => /^[hl]-.*\.json$/.test(n));
    expect(lists).toHaveLength(2);
    for (const n of lists) site.missing(n);
    const page = await visit(site);
    await inMenu(page); await page.waitForTimeout(1000);
    expect(site.opened()).toBe(2);
    await page.done();
  });

  it('that goes for somebody new on the login screen as well, but not once they have touched it', async () => {
    const site = await website(), lists = readdirSync(join(outDir, 'assets')).filter((n) => /^[hl]-.*\.json$/.test(n));
    for (const n of lists) site.missing(n, 1);
    const page = await visit(site, { device: null });
    await expect.poll(() => site.opened()).toBe(2);
    await page.waitForSelector('#login-agree'); await page.waitForTimeout(500);
    expect(site.opened()).toBe(2);
    await page.tap('.rules-list');
    await page.evaluate(() => window.__opening.again()); await page.waitForTimeout(2000); // (longer than it would wait)
    expect(site.opened()).toBe(2);
    await page.done();
  });

  it('the part for accounts is missing: starts anew, and they are in', async () => {
    const auth = new FakeAuth(repo), site = await website(), part = readdirSync(join(outDir, 'assets')).find((n) => /^dist-.*\.js$/.test(n));
    const page = await visit(site, { device: { 'zd.name': '', 'zd.login': '' }, before: (_, ctx) => auth.on(ctx) });
    await page.waitForSelector('#login-email'); await page.tap('#login-email'); await page.tap('[data-mode="up"]');
    for (const [id, v] of Object.entries({ 'acc-name': 'Olga', 'acc-email': 'olga@example.com', 'acc-pass': 'long-enough' })) await page.fill(`#${id}`, v);
    await page.tap('#acc-submit'); await inMenu(page);
    site.missing(part, 1); site.asked.length = 0;
    await page.goto(site.url);
    await inMenu(page); await page.waitForFunction(() => window.__zd.socket.session?.account || window.__zd.account.signedIn);
    expect(site.opened()).toBe(2);
    site.missing(part); site.asked.length = 0; // gone for longer
    await page.evaluate(() => sessionStorage.setItem('zd.again', `5 ${Date.now()}`));
    await page.goto(site.url);
    await page.waitForSelector('#load-again'); await page.waitForTimeout(500);
    expect([(await says(page))[0], site.opened()]).toEqual(['The game could not load', 1]);
    site.back(); await page.tap('#load-again');
    await inMenu(page);
    await page.done();
  });

  it('the account service was away: "Try again" really asks again', async () => {
    const auth = new FakeAuth(repo), site = await website(), page = await visit(site, { device: { 'zd.name': '', 'zd.login': '' }, before: (_, ctx) => auth.on(ctx) });
    await page.waitForSelector('#login-email'); await page.tap('#login-email'); await page.tap('[data-mode="up"]');
    for (const [id, v] of Object.entries({ 'acc-name': 'Pavel', 'acc-email': 'pavel@example.com', 'acc-pass': 'long-enough' })) await page.fill(`#${id}`, v);
    await page.tap('#acc-submit'); await inMenu(page);
    await page.evaluate(() => { const k = Object.keys(localStorage).find((n) => /^sb-.+-auth-token$/.test(n)), s = JSON.parse(localStorage.getItem(k)); localStorage.setItem(k, JSON.stringify({ ...s, expires_at: 1 })); }); // (another day)
    auth.down = true;
    await page.clock.install(); await page.goto(site.url);
    for (let i = 0; i < 60 && !(await page.isVisible('#link-again')); i++) { await page.clock.runFor(1000); await page.waitForTimeout(20); } // (the library asks for half a minute)
    expect((await says(page))[0]).toBe('Cannot reach the server');
    auth.down = false;
    await page.tap('#link-again');
    for (let i = 0; i < 20 && !(await page.isVisible('#btn-play')); i++) { await page.clock.runFor(300); await page.waitForTimeout(100); }
    expect(await page.evaluate(() => [window.__zd.at, window.__zd.account.signedIn])).toEqual(['menu', true]);
    await page.done();
  });

  it('the installed app opens in the very moment an update goes live', async () => {
    const site = await website(), page = await visit(site, { sw: true });
    await inMenu(page);
    await page.waitForFunction(async () => (await navigator.serviceWorker.getRegistration())?.active && navigator.serviceWorker.controller, null, { timeout: 15000 });
    const next = main.replace('index-', 'index-next'); // the update: the game has a new name, and is not everywhere yet
    site.html = (t) => t.replace(main, next); site.names = { [`/assets/${next}`]: `assets/${main}` }; site.missing(next, 2); site.asked.length = 0;
    await page.goto(site.url, { waitUntil: 'commit' });
    await page.waitForFunction((n) => document.querySelector(`script[src$="${n}"]`), next);
    await inMenu(page);
    expect([site.opened(), site.asked.filter((n) => n === next).length]).toEqual([3, 3]);
    await page.done();
  });

  it('the installed app opens from the phone if the website says nothing, or has only an error page', async () => {
    const site = await website(), page = await visit(site, { sw: true });
    await inMenu(page);
    await page.waitForFunction(async () => (await navigator.serviceWorker.getRegistration())?.active && navigator.serviceWorker.controller, null, { timeout: 15000 });
    site.missing('index.html', 1); let t0 = Date.now();
    expect((await page.goto(site.url)).status()).toBe(200);
    await inMenu(page); expect(Date.now() - t0).toBeLessThan(4500);
    site.slow('index.html'); t0 = Date.now();
    await page.goto(site.url); await inMenu(page);
    expect(Date.now() - t0).toBeGreaterThan(4900); expect(Date.now() - t0).toBeLessThan(12000);
    site.back(); site.missing('privacy.html', 1); // (other pages are what they are)
    expect((await page.goto(`${site.url}privacy.html`)).status()).toBe(404);
    await page.done();
  });
});

describe('opening the game while the line to the server is bad', () => {
  /** A match with three computer players, and a count of the updates. */
  const match = async (page) => {
    await page.tap('#btn-create'); await page.waitForSelector('#room-code');
    await page.evaluate(() => window.__zd.socket.request('lobby:setBots', { n: 3, skill: 'normal' }));
    await page.waitForFunction(() => !document.querySelector('#btn-start').disabled); await page.tap('#btn-start');
    await page.waitForFunction(() => window.__zd.game?.you, null, { timeout: 30000 });
    await page.evaluate(() => { window.__n = 0; window.__zd.socket.on('match:snapshot', () => { window.__n++; }); });
  };

  it('a line that dies without a word: another one gets them in', async () => {
    const site = await website(), page = await visit(site, { before: () => { net.hold = 1; } });
    await page.waitForFunction(() => window.__zd?.at === 'connect'); await page.waitForTimeout(7000);
    expect(await says(page)).toEqual(['Connecting to server…', 'This takes longer than usual. Hold on…', '']);
    await inMenu(page);
    await expect.poll(() => by(page)).toBe('websocket'); // (the second one began without, and found one)
    expect(site.opened()).toBe(1);
    await page.done();
  });

  it('a network that lets no WebSocket through: they get in all the same, and a match runs', async () => {
    const site = await website(), page = await visit(site, { before: () => { net.noWs = true; } }), t0 = Date.now();
    await inMenu(page);
    expect(Date.now() - t0).toBeLessThan(6000);
    await match(page); await page.waitForTimeout(4000);
    expect(await page.evaluate(() => window.__n)).toBeGreaterThan(60); // 20 a second
    expect(await by(page)).toBe('polling');
    await page.done();
  });

  it('a match whose line breaks comes back, even if the first new line dies, too, or no WebSocket gets through any more', async () => {
    const site = await website(), page = await visit(site);
    await inMenu(page); await match(page);
    net.hold = 1; net.cut();
    await page.waitForFunction(() => window.__zd.socket.status === 'reconnecting');
    await expect.poll(() => net.hold, { timeout: 5000 }).toBe(0);
    await page.evaluate(() => { window.__n = 0; });
    await page.waitForFunction(() => window.__n > 20, null, { timeout: 14000 });
    net.noWs = true; net.cut(); // (they went from one network to another)
    await page.waitForFunction(() => window.__zd.socket.status === 'reconnecting');
    await page.waitForFunction(() => window.__zd.socket.status === 'connected', null, { timeout: 8000 });
    await page.evaluate(() => { window.__n = 0; });
    await page.waitForFunction(() => window.__n > 20, null, { timeout: 5000 });
    expect([await by(page), await page.evaluate(() => window.__zd.at)]).toEqual(['polling', 'game']);
    await page.done();
  });

  it('nobody gets in: it says so, and tries again by itself, but only while somebody is looking', async () => {
    const site = await website(), page = await visit(site, { before: async (p) => { net.away = true; await p.addInitScript(() => { window.__hid = false; Object.defineProperty(document, 'hidden', { get: () => window.__hid }); }); } });
    const wait = () => page.waitForSelector('#screen-connect.failed #link-again', { timeout: 10000 });
    await wait();
    expect((await says(page)).slice(0, 2)).toEqual(['Cannot reach the server', 'The game tries again by itself in a moment…']);
    await page.evaluate(() => { window.__hid = true; }); net.away = false; const before = net.asked;
    await page.waitForTimeout(5000);
    expect([net.asked, (await says(page))[0]]).toEqual([before, 'Cannot reach the server']);
    net.away = true; await page.evaluate(() => { window.__hid = false; }); await back(page);
    await expect.poll(() => net.asked).toBeGreaterThan(before);
    await wait(); net.away = false; // nobody touches anything now
    await inMenu(page);
    await page.done();
  });

  it('after a few tries it waits for a tap: a page somebody forgot does not keep the server awake', async () => {
    const site = await website(), page = await visit(site, { before: async (p) => { net.away = true; await p.clock.install(); } });
    const on = async (sec) => { for (let i = 0; i < sec; i++) { await page.clock.runFor(1000); await page.waitForTimeout(10); expect(await page.$('#load-again')).toBe(null); } }; // (the page's own words are over once the game speaks)
    let last = -1;
    for (let i = 0; i < 12 && last !== net.asked; i++) { last = net.asked; await on(32); }
    expect((await says(page)).slice(0, 2)).toEqual(['Cannot reach the server', 'It may be starting again. Try once more in a moment.']);
    expect(last).toBe(10); // five times both ways
    net.away = false; await page.tap('#link-again');
    for (let i = 0; i < 20 && !(await page.isVisible('#btn-play')); i++) { await page.clock.runFor(300); await page.waitForTimeout(100); }
    expect(await page.evaluate(() => window.__zd.at)).toBe('menu');
    await page.evaluate(() => window.__zd.link.start('Mika')); expect((await says(page))[1]).toBe('Welcome back, Mika!');
    await page.clock.runFor(6100); expect((await says(page))[1]).toBe('This takes longer than usual. Hold on…'); // (nothing at all has been heard)
    await page.done();
  });
});
