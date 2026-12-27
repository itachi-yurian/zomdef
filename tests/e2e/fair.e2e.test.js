import { mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createServer } from 'vite';
import { REPORTS, VERDICTS, xpForLevel } from '@zd/shared';
import { ProgressTokens } from '../../backend/src/auth/ProgressTokens.js';
import { createGameServer } from '../../backend/src/server.js';
import { MemoryRepo } from '../../backend/src/services/MemoryRepo.js';
import { AUTH_URL, FakeAuth } from './auth.helpers.js';
import { played } from './helpers.js';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright'); // pre-installed Chromium + Playwright

// Playing fair: the rules, reporting and blocking somebody, and the window of the owner of the game.
const repo = new MemoryRepo(), SECRET = 'fair-secret', CODE = 'TEST-CODE-1234', tokens = new ProgressTokens(SECRET);
const PHONE = { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true };
const PHONES = [[320, 568], [390, 664], [568, 320], [667, 375], [844, 390]].map(([width, height]) => ({ ...PHONE, viewport: { width, height } }));
const SHOTS = process.env.E2E_SHOTS; // (a folder: pictures of what the tests see)
let backend, vite, browser, url;
const problems = [];

beforeAll(async () => {
  if (SHOTS) mkdirSync(SHOTS, { recursive: true });
  backend = createGameServer({ port: 0, host: '127.0.0.1', corsOrigins: ['*'], accountRepo: repo, progressSecret: SECRET, ownerCode: CODE, reconnectGraceMs: 300, lobbyGraceMs: 20000, resultsLingerMs: 60000, gameRules: { firstPrepSeconds: 600 } });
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

/** Somebody opens the game: a guest who has played before, an account (`acc`), or somebody new (`fresh`). `had`: what else is on the device. */
async function open(name, { acc = false, fresh = false, had = {}, path = '', ...opts } = {}) {
  const user = acc ? repo._byName(name) ?? { ...repo.register(name), username: name } : null;
  const token = user && [...repo.tokens].find(([, id]) => id === user.id)[0];
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 }, ...opts });
  await new FakeAuth(repo).on(ctx);
  if (!fresh) await played(ctx, { 'zd.name': name, 'zd.progress': tokens.sign(xpForLevel(3)), 'zd.xp': String(xpForLevel(3)), ...had });
  await ctx.addInitScript(([t, id, username]) => {
    localStorage.setItem('zd.tut', '1');
    if (t && !localStorage.getItem('sb-e2e-auth-token')) localStorage.setItem('sb-e2e-auth-token', JSON.stringify({ access_token: t, refresh_token: 'r', token_type: 'bearer', expires_in: 9e5, expires_at: Math.floor(Date.now() / 1000) + 9e5, user: { id, email: 'player@example.com', user_metadata: { username } } }));
  }, [token, user?.id, name]);
  const page = await ctx.newPage();
  page.on('pageerror', (e) => problems.push(`[${name}] ${e.message}`));
  page.on('console', (m) => m.type() === 'error' && problems.push(`[${name}] console: ${m.text()}`));
  await page.goto(url + path);
  if (!fresh && had['zd.rules'] === undefined) await page.waitForFunction((a) => window.__zd.at === 'menu' && window.__zd.socket.online && (!a || window.__zd.socket.session.signedIn), acc);
  return page;
}
const shot = async (page, name) => { if (SHOTS) { await page.waitForTimeout(350); await page.screenshot({ path: `${SHOTS}/${name}.png` }); } };
const at = (page, screen) => page.waitForSelector(`#screen-${screen}:not([hidden])`, { timeout: 20000 });
const toast = (page, text) => page.waitForFunction((t) => [...document.querySelectorAll('.toast, .flash, .hud-toasts *')].some((x) => x.textContent.includes(t)) || document.body.textContent.includes(t), text, { timeout: 8000 });
const shut = (page) => page.locator('.overlay .dialog-head .btn').last().click();
const bye = async (...pages) => { for (const p of pages) await p.context().close(); };
/** What a lobby shows of the others. */
const names = (page) => page.$$eval('#screen-lobby .member .who-btn > :first-child', (n) => n.map((x) => x.textContent.trim()));
const hidden = (page) => page.waitForFunction(() => document.querySelector('#screen-lobby .who-btn > :first-child')?.textContent.trim() === 'Blocked player');
/** `b` in the lobby of `a`. */
async function together(a, ...others) {
  await a.click('#btn-create');
  await a.waitForSelector('#room-code');
  const code = (await a.textContent('#room-code')).trim();
  for (const b of others) { await b.fill('#join-code', code); await b.click('#btn-join'); await at(b, 'lobby'); }
  await a.waitForFunction((n) => window.__zd.room.members.length === n, others.length + 1);
  return code;
}
async function play(a, ...others) {
  for (const b of others) await b.click('#btn-ready');
  await a.click('#btn-start:not([disabled])');
  for (const p of [a, ...others]) await p.waitForFunction(() => window.__zd.game?.you && !document.querySelector('.curtain'), null, { timeout: 45000 });
}
const gameOf = (code) => backend.rooms.rooms.get(code).game;
/** Somebody types a line. (The server takes one every few seconds: whoever is too fast tries again.) */
async function say(page, text) {
  for (;;) {
    const r = await page.evaluate((t) => window.__zd.socket.request('game:say', { text: t }), text);
    if (r.error !== 'too_fast' && r.error !== 'rate_limited') return r;
    await page.waitForTimeout(400);
  }
}
const called = (page, id) => page.evaluate((x) => window.__zd.game.entities.get(x)?.name, id);
const log = (page) => page.evaluate(() => window.__zd.game.chatLog.map((m) => m.text));
const idOf = (page) => page.evaluate(() => window.__zd.socket.session.id);
/** Nothing sticks out of the window on either side, and what matters can be seen without scrolling. */
const outside = (page, sel, must = []) => page.evaluate(([s, m]) => {
  const W = window.innerWidth, H = window.innerHeight, bad = [];
  for (const n of document.querySelectorAll(s)) { const r = n.getBoundingClientRect(); if (r.width && (r.left < -0.5 || r.right > W + 0.5)) bad.push(`${n.id || n.className}: ${Math.round(r.left)}..${Math.round(r.right)} of ${W}`); }
  for (const q of m) { const r = document.querySelector(q)?.getBoundingClientRect(); if (!r?.width || r.top < 0 || r.bottom > H + 0.5) bad.push(`${q} not in sight: ${Math.round(r?.top)}..${Math.round(r?.bottom)} of ${H}`); }
  return bad;
}, [sel, must]);

