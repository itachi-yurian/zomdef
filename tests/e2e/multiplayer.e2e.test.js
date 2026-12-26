import { createRequire } from 'node:module';
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { createServer } from 'vite';
import { createGameServer } from '../../backend/src/server.js';
import { played } from './helpers.js';

const require = createRequire(import.meta.url);
const { chromium, devices } = require('playwright'); // pre-installed Chromium + Playwright
const SHOTS = process.env.E2E_SHOTS || '/tmp/claude-0/s/155799717771/scratchpad/shots';

let backend, vite, browser, url;
const problems = []; // console errors / failed requests / page errors from any page

async function watch(page, label) {
  await played(page); // (straight to the menu)
  page.on('console', (m) => m.type() === 'error' && problems.push(`[${label}] console: ${m.text()}`));
  page.on('pageerror', (e) => problems.push(`[${label}] pageerror: ${e.message}`));
  page.on('requestfailed', (r) => problems.push(`[${label}] requestfailed: ${r.url()}`));
  page.on('response', (r) => r.status() >= 400 && problems.push(`[${label}] HTTP ${r.status()} ${r.url()}`));
}

beforeAll(async () => {
  backend = createGameServer({ port: 0, host: '127.0.0.1', corsOrigins: ['*'], reconnectGraceMs: 5000 });
  const bport = await backend.listen(0, '127.0.0.1');
  process.env.VITE_BACKEND_URL = `http://127.0.0.1:${bport}`;
  vite = await createServer({ root: 'frontend', server: { port: 0, host: '127.0.0.1' }, logLevel: 'error', configFile: 'frontend/vite.config.js' });
  await vite.listen();
  url = `http://127.0.0.1:${vite.httpServer.address().port}/`;
  browser = await chromium.launch();
});

afterAll(async () => {
  await browser?.close();
  await vite?.close();
  await backend?.close();
});

async function openPlayer(name, opts = {}) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 }, ...opts });
  const page = await ctx.newPage();
  await watch(page, name);
  await page.goto(url);
  await page.fill('#player-name', name);
  return { ctx, page, name };
}

/** The loading curtain is gone: the art is there and the player is placed. */
const ready = (page) => page.waitForSelector('.curtain', { state: 'detached', timeout: 60000 });

const gameState = (page) => page.evaluate(() => {
  const g = window.__zd.game;
  if (!g) return null;
  const out = {};
  for (const [id, e] of g.entities) out[id] = { name: e.name, x: e.x, y: e.y, connected: e.connected };
  return { me: g.me, ents: out, fps: g.fps, pending: g.prediction?.pending.length ?? -1 };
});

