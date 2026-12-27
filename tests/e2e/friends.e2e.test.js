import { createRequire } from 'node:module';
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { createServer } from 'vite';
import { createGameServer } from '../../backend/src/server.js';
import { AUTH_URL, FakeAuth } from './auth.helpers.js';
import { played } from './helpers.js';
import { MemoryRepo } from '../../backend/src/services/MemoryRepo.js';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright'); // pre-installed Chromium + Playwright

// Signed-in players: the real account client with a session that is already on the device, and accounts in memory.
const repo = new MemoryRepo();
const PHONE = { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true };
let backend, vite, browser, url;
const problems = [];

beforeAll(async () => {
  backend = createGameServer({ port: 0, host: '127.0.0.1', corsOrigins: ['*'], accountRepo: repo, reconnectGraceMs: 300, lobbyGraceMs: 20000 });
  const port = await backend.listen(0, '127.0.0.1');
  Object.assign(process.env, { VITE_BACKEND_URL: `http://127.0.0.1:${port}`, VITE_SUPABASE_URL: AUTH_URL, VITE_SUPABASE_ANON_KEY: 'public' });
  vite = await createServer({ root: 'frontend', server: { port: 0, host: '127.0.0.1' }, logLevel: 'error', configFile: 'frontend/vite.config.js' });
  await vite.listen();
  url = `http://127.0.0.1:${vite.httpServer.address().port}/`;
  browser = await chromium.launch();
});
afterAll(async () => {
  await browser?.close(); await vite?.close(); await backend?.close();
  delete process.env.VITE_SUPABASE_URL; delete process.env.VITE_SUPABASE_ANON_KEY;
});

/** `fresh`: somebody who has never been here. */
async function open(name, { signedIn = true, fresh = false, path = '', ...opts } = {}) {
  const user = signedIn ? repo._byName(name) ?? { ...repo.register(name), username: name } : null;
  const token = user && [...repo.tokens].find(([, id]) => id === user.id)[0];
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 }, ...opts });
  await new FakeAuth(repo).on(ctx);
  if (!fresh) await played(ctx, { 'zd.name': name });
  await ctx.addInitScript(([t, id, username]) => {
    if (t) localStorage.setItem('sb-e2e-auth-token', JSON.stringify({ access_token: t, refresh_token: 'r', token_type: 'bearer', expires_in: 9e5, expires_at: Math.floor(Date.now() / 1000) + 9e5, user: { id, email: 'player@example.com', user_metadata: { username } } }));
  }, [token, user?.id, name]);
  const page = await ctx.newPage();
  page.on('pageerror', (e) => problems.push(`[${name}] ${e.message}`));
  page.on('console', (m) => m.type() === 'error' && problems.push(`[${name}] console: ${m.text()}`));
  await page.goto(url + path);
  return page;
}
const online = (page) => page.waitForFunction(() => window.__zd.socket.online && window.__zd.socket.session.signedIn);
const code = async (page) => (await page.textContent('#room-code')).trim();
const inLobby = (page, c) => page.waitForFunction((x) => document.querySelector('#screen-lobby:not([hidden]) #room-code')?.textContent.trim() === x, c, { timeout: 15000 });
/** Leaves like a player does (who only closes the app is put back into their lobby for a while). */
const bye = async (...pages) => { for (const p of pages) { await p.evaluate(() => window.__zd.room && window.__zd.leave()); await p.context().close(); } };
const members = (page) => page.evaluate(() => window.__zd.room.members.map((m) => m.name));