describe('the rules', () => {
  it('come before everything else, once; all of them and the privacy page are one tap away', async () => {
    const page = await open('Nova', { fresh: true, ...PHONE });
    await page.waitForSelector('#login-agree');
    expect(await page.locator('.rules-list li').count()).toBe(5);
    expect(await page.locator('.brand, #login-guest, #login-email').count()).toBe(0);
    expect(await page.textContent('#login-agree')).toContain('13 or older');
    expect(await page.evaluate(() => window.__zd.socket.online)).toBe(false); // (nothing has been sent anywhere)
    for (const [link, title] of [['Rules', 'Rules of the game'], ['Privacy', 'Privacy']]) {
      await page.click(`.login-small a:text-is("${link}")`);
      await page.waitForSelector(`h1:has-text("${title}")`);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
      await page.click('.back');
      await page.waitForSelector('#login-agree'); // (reading is not agreeing)
    }
    await page.click('#login-agree');
    await page.waitForSelector('#login-guest');
    await page.reload();
    await page.waitForSelector('#login-guest');
    expect(await page.locator('#login-agree').count()).toBe(0);
    await bye(page);
  });

  it('somebody who has played before sees them once, too, and goes on to the menu', async () => {
    const page = await open('Olga', { had: { 'zd.rules': '0' } });
    await page.waitForSelector('#login-agree');
    expect(await page.textContent('.login-note')).toContain('New in the game');
    await page.click('#login-agree');
    await at(page, 'menu');
    await page.waitForFunction(() => window.__zd.socket.online && document.querySelector('#player-name').value === 'Olga');
    await page.reload();
    await at(page, 'menu');
    await bye(page);
  });

  it('an invite link: the rules, a name, and they are in the lobby', async () => {
    const host = await open('Hanna'), code = await together(host);
    const page = await open('', { fresh: true, path: `?join=${code}`, ...PHONE });
    await page.click('#login-agree');
    await page.waitForSelector('#login-name');
    expect(await page.textContent('.login-note')).toContain(code);
    await page.fill('#login-name', 'Ivo');
    await page.click('#login-go');
    await at(page, 'lobby');
    await bye(page, host);
  });

  it('the card fits every phone without scrolling', async () => {
    for (const o of PHONES) {
      const page = await open('Pia', { had: { 'zd.rules': '0' }, ...o }), size = `${o.viewport.width}x${o.viewport.height}`;
      await page.waitForSelector('#login-agree');
      await page.waitForTimeout(600);
      expect(await outside(page, '.login-card *, .login-wrap .menu-title img', ['.rules-list li', '#login-agree']), size).toEqual([]);
      await shot(page, `rules_${size}`);
      await bye(page);
    }
  });
});