describe('browser e2e', () => {
  it('main menu renders with no console errors, broken assets or horizontal overflow', async () => {
    const { ctx, page } = await openPlayer('Solo');
    await page.waitForSelector('#screen-menu .menu-card');
    expect(await page.textContent('h1')).toContain('ZOMBIE');
    expect(await page.textContent('.slogan')).toBe('BUILD. SURVIVE. DEFEND. CONQUER.');
    const broken = await page.evaluate(() => [...document.images].filter((i) => !i.complete || !i.naturalWidth).length);
    expect(broken).toBe(0);
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth > innerWidth);
    expect(overflow).toBe(false);
    // Every menu button is live: none are disabled placeholders any more.
    expect(await page.locator('#screen-menu .menu-card .btn:disabled').count()).toBe(0);
    expect(await page.locator('.btn.soon').count()).toBe(0);
    await page.screenshot({ path: `${SHOTS}/menu.png` });
    await ctx.close();
  });

  it('rejects an invalid name with a visible error', async () => {
    const { ctx, page } = await openPlayer('x');
    await page.click('#btn-coop');
    await page.click('#btn-play');
    await page.waitForSelector('.toast.bad');
    expect(await page.textContent('.toast.bad')).toMatch(/Invalid name/);
    await ctx.close();
  });

  it('START while somebody else plays: the map is made in between, for a match and for the training', async () => {
    const A = await openPlayer('Alice'), B = await openPlayer('Bobby'), rest = backend.rooms.pieces.rest;
    for (const { page } of [A, B]) { await page.click('#btn-create'); await page.waitForSelector('#room-code'); }
    await A.page.click('#btn-start');
    await A.page.waitForFunction(() => window.__zd.game);
    backend.rooms.pieces.rest = 80; // (long enough to look at it)
    await B.page.click('#btn-start');
    await B.page.waitForSelector('#btn-starting');
    expect(await B.page.textContent('#btn-starting')).toContain('STARTING…');
    expect(await B.page.evaluate(() => [...document.querySelectorAll('.lobby button:not(:disabled)')].map((b) => b.id))).toEqual(['btn-leave']);
    backend.rooms.pieces.rest = rest;
    await B.page.waitForFunction(() => window.__zd.at === 'game' && window.__zd.game);
    await ready(B.page);
    expect((await gameState(B.page)).ents[(await gameState(B.page)).me].name).toBe('Bobby');

    await B.page.evaluate(() => window.__zd.leave());
    await B.page.waitForSelector('#btn-play');
    backend.rooms.pieces.rest = 80;
    B.page.evaluate(() => window.__zd.startTraining('Bobby')).catch(() => {});
    await B.page.waitForFunction(() => window.__zd.at === 'connect' && document.querySelector('.link-text').textContent === 'Making the map…');
    backend.rooms.pieces.rest = rest;
    await B.page.waitForFunction(() => window.__zd.at === 'game' && window.__zd.game);
    expect([...backend.rooms.rooms.values()].filter((r) => r.tutorial && r.game)).toHaveLength(1);
    await A.ctx.close();
    await B.ctx.close();
  });

  it('two players: private room, ready, start, see each other and sync movement', async () => {
    const A = await openPlayer('Alice'), B = await openPlayer('Bobby');
    await A.page.click('#btn-create');
    await A.page.waitForSelector('#room-code');
    const code = (await A.page.textContent('#room-code')).trim();
    expect(code).toMatch(/^[A-HJ-NP-Z2-9]{6}$/);

    await B.page.fill('#join-code', code);
    await B.page.click('#btn-join');
    await B.page.waitForSelector('#btn-ready');
    await A.page.waitForFunction(() => document.querySelectorAll('#members .member:not(.empty)').length === 2);
    await A.page.screenshot({ path: `${SHOTS}/lobby.png` });
    expect(await A.page.isDisabled('#btn-start')).toBe(true); // Bob not ready yet
    // Alice taps her own face and picks another character; Bobby sees it in the lobby and later in the match
    await A.page.click('#btn-my-look');
    for (const id of ['gender:woman', 'tone:cocoa', 'hair:pigtails', 'dye:candy']) await A.page.click(`[data-look="${id}"]`);
    await A.page.keyboard.press('Escape');
    const alice = { gender: 'woman', tone: 'cocoa', hair: 'pigtails', dye: 'candy' };
    await B.page.waitForFunction((want) => { const l = window.__zd.room?.members.find((m) => m.name === 'Alice')?.look; return !!l && Object.keys(want).every((k) => l[k] === want[k]); }, alice);
    await B.page.click('#btn-ready');
    await A.page.waitForSelector('#btn-start:not([disabled])');
    await A.page.click('#btn-start');

    for (const p of [A.page, B.page]) await p.waitForSelector('#game-canvas', { state: 'visible' });
    await A.page.waitForFunction(() => window.__zd.game?.prediction && window.__zd.game.entities.size === 2);
    await B.page.waitForFunction(() => window.__zd.game?.prediction && window.__zd.game.entities.size === 2);
    await Promise.all([ready(A.page), ready(B.page)]);
    await A.page.waitForTimeout(500);
    expect(await B.page.evaluate(() => { const p = [...window.__zd.game.entities.values()].find((e) => e.name === 'Alice'); return [p.woman, p.style, p.skin, p.hair]; })).toEqual([true, 'pigtails', '#6f4630', '#ff7fb5']);

    const before = await gameState(A.page);
    await A.page.mouse.move(900, 360);
    await A.page.keyboard.down('d');
    await A.page.waitForTimeout(1200);
    await A.page.keyboard.up('d');
    await A.page.waitForTimeout(700); // let snapshots + interpolation settle

    const a = await gameState(A.page), b = await gameState(B.page);
    const aId = a.me;
    expect(a.ents[aId].x - before.ents[aId].x).toBeGreaterThan(120); // ~1.2s * 170u/s, minus ramp
    // Bobby's view of Alice matches Alice's own (prediction-corrected) view.
    expect(Math.abs(b.ents[aId].x - a.ents[aId].x)).toBeLessThan(3);
    expect(Math.abs(b.ents[aId].y - a.ents[aId].y)).toBeLessThan(3);
    expect(a.pending).toBeLessThan(8); // server is acknowledging our inputs
    // HUD shows the right things
    expect(await B.page.textContent('.hud-name')).toBe('Bobby');
    expect(await B.page.textContent('.hud-status')).toContain('2/6'); // both players counted
    expect(await B.page.textContent('.hud-tc')).toContain(code);
    await A.page.screenshot({ path: `${SHOTS}/game-alice.png` });
    await B.page.screenshot({ path: `${SHOTS}/game-bobby.png` });

    // "Start now": both have to tap it, then the wave is a few seconds away
    await A.page.click('#btn-start-wave');
    await B.page.waitForFunction(() => document.querySelector('#btn-start-wave').textContent === 'Start now 1/2');
    await A.page.waitForFunction(() => document.querySelector('#btn-start-wave').textContent === 'Ready 1/2');
    await B.page.keyboard.press('g');
    await A.page.waitForFunction(() => { const w = window.__zd.game.wave; return document.querySelector('#btn-start-wave').hidden && (w.ph === 1 || w.t <= 3); });

    // Refresh Bobby's page mid-match: he resumes the same match and character.
    const bId = b.me;
    await B.page.reload();
    await B.page.waitForFunction(() => window.__zd.game?.prediction && window.__zd.game.entities.size === 2, null, { timeout: 15000 });
    await ready(B.page);
    const b2 = await gameState(B.page);
    expect(b2.me).toBe(bId);
    // and his inputs are accepted again (seq continued)
    const x0 = (await gameState(B.page)).ents[bId].x;
    await B.page.keyboard.down('a');
    await B.page.waitForTimeout(900);
    await B.page.keyboard.up('a');
    await B.page.waitForTimeout(500);
    expect(x0 - (await gameState(B.page)).ents[bId].x).toBeGreaterThan(60);
    await A.page.waitForTimeout(300);
    const aSees = await gameState(A.page), bNow = await gameState(B.page);
    expect(Math.abs(aSees.ents[bId].x - bNow.ents[bId].x)).toBeLessThan(3);

    // Leaving returns to the menu
    await B.page.keyboard.press('Escape');
    await B.page.click('text=Leave Match');
    await B.page.waitForSelector('#btn-coop');
    await A.page.waitForFunction(() => window.__zd.room?.members.length === 1 || window.__zd.game?.entities.size === 1);
    await A.ctx.close();
    await B.ctx.close();
  });

  it('public matchmaking pairs two browsers and the room browser lists public rooms', async () => {
    const A = await openPlayer('Carol'), B = await openPlayer('Dave');
    await A.page.click('#btn-versus');
    await A.page.click('#btn-play');
    await A.page.waitForSelector('#room-code');
    await B.page.click('#btn-browse');
    await B.page.waitForSelector('.room-item');
    expect(await B.page.textContent('.room-item')).toContain('Competitive');
    expect(await B.page.textContent('.room-item')).toContain('Carol');
    await B.page.click('.room-item >> text=Join');
    await B.page.waitForSelector('#btn-ready');
    expect((await A.page.textContent('#members')).includes('Dave')).toBe(true);
    await A.ctx.close();
    await B.ctx.close();
  });

  it('mobile: fits the screen, no scrolling, virtual joystick moves the player', async () => {
    const phone = devices['iPhone 13'];
    const A = await openPlayer('Mobi', { ...phone, viewport: { width: 390, height: 664 } });
    await A.page.click('#btn-coop');
    await A.page.click('#btn-play');
    await A.page.waitForSelector('#btn-start');
    expect(await A.page.evaluate(() => document.documentElement.scrollWidth > innerWidth)).toBe(false);
    await A.page.screenshot({ path: `${SHOTS}/mobile-lobby.png` });
    await A.page.click('#btn-start'); // solo coop allowed (min 1)
    await A.page.waitForFunction(() => window.__zd.game?.prediction);
    await ready(A.page);
    await A.page.waitForTimeout(400);
    const before = await gameState(A.page);

    // Real touch events via CDP: drag the left-half joystick to the right.
    const cdp = await A.ctx.newCDPSession(A.page);
    const touch = (type, x, y) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y, id: 1 }] });
    await touch('touchStart', 90, 500);
    await touch('touchMove', 130, 500);
    await touch('touchMove', 160, 500);
    await A.page.waitForTimeout(150);
    expect(await A.page.isVisible('#joystick.active')).toBe(true);
    await A.page.screenshot({ path: `${SHOTS}/mobile-game.png` });
    await A.page.waitForTimeout(1000);
    await touch('touchEnd');
    await A.page.waitForTimeout(300);
    const after = await gameState(A.page);
    expect(after.ents[after.me].x - before.ents[before.me].x).toBeGreaterThan(80);
    // The fixed joystick stays on screen as a guide, but is released (never sticks).
    expect(await A.page.locator('#joystick.active').count()).toBe(0);
    expect(await A.page.evaluate(() => window.__zd.game.input.stick.id)).toBe(null);
    expect(await A.page.evaluate(() => document.documentElement.scrollWidth > innerWidth || document.documentElement.scrollHeight > innerHeight)).toBe(false);
    await A.ctx.close();
  });

  it('had no console errors, page errors or failed requests during the whole run', () => {
    expect(problems).toEqual([]);
  });
});