describe('friends', () => {
  it('ask, accept, invite into the lobby: a friend who only has the menu open gets a card and comes in', async () => {
    const a = await open('Ann'), b = await open('Ben', PHONE);
    await online(a); await online(b); // nobody pressed anything
    await a.click('#btn-friends');
    await a.fill('#friend-name', 'ben');
    await a.click('#friend-add');
    await b.waitForSelector('.friend-card');
    expect(await b.textContent('#btn-friends .ask-pip')).toBe('1');
    await b.click('.friend-card .yes');
    await a.waitForSelector('[data-invite="Ben"]');
    await a.click('.dialog-head .btn');
    await a.click('#btn-create');
    await a.waitForSelector('#room-code');
    await a.click('#btn-invite');
    await a.click('[data-invite="Ben"]');
    await b.waitForSelector('.friend-card');
    expect(await b.textContent('.friend-card')).toContain('Ann invites you');
    // the card fits the phone and can be tapped
    const box = await b.locator('.friend-card').boundingBox();
    expect(box.x).toBeGreaterThanOrEqual(0); expect(box.x + box.width).toBeLessThanOrEqual(390);
    await b.click('.friend-card .yes');
    await inLobby(b, await code(a));
    await a.waitForFunction(() => window.__zd.room.members.length === 2);
    expect(await b.locator('.friend-card').count()).toBe(0);
    await bye(b, a);
  });

  it('an invite waits for a friend who opens the game later, and brings them over from another lobby', async () => {
    const a = await open('Ann'); await online(a);
    await a.click('#btn-create'); await a.waitForSelector('#room-code');
    await a.click('#btn-invite'); await a.click('[data-invite="Ben"]');
    await a.waitForFunction(() => [...document.querySelectorAll('.toast')].some((t) => /waits for them/.test(t.textContent)));
    const b = await open('Ben', PHONE);
    await b.waitForSelector('.friend-card');
    await b.evaluate(() => window.__zd.menu.create()); // (in a lobby of their own by now)
    await b.waitForSelector('#screen-lobby:not([hidden]) #room-code');
    await b.click('.friend-card .yes');
    await inLobby(b, await code(a));
    await bye(b, a);
  });

  it('the link: no account and no name needed; who signs in there keeps the place', async () => {
    const h = await open('Host', { signedIn: false });
    await h.fill('#player-name', 'Host'); await h.click('#btn-create'); await h.waitForSelector('#room-code');
    const c = await code(h);
    const g = await open('New', { signedIn: false, fresh: true, path: `?join=${c}`, ...PHONE });
    await g.click('#login-agree'); // (then it goes on to the name)
    await g.fill('#login-name', 'Newbie');
    await g.click('#login-go');
    await inLobby(g, c);
    expect(await members(g)).toEqual(['Host', 'Newbie']);
    await g.click('#btn-invite'); await g.waitForSelector('#friends-signin'); await g.click('.dialog-head .btn');
    const cat = repo.register('Cat');
    await g.evaluate(([t, id]) => { const z = window.__zd; z.account.session = { access_token: t, user: { id, user_metadata: { username: 'Cat' } } }; z.onAccountChange(); }, [cat.token, cat.id]);
    await h.waitForFunction(() => window.__zd.room.members.some((m) => m.name === 'Cat'));
    expect(await members(h)).toEqual(['Host', 'Cat']);
    await bye(g, h);
  });

  it('the host leaves the app to send the link: the lobby is still there for the friend and for the host', async () => {
    const h = await open('Host', { signedIn: false, ...PHONE });
    await h.fill('#player-name', 'Host'); await h.click('#btn-create'); await h.waitForSelector('#room-code');
    const c = await code(h);
    await h.context().setOffline(true); await h.evaluate(() => window.__zd.socket.socket.io.engine.close()); // the phone cuts the line
    await h.waitForTimeout(900); // (a match would have gone on without them after 300 ms)
    const f = await open('Fay', { path: `?join=${c}` });
    await inLobby(f, c);
    await f.waitForSelector('.member.offline');
    await h.context().setOffline(false);
    await f.waitForFunction(() => window.__zd.room.members.every((m) => m.connected), null, { timeout: 15000 });
    expect(await h.evaluate(() => window.__zd.room.leaderId === window.__zd.myId)).toBe(true);
    await h.waitForFunction(() => window.__zd.room.members.length === 2);
    await bye(f, h);
  });

  it('without errors in the browser', () => {
    expect(problems.filter((p) => !/ERR_INTERNET_DISCONNECTED/.test(p))).toEqual([]);
  });
});