describe('somebody in the lobby or in a match', () => {
  it('a tap on the name reports them, and blocks them; it is taken back in the settings', async () => {
    const a = await open('Anton', PHONE), b = await open('Bela');
    await together(a, b);
    expect(await names(a)).toEqual(['Bela']);
    expect(await a.locator('#screen-lobby .member').first().locator('.who-btn').count()).toBe(0); // (not oneself)
    await a.click('[data-who="Bela"]');
    await a.click('#person-report');
    expect(await a.$$eval('.report-why', (n) => n.map((x) => x.dataset.why))).toEqual(Object.keys(REPORTS));
    await a.click('[data-why="name"]');
    await a.waitForSelector('#report-sent');
    await a.click('#report-block');
    await toast(a, 'Bela is blocked');
    await hidden(a);
    expect(await a.locator('.overlay:visible').count()).toBe(0);
    expect(await names(b)).toEqual(['Anton']); // (they are not told)
    // the list
    await a.evaluate(() => window.__zd.leave());
    await at(a, 'menu');
    await a.click('#btn-settings'); await a.click('#stab-account'); await a.click('#set-blocked');
    expect(await a.$$eval('#blocked-list b', (n) => n.map((x) => x.textContent))).toEqual(['Bela']);
    await a.click('[data-unblock="Bela"]');
    await a.waitForSelector('#blocked-none');
    expect(await a.evaluate(() => localStorage.getItem('zd.blocked'))).toBe('[]');
    await bye(a, b);
  });

  it('in a match: no name and no chat of theirs, and it stays that way the next time', async () => {
    const a = await open('Cleo', PHONE), b = await open('Dora'), code = await together(a, b), dora = await idOf(b);
    await play(a, b);
    await say(b, 'first line');
    await a.waitForFunction(() => window.__zd.game.chatLog.some((m) => m.text === 'first line'));
    await a.click('#btn-chat');
    await a.click('#btn-chat-report');
    await a.waitForSelector('[data-block="Dora"]');
    await shot(a, 'players_390');
    await a.click('[data-block="Dora"]');
    await a.waitForSelector('[data-block="Dora"]:has-text("Unblock")');
    expect(await called(a, dora)).toBe('Blocked player');
    expect(await log(a)).toEqual([]); // (what they have said goes, too)
    await say(b, 'second line');
    await b.waitForFunction(() => window.__zd.game.chatLog.some((m) => m.text === 'second line'));
    expect(await log(a)).toEqual([]);
    await say(a, 'can you hear me');
    await b.waitForFunction(() => window.__zd.game.chatLog.some((m) => m.text === 'can you hear me')); // (it goes one way)
    await a.click('[data-block="Dora"]');
    await a.waitForSelector('[data-block="Dora"]:text-is("Block")');
    expect(await called(a, dora)).toBe('Dora');
    await a.click('[data-block="Dora"]');
    await a.waitForSelector('[data-block="Dora"]:has-text("Unblock")');
    await shut(a);
    // the results
    gameOf(code).finish({ reason: 'all_dead', winnerId: null });
    await a.waitForSelector('#results'); await b.waitForSelector('#results');
    expect(await a.$$eval('#results .who-btn > :first-child', (n) => n.map((x) => x.textContent.trim()))).toEqual(['Blocked player']);
    expect(await b.$$eval('#results .who-btn > :first-child', (n) => n.map((x) => x.textContent.trim()))).toEqual(['Cleo']);
    await b.click('#results [data-who="Cleo"]');
    await b.waitForSelector('#person-block');
    await shot(b, 'results_person');
    await shut(b);
    await shot(b, 'results_pc'); await shot(a, 'results_390');
    expect(await b.locator('#results').count()).toBe(1); // (still there)
    // another day, another lobby
    await a.goto(`${url}rules.html`); await b.evaluate(() => window.__zd.leave());
    await a.goto(url);
    await a.waitForFunction(() => window.__zd.socket.online);
    await together(b, a);
    await hidden(a);
    await bye(a, b);
  });

  it('a report takes along what they have typed; who has left can still be reported', async () => {
    const a = await open('Elif'), b = await open('Finn', PHONE);
    await together(a, b);
    await play(a, b);
    await say(b, 'you all play so badly');
    await a.waitForFunction(() => window.__zd.game.chatLog.length === 1);
    await b.evaluate(() => window.__zd.leave());
    await a.waitForFunction(() => window.__zd.game.met()[0].gone);
    await a.click('#btn-pause');
    await a.click('#pause-players');
    expect(await a.textContent('.friend-row small')).toBe('has left');
    await a.click('[data-report="Finn"]');
    await a.click('[data-why="chat"]');
    await a.waitForSelector('#report-sent');
    await a.click('#report-done');
    expect(await a.locator('.overlay:visible').count()).toBe(0);
    const c = [...backend.fair.cases.values()].find((x) => x.name === 'Finn');
    expect(c.lines.map(([, t]) => t)).toEqual(['you all play so badly']);
    expect(c.reports.map((r) => [r.why, r.mode])).toEqual([['chat', 'coop']]);
    await bye(a, b);
  });

  it('alone with computer players there is nobody to report; the training has no such button', async () => {
    const a = await open('Gerd', PHONE);
    await together(a);
    await a.evaluate(() => window.__zd.socket.request('lobby:setBots', { n: 2, skill: 'normal' }));
    await play(a);
    await a.click('#btn-pause'); await a.click('#pause-players');
    await a.waitForSelector('#players-none');
    await bye(a);
  });

  it('every window fits every phone', async () => {
    const b = await open('A Very Long Name');
    for (const o of PHONES) {
      const a = await open('Hugo', o), size = `${o.viewport.width}x${o.viewport.height}`, look = async (what, must = []) => { await a.waitForTimeout(250); expect(await outside(a, '.overlay:last-of-type .dialog *', must), `${what} ${size}`).toEqual([]); await shot(a, `${what}_${size}`); };
      await together(a, b);
      await a.waitForTimeout(300);
      expect(await outside(a, '#screen-lobby .member, #screen-lobby .who-btn, #screen-lobby .member .pill'), size).toEqual([]);
      await shot(a, `lobby_${size}`);
      await a.click('[data-who="A Very Long Name"]');
      await look('person', ['#person-report', '#person-block']);
      await a.click('#person-report');
      await look('report');
      await shut(a);
      await play(a, b);
      await a.click('#btn-chat'); await a.waitForTimeout(200);
      expect(await outside(a, '.chat-form *, .chat-panel *', ['#btn-chat-report', '#chat-input']), `chat ${size}`).toEqual([]);
      await shot(a, `chat_${size}`);
      await a.click('#btn-chat-report');
      await look('players', ['[data-report]', '[data-block]']);
      await shut(a);
      await a.click('#btn-pause'); await a.waitForTimeout(250);
      expect(await outside(a, '.pause .dialog *'), `pause ${size}`).toEqual([]);
      await shot(a, `pause_${size}`);
      await a.evaluate(() => window.__zd.leave()); await b.evaluate(() => window.__zd.leave());
      await at(b, 'menu');
      await bye(a);
    }
    await bye(b);
  }, 240000);
});

describe('accounts', () => {
  it('blocking a friend ends the friendship; the list belongs to the account, not to the device', async () => {
    const a = await open('Ina', { acc: true, ...PHONE }), b = await open('Jon', { acc: true });
    await a.click('#btn-friends'); await a.fill('#friend-name', 'Jon'); await a.click('#friend-add');
    await b.waitForSelector('.friend-card'); await b.click('.friend-card .yes');
    await a.waitForSelector('.friend-row [data-who="Jon"]');
    await shot(a, 'friends_390');
    await a.click('.friend-row [data-who="Jon"]');
    await a.click('#person-block');
    await a.waitForFunction(() => !document.querySelector('.friend-row [data-who="Jon"]'));
    await b.waitForFunction(() => !window.__zd.friends?.list?.some((f) => f.username === 'Ina'));
    await a.fill('#friend-name', 'Jon'); await a.click('#friend-add');
    await toast(a, 'You have blocked this player');
    await bye(a);
    const again = await open('Ina', { acc: true }); // another device
    await again.click('#btn-settings'); await again.click('#stab-account'); await again.click('#set-blocked');
    await again.waitForSelector('[data-unblock="Jon"]'); // (with the name, which this device has never seen)
    await together2(again, b);
    await bye(again, b);

    /** They meet in a lobby: the name is hidden there, too. */
    async function together2(x, y) {
      await shut(x); await shut(x);
      await together(y, x);
      await hidden(x);
    }
  });

  it('a clan: its people and its name, and names on the leaderboard', async () => {
    const a = await open('Kim', { acc: true, ...PHONE }), b = await open('Lea', { acc: true });
    const ask = (p, ev, d) => p.evaluate(([e, x]) => window.__zd.accountRequest(e, x), [ev, d]);
    expect((await ask(b, 'clan:create', { name: 'Bad Clan Name', tag: 'BAD1' })).ok).toBe(true);
    expect((await ask(a, 'clan:join', { tag: 'BAD1' })).ok).toBe(true);
    for (const u of repo.users.values()) if (u.username === 'Lea') Object.assign(u, { level: 5, highest_wave: 9 });
    await a.click('#btn-clan');
    await a.waitForSelector('.friend-row [data-who="Lea"]');
    await shot(a, 'clan_390');
    await a.click('#clan-tab-chat');
    await ask(b, 'clan:chat', { text: 'hello from Lea' });
    await a.waitForSelector('#clan-chat .who-btn');
    await shot(a, 'clan_chat_390');
    await a.click('#clan-chat .who-btn');
    await a.click('#person-block');
    await toast(a, 'Lea is blocked');
    await a.click('#clan-tab-members');
    await a.waitForSelector('.friend-row small:has-text("blocked")');
    await a.click('#clan-report'); // the name of the clan: just one reason
    expect(await a.locator('.report-why').count()).toBe(1);
    await shot(a, 'clan_report_390');
    await a.click('.report-why');
    await a.waitForSelector('#report-sent');
    expect(await a.locator('#report-block').count()).toBe(0);
    await a.click('#report-done');
    await shut(a);
    await a.click('#btn-leaderboard');
    await a.click('[data-sort="clans"]');
    await a.waitForSelector('table.lb [data-who="Bad Clan Name"]');
    await shot(a, 'board_clans_390');
    await a.click('[data-sort="highest_wave"]');
    await a.waitForSelector('table.lb .who-btn');
    await shot(a, 'board_390');
    await bye(a, b);
  });
});

describe('the owner of the game', () => {
  it('gets the window with a code, reads what was reported, decides, and takes it back', async () => {
    const boss = await open('Boss', { acc: true, ...PHONE }), a = await open('Mona'), b = await open('Nils', { acc: true }), code = await together(a, b);
    await play(a, b);
    await say(b, 'nobody wants you here');
    await a.waitForFunction(() => window.__zd.game.chatLog.length === 1);
    for (const why of ['chat', 'name']) await a.evaluate(([id, w]) => window.__zd.socket.request('report:send', { id, why: w }), [await idOf(b), why]);

    // nobody has the window before
    await boss.click('#btn-settings'); await boss.click('#stab-account');
    expect(await boss.locator('#set-reports').count()).toBe(0);
    await boss.click('#stab-app');
    for (let i = 0; i < 5; i++) await boss.click('#set-version');
    await boss.waitForSelector('#owner-code');
    await shot(boss, 'owner_code_390');
    await boss.fill('#owner-code', 'WRONG-CODE-1'); await boss.click('#owner-go');
    await toast(boss, 'That is not the code');
    await boss.fill('#owner-code', CODE.toLowerCase()); await boss.click('#owner-go');
    const mine = '.case[data-case="Nils"]';
    await boss.waitForSelector(mine);
    const text = await boss.textContent(mine);
    for (const t of ['Bad chat, Bad name', 'one player reported this', 'nobody wants you here', 'Account', 'Co-op']) expect(text).toContain(t);
    expect(text).not.toContain('Mona'); // (who it was is not told)
    expect(await boss.$$eval(`${mine} [data-verdict]`, (n) => n.map((x) => x.dataset.verdict))).toEqual(Object.keys(VERDICTS));
    await shot(boss, 'owner_390');

    // chat off
    await boss.click(`${mine} [data-verdict="quiet"]`);
    await boss.waitForFunction((s) => !document.querySelector(s), mine);
    await b.click('#btn-chat'); await b.fill('#chat-input', 'can I still write'); await b.press('#chat-input', 'Enter');
    await toast(b, 'chat is off until');
    await shot(b, 'chat_off_pc');
    expect(await log(a)).toEqual(['nobody wants you here']);
    await boss.click('#cases-done');
    await boss.waitForSelector(`${mine} .pill:has-text("Chat off for 7 days")`);
    await shot(boss, 'owner_done_390');
    await boss.click(`${mine} [data-undo]`);
    await boss.waitForFunction((s) => document.querySelector(s) && !document.querySelector(`${s} [data-undo]`), mine);
    expect(await say(b, 'thank you')).toEqual({ ok: true });

    // the name is taken away: they choose another one when the match is over
    await a.evaluate(([id]) => window.__zd.socket.request('report:send', { id, why: 'other' }), [await idOf(b)]);
    await boss.click('#cases-open');
    await boss.waitForSelector(mine);
    await boss.click(`${mine} [data-verdict="name"]`);
    expect(await boss.textContent(`${mine} [data-verdict="name"]`)).toBe('Sure? Tap again');
    await boss.click(`${mine} [data-verdict="name"]`);
    await boss.waitForFunction((s) => !document.querySelector(s), mine);
    await a.waitForFunction(async (id) => window.__zd.game.entities.get(id).name.startsWith('player_'), await idOf(b));
    gameOf(code).finish({ reason: 'all_dead', winnerId: null });
    await b.waitForSelector('#results');
    await b.evaluate(() => window.__zd.leave());
    await b.waitForSelector('#login-newname');
    expect(await b.textContent('.login-note')).toContain('Your name broke the rules');
    expect(await b.inputValue('#login-newname')).toBe('');
    await shot(b, 'name_gone_pc');
    await b.fill('#login-newname', 'Nils'); await b.click('#login-go'); // (the old one is no good)
    await b.waitForFunction(() => !document.querySelector('.login-bad').hidden);
    await b.fill('#login-newname', 'Niklas'); await b.click('#login-go');
    await at(b, 'menu');
    await b.waitForFunction(() => window.__zd.account.username === 'Niklas');

    // out
    await a.evaluate(() => window.__zd.leave()); await at(a, 'menu');
    await together(a, b);
    await a.evaluate(([id]) => window.__zd.socket.request('report:send', { id, why: 'cheat' }), [await idOf(b)]);
    await boss.click('#cases-done'); await boss.click('#cases-open');
    const now = '.case[data-case="Niklas"]';
    await boss.waitForSelector(now);
    await boss.click(`${now} [data-verdict="out"]`); await boss.click(`${now} [data-verdict="out"]`);
    await at(b, 'login');
    await b.waitForFunction(() => /not play/.test(document.querySelector('.login-bad').textContent));
    await shot(b, 'out_pc');
    await a.waitForFunction(() => window.__zd.room.members.length === 1);
    await b.reload(); // the door stays shut
    await at(b, 'login');
    await b.waitForFunction(() => /not play/.test(document.querySelector('.login-bad').textContent), null, { timeout: 20000 });
    problems.splice(0, problems.length, ...problems.filter((p) => !p.startsWith('[Nils]'))); // (the browser writes down that the server hung up)

    // the next time the button is in the settings
    await boss.reload();
    await at(boss, 'menu');
    await boss.waitForFunction(() => window.__zd.owner);
    await boss.click('#btn-settings'); await boss.click('#stab-account'); await boss.click('#set-reports');
    await boss.waitForSelector('#cases-none, .case');
    await bye(a, b, boss);
  }, 120000);
});

it('nothing went wrong along the way', () => expect(problems).toEqual([]));
