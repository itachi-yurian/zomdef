import { createRequire } from 'node:module';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createServer } from 'vite';
import { isAutoName, xpForLevel } from '@zd/shared';
import { ProgressTokens } from '../../backend/src/auth/ProgressTokens.js';
import { createGameServer } from '../../backend/src/server.js';
import { MemoryRepo } from '../../backend/src/services/MemoryRepo.js';
import { AUTH_URL, FakeAuth } from './auth.helpers.js';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright'); // pre-installed Chromium + Playwright

// The way in: the login screen, "Connecting to server…", and the menu only when the server answers.
const repo = new MemoryRepo(), SECRET = 'login-secret', ALL = ['google', 'apple', 'facebook'];
const PHONE = { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true };
let backend, vite, browser, url;
const problems = [];

beforeAll(async () => {
  backend = createGameServer({ port: 0, host: '127.0.0.1', corsOrigins: ['*'], accountRepo: repo, progressSecret: SECRET, reconnectGraceMs: 300, lobbyGraceMs: 20000 });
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

/** Somebody opens the game. `has`: what is on their device from the last time. `agreed`: they have said yes to the rules before. */
async function open({ has = {}, agreed = true, path = '', ways = ALL, linking = true, before = null, ...opts } = {}) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 }, ...opts }), auth = new FakeAuth(repo, { ways, linking });
  await auth.on(ctx);
  await ctx.addInitScript((h) => { if (!localStorage.getItem('zd.tut')) for (const [k, v] of Object.entries({ 'zd.tut': '1', ...h })) localStorage.setItem(k, v); }, { ...(agreed && { 'zd.rules': '1' }), ...has });
  const page = Object.assign(await ctx.newPage(), { auth });
  page.on('pageerror', (e) => problems.push(e.message));
  page.on('console', (m) => m.type() === 'error' && !/status of 4\d\d/.test(m.text()) && problems.push(m.text())); // (a wrong password is a 400)
  await before?.(page);
  await page.goto(url + path);
  return page;
}
const GUEST = { 'zd.name': 'Gus', 'zd.login': 'guest' };
const at = (page, screen) => page.waitForSelector(`#screen-${screen}:not([hidden])`, { timeout: 20000 });
const inMenu = async (page, name) => { await at(page, 'menu'); await page.waitForFunction((n) => window.__zd.socket.online && document.querySelector('#player-name').value === n, name); };
const says = (page, text) => page.waitForFunction((t) => document.querySelector('main.screen:not([hidden])').textContent.includes(t), text, { timeout: 20000 });
/** Writes down every line the connect screen shows, from the start on. */
const listen = (page) => page.addInitScript(() => {
  window.__said = [];
  new MutationObserver(() => { const t = document.querySelector('.link-text')?.textContent; if (t && window.__said.at(-1) !== t) window.__said.push(t); }).observe(document, { childList: true, subtree: true, characterData: true });
});
const fill = async (page, who) => { for (const [id, v] of Object.entries(who)) await page.fill(`#${id}`, v); };
const makeAccount = async (page, name, email = `${name.toLowerCase()}@example.com`) => {
  await page.click('#login-email'); await page.click('[data-mode="up"]');
  await fill(page, { 'acc-name': name, 'acc-email': email, 'acc-pass': 'long-enough' });
  await page.click('#acc-submit');
};

describe('the way into the game', () => {
  it('a new player logs in first, sees "Connecting to server…", and then the menu; the next time it goes straight there', async () => {
    const page = await open({ agreed: false, before: listen });
    await at(page, 'login');
    expect(await page.locator('#screen-menu').isVisible()).toBe(false);
    expect(await page.evaluate(() => window.__zd.socket.online)).toBe(false); // nobody yet
    await page.waitForSelector('.rules-list'); // the rules come first
    expect(await page.locator('.brand, #login-guest').count()).toBe(0);
    await page.click('#login-agree');
    await page.waitForSelector('#login-guest');
    expect(await page.$$eval('.brand', (b) => b.map((x) => x.textContent))).toEqual(['Continue with Google', 'Continue with Apple', 'Continue with Facebook']);
    await page.click('#login-guest');
    await page.fill('#login-name', 'x');
    await page.click('#login-go');
    expect(await page.textContent('.login-bad')).toContain('Invalid name');
    await page.fill('#login-name', 'Nia');
    await page.click('#login-go');
    await inMenu(page, 'Nia');
    const said = await page.evaluate(() => window.__said);
    expect(said).toContain('Connecting to server…');
    expect(said.at(-1)).toBe('Connected!');

    await page.reload();
    await at(page, 'connect');
    await inMenu(page, 'Nia');
    expect(await page.textContent('.link-sub')).toBe('Welcome back, Nia!');
    expect(await page.locator('#screen-login').isVisible()).toBe(false);
    await page.context().close();
  });

  it('only the ways that are switched on have a button', async () => {
    const page = await open({ ways: [] });
    await at(page, 'login');
    expect(await page.locator('.brand').count()).toBe(0);
    expect(await page.locator('#login-email, #login-guest').count()).toBe(2);
    page.auth.ways = ['facebook'];
    await page.reload();
    await page.waitForSelector('#login-facebook');
    expect(await page.locator('.brand').count()).toBe(1);
    await page.context().close();
  });

  it('a server that sleeps: it says so, and goes on when the server is awake', async () => {
    let awake;
    const up = new Promise((r) => { awake = r; });
    const page = await open({ has: GUEST, before: (p) => p.route('**/health', async (route) => { await up; await route.continue(); }) });
    await says(page, 'Waking up the server…');
    expect(await page.textContent('.link-tip')).toMatch(/^Tip /);
    expect(await page.locator('#screen-menu').isVisible()).toBe(false);
    awake();
    await inMenu(page, 'Gus');
    await page.context().close();
  });

  it('no internet: it waits, and goes on by itself; or back to the login screen', async () => {
    const page = await open({ has: GUEST, before: (p) => p.addInitScript(() => { let on = false; Object.defineProperty(navigator, 'onLine', { get: () => on }); window.__net = (v) => { on = v; window.dispatchEvent(new Event(v ? 'online' : 'offline')); }; }) });
    await says(page, 'You are offline');
    await page.click('#link-again');
    await says(page, 'You are offline');
    await page.click('#link-other');
    await at(page, 'login');
    await page.click('#login-guest'); // "Continue as Gus"
    await says(page, 'You are offline');
    await page.evaluate(() => window.__net(true));
    await inMenu(page, 'Gus');
    await page.context().close();
  });

  it('an invite link: a new player types a name and is in the lobby of the friend', async () => {
    const host = await open({ has: GUEST });
    await inMenu(host, 'Gus');
    await host.click('#btn-create');
    const code = (await host.textContent('#room-code')).trim();
    const page = await open({ path: `?join=${code}`, ...PHONE });
    await at(page, 'login');
    expect(await page.textContent('.login-note')).toContain(code);
    await page.fill('#login-name', 'Ivy');
    await page.click('#login-go');
    await at(page, 'lobby');
    await host.waitForFunction(() => window.__zd.room.members.length === 2);
    await page.context().close(); await host.context().close();
  });
});

describe('account binding', () => {
  /** What the window says: 'email: a@b.c, bound', 'google: Not bound yet, bind'. */
  const rows = (page) => page.$$eval('.way', (l) => l.map((w) => `${w.dataset.way}: ${[w.querySelector('small').textContent, w.classList.contains('on') && 'bound', w.querySelector('.way-undo') && 'unbind', w.querySelector('.btn') && 'bind'].filter(Boolean).join(', ')}`));
  const openBinding = async (page) => { await page.click('#btn-account'); await page.click('#btn-binding'); await page.waitForSelector('.way'); };
  const isBound = (page, way) => page.waitForSelector(`.way.on[data-way="${way}"]`, { timeout: 20000 });
  const wrong = async (page, text) => { await page.waitForFunction((t) => document.querySelector('.bind .login-bad:not([hidden])')?.textContent.includes(t), text, { timeout: 20000 }); };
  const signUp = async (page, name) => { await at(page, 'login'); await makeAccount(page, name); await inMenu(page, name); };
  const signOut = async (page) => { await page.click('#btn-account'); await page.click('#btn-signout'); await at(page, 'login'); };
  const fromGoogle = async (page, name) => { await page.click('#login-google'); await page.waitForSelector('#login-newname', { timeout: 20000 }); await page.fill('#login-newname', name); await page.click('#login-go'); await inMenu(page, name); };

  it('the account window says what it is bound with; Google is added there and leads to the same account from then on', async () => {
    const page = await open(PHONE);
    page.auth.people.google = { email: 'bea.g@example.com', name: 'Bea Real Name' };
    await signUp(page, 'Bea');
    const id = await page.evaluate(() => window.__zd.account.id);
    await page.click('#btn-account');
    expect(await page.textContent('#btn-binding')).toBe('Account bindingBound with e-mail');
    await page.click('#btn-binding');
    await page.waitForSelector('.way');
    expect(await rows(page)).toEqual(['email: bea@example.com, bound', 'google: Not bound yet, bind', 'apple: Not bound yet, bind', 'facebook: Not bound yet, bind']);
    await page.click('#bind-google');
    await isBound(page, 'google');
    await inMenu(page, 'Bea'); // (nobody asked them to log in, and the address is clean)
    expect(page.url()).toBe(url);
    expect(await rows(page)).toEqual(['email: bea@example.com, bound', 'google: bea.g@example.com, bound, unbind', 'apple: Not bound yet, bind', 'facebook: Not bound yet, bind']);
    expect(await page.textContent('#toasts')).toContain('Google is bound to your account now');
    await page.reload();
    await inMenu(page, 'Bea');
    expect(await page.locator('.overlay').count()).toBe(0); // (told once)
    await page.click('#btn-account');
    expect(await page.textContent('.acc-ways small')).toBe('Bound with e-mail and Google');
    await page.click('#btn-signout');
    await at(page, 'login');
    await page.click('#login-google');
    await inMenu(page, 'Bea');
    expect(await page.evaluate(() => window.__zd.account.id)).toBe(id);
    await page.context().close();
  });

  it('it can go again, after a question, as long as another way in is left', async () => {
    const page = await open(PHONE);
    page.auth.people.facebook = { email: 'cleo.f@example.com', name: 'Cleo' };
    await signUp(page, 'Cleo');
    await openBinding(page);
    await page.click('#bind-facebook');
    await page.waitForSelector('#unbind-facebook', { timeout: 20000 });
    await page.click('#unbind-facebook');
    await page.click('#btn-unbind-no');
    expect((await rows(page))[3]).toBe('facebook: cleo.f@example.com, bound, unbind');
    await page.click('#unbind-facebook');
    expect(await page.textContent('.dialog[aria-label="Unbind Facebook?"] .dialog-body')).toContain('(cleo.f@example.com)');
    page.auth.linking = false;
    await page.click('#btn-unbind-sure');
    await wrong(page, 'Facebook cannot be unbound right now.');
    page.auth.linking = true;
    await page.click('#unbind-facebook');
    await page.click('#btn-unbind-sure');
    await page.waitForSelector('#bind-facebook');
    expect(await rows(page)).toEqual(['email: cleo@example.com, bound', 'google: Not bound yet, bind', 'apple: Not bound yet, bind', 'facebook: Not bound yet, bind']);
    await page.context().close();
  });

  it('an account from Google gets a password, and its e-mail opens it, too', async () => {
    const page = await open(PHONE);
    page.auth.people.google = { email: 'dora@example.com', name: 'D' };
    await at(page, 'login');
    await fromGoogle(page, 'Dora');
    await openBinding(page);
    expect(await rows(page)).toEqual(['email: Not bound yet, bind', 'google: dora@example.com, bound', 'apple: Not bound yet, bind', 'facebook: Not bound yet, bind']); // (the only one cannot go)
    await page.click('#bind-email');
    await page.fill('#bind-pass', 'short');
    await page.click('#bind-email-go');
    await wrong(page, 'at least 8 characters');
    await page.fill('#bind-pass', 'dora-dora');
    page.auth.stale = true; // logged in long ago
    await page.click('#bind-email-go');
    await wrong(page, 'sign out and log in again');
    page.auth.stale = false;
    await page.click('#bind-email-go');
    await isBound(page, 'email');
    expect((await rows(page))[0]).toBe('email: dora@example.com, bound');
    await page.keyboard.press('Escape');
    await signOut(page);
    await page.click('#login-email');
    await page.click('[data-mode="in"]');
    await fill(page, { 'acc-email': 'dora@example.com', 'acc-pass': 'dora-dora' });
    await page.click('#acc-submit');
    await inMenu(page, 'Dora');
    await page.context().close();
  });

  it('what can go wrong is said in the window: somebody else has it, turned back, no e-mail there, switched off', async () => {
    const page = await open(PHONE);
    page.auth.people.google = { email: 'emil.g@example.com', name: 'E' };
    await at(page, 'login');
    await fromGoogle(page, 'Emil');
    await signOut(page);
    await signUp(page, 'Enya');
    await openBinding(page);
    await page.click('#bind-google');
    await wrong(page, 'This Google account belongs to another game account.');
    await inMenu(page, 'Enya'); // (still)
    for (const [answer, text] of [['error=access_denied&error_description=The+user+denied+your+request', 'You did not finish, so Apple is not bound.'], ['error=server_error&error_code=unexpected_failure&error_description=Error+getting+user+email+from+external+provider', 'Apple did not tell us an e-mail address'], ['code=made-up', 'That did not work.']]) {
      page.auth.answer = answer;
      await page.click('#bind-apple');
      await wrong(page, text);
      expect(page.url()).toBe(url);
    }
    page.auth.linking = false;
    await page.click('#bind-apple');
    await wrong(page, 'Apple cannot be bound right now.');
    expect(await page.locator('#bind-apple').isEnabled()).toBe(true);
    page.auth.down = true;
    await page.click('#bind-apple');
    await wrong(page, 'No connection.');
    problems.splice(0, problems.length, ...problems.filter((x) => !/ERR_INTERNET_DISCONNECTED/.test(x))); // (that was us)
    await page.context().close();
  });

  it('only what is switched on is offered; the window notices when more is; in the lobby and from the settings it works, too', async () => {
    const page = await open({ ways: [], ...PHONE });
    await signUp(page, 'Finn');
    await openBinding(page);
    expect(await rows(page)).toEqual(['email: finn@example.com, bound']);
    expect(await page.textContent('.bind-intro')).toContain('When there are more ways to log in, you can bind them here.');
    await page.keyboard.press('Escape');
    page.auth.ways = ['facebook'];
    page.auth.people.facebook = { email: 'finn.f@example.com', name: 'F' };
    await page.click('#btn-create');
    await at(page, 'lobby');
    const code = (await page.textContent('#room-code')).trim();
    await page.evaluate(() => window.__zd.openAccount());
    await page.click('#btn-binding');
    await page.click('#bind-facebook'); // (it was not there a moment ago)
    await isBound(page, 'facebook');
    await at(page, 'lobby'); // back in the same place
    expect((await page.textContent('#room-code')).trim()).toBe(code);
    await page.context().close();
  });

  it('inside another app Google lets nobody in: it says where to go instead', async () => {
    const page = await open({ ...PHONE, userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/22B83 Instagram 350.0.0.0' });
    await signUp(page, 'Greta');
    await openBinding(page);
    await page.click('#bind-google');
    await wrong(page, 'Open the game in Safari and bind it there.');
    expect(page.auth.asked.some((a) => a.includes('authorize'))).toBe(false);
    await page.context().close();
  });

  it('the window fits every phone', async () => {
    const page = await open(PHONE);
    for (const way of ALL) page.auth.people[way] = { email: `a.really.long.address.${way}@somewhere-far-away.example.com`, name: way };
    await signUp(page, 'Hanna');
    await openBinding(page);
    for (const bound of [0, 1, 2, 3]) {
      if (bound) { await page.click(`#bind-${ALL[bound - 1]}`); await isBound(page, ALL[bound - 1]); await inMenu(page, 'Hanna'); }
      if (bound === 2) continue;
      for (const viewport of [{ width: 320, height: 568 }, { width: 390, height: 664 }, { width: 844, height: 390 }, { width: 820, height: 1180 }]) {
        await page.setViewportSize(viewport);
        await page.waitForTimeout(350);
        const bad = await page.evaluate(() => {
          const out = [], box = (n) => n.getBoundingClientRect(), body = document.querySelector('.bind').closest('.dialog-body');
          if (body.scrollWidth > body.clientWidth + 1) out.push('wider than the window');
          for (const w of document.querySelectorAll('.way')) {
            const r = box(w), who = box(w.querySelector('.way-who')), end = box(w.querySelector('.way-on, .btn')), sign = box(w.querySelector('.way-sign'));
            if (r.left < 0 || r.right > window.innerWidth + 0.5) out.push(`${w.dataset.way} sticks out`);
            if (who.left < sign.right || who.right > end.left + 0.5 || end.right > r.right) out.push(`${w.dataset.way} overlaps`);
            for (const part of [who, end, sign]) if (part.top < r.top || part.bottom > r.bottom) out.push(`${w.dataset.way} is too tall for its row`);
          }
          return out;
        });
        expect(bad, `${bound} ${JSON.stringify(viewport)}`).toEqual([]);
      }
      await page.setViewportSize(PHONE.viewport);
    }
    await page.context().close();
  });
});

describe('accounts', () => {
  it('with an e-mail: what the guest had comes along, and the next time nobody asks', async () => {
    const token = new ProgressTokens(SECRET).signSession({ xp: xpForLevel(7) + 10, stage: 6, coins: 340, owned: ['party_hat'], paid: 7 });
    const page = await open({ has: { ...GUEST, 'zd.progress': token, 'zd.xp': String(xpForLevel(7) + 10) } });
    await inMenu(page, 'Gus');
    expect(await page.textContent('#btn-account')).toBe('Log in');
    await page.click('#btn-account');
    await at(page, 'login');
    await page.click('#login-back'); // changed their mind…
    await at(page, 'menu');
    await page.click('#btn-account'); // …twice
    await makeAccount(page, 'Gusta');
    await inMenu(page, 'Gusta');
    await page.waitForFunction(() => [...document.querySelectorAll('.toast')].some((t) => /on your account now: level 7 and 340 coins/.test(t.textContent)));
    expect(repo._byName('Gusta')).toMatchObject({ prog: { coins: 340 } });
    expect(await page.evaluate(() => [localStorage.getItem('zd.progress'), window.__zd.menu.level])).toEqual([null, 7]);
    await page.reload();
    await inMenu(page, 'Gusta');
    expect(await page.textContent('.link-sub')).toBe('Welcome back, Gusta!');
    await page.context().close();
  });

  it('a wrong password, and an e-mail that has an account already', async () => {
    const page = await open();
    await at(page, 'login');
    await makeAccount(page, 'Pam', 'pam@example.com');
    await inMenu(page, 'Pam');
    await page.click('#btn-account'); await page.click('#btn-signout');
    await at(page, 'login');
    await page.click('#login-email');
    expect(await page.locator('#acc-name').isVisible()).toBe(false); // they have an account: "Sign in" comes first
    await fill(page, { 'acc-email': 'pam@example.com', 'acc-pass': 'not-this-one' });
    await page.click('#acc-submit');
    await says(page, 'Wrong e-mail or password.');
    await page.click('[data-mode="up"]');
    await fill(page, { 'acc-name': 'Pam2', 'acc-email': 'pam@example.com', 'acc-pass': 'long-enough' });
    await page.click('#acc-submit');
    await says(page, 'There is already an account with this e-mail.');
    await page.click('[data-mode="in"]');
    await page.fill('#acc-pass', 'long-enough');
    await page.press('#acc-pass', 'Enter');
    await inMenu(page, 'Pam');
    await page.context().close();
  });

  it.each(ALL)('with %s: there and back, choose a name, play', async (way) => {
    const page = await open(PHONE), name = `Zo-${way}`.slice(0, 16);
    page.auth.people[way] = { email: `${way}@example.com`, name: 'Zoe Real Name' };
    await at(page, 'login');
    await page.click(`#login-${way}`);
    await page.waitForSelector('#login-newname', { timeout: 20000 });
    expect(page.auth.asked.some((a) => a.startsWith('authorize?') && a.includes(`provider=${way}`) && a.includes('code_challenge='))).toBe(true);
    expect(page.url()).toBe(url); // (nothing of it stays in the address)
    expect(await page.inputValue('#login-newname')).toBe(''); // their real name is nobody's business
    await page.fill('#login-newname', 'gusta');
    await page.click('#login-go');
    await says(page, 'Somebody already has that name.');
    await page.fill('#login-newname', name);
    await page.click('#login-go');
    await inMenu(page, name);
    expect(repo._byName(name)).toBeTruthy();
    await page.reload(); // the next time: no questions
    await inMenu(page, name);
    await page.context().close();
  });

  it('whoever turns back at Google can try again or play as a guest', async () => {
    const page = await open({ has: { 'zd.name': 'Tim' } });
    page.auth.answer = 'error=access_denied&error_description=The+user+denied+your+request';
    await page.click('#login-google');
    await says(page, 'You did not finish signing in.');
    expect(page.url()).toBe(url);
    page.auth.answer = 'code=made-up';
    await page.click('#login-google');
    await says(page, 'Signing in with Google did not work.');
    await page.click('#login-guest');
    await inMenu(page, 'Tim');
    await page.context().close();
  });

  it('inside another app Google lets nobody in: it says so and helps', async () => {
    const page = await open({ ...PHONE, userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/22B83 Instagram 350.0.0.0' });
    await page.click('#login-google');
    await says(page, 'Google does not let you sign in inside another app. Open the game in Safari');
    expect(await page.locator('#login-copy').isVisible()).toBe(true);
    expect(page.auth.asked.some((a) => a.startsWith('authorize'))).toBe(false);
    await page.context().close();
  });

  it('a guest logs in from the lobby and keeps the place; the friend stays too', async () => {
    const page = await open({ has: GUEST }), friend = await open({ has: { 'zd.name': 'Flo', 'zd.login': 'guest' } });
    page.auth.people.google = { email: 'lobby@example.com', name: 'L' };
    await inMenu(page, 'Gus'); await inMenu(friend, 'Flo');
    await page.click('#btn-create');
    const code = (await page.textContent('#room-code')).trim();
    await page.click('#btn-invite');
    await page.click('#friends-signin');
    await at(page, 'login');
    await friend.fill('#join-code', code); await friend.click('#btn-join');
    await at(friend, 'lobby');
    await page.waitForFunction(() => window.__zd.room.members.length === 2);
    expect(await page.locator('#screen-login').isVisible()).toBe(true); // (somebody coming in doesn't take the login screen away)
    await page.click('#login-google');
    await page.waitForSelector('#login-newname', { timeout: 20000 });
    await page.fill('#login-newname', 'Lobbyist');
    await page.click('#login-go');
    await at(page, 'lobby');
    expect((await page.textContent('#room-code')).trim()).toBe(code);
    await friend.waitForFunction(() => window.__zd.room.members.map((m) => m.name).sort().join() === 'Flo,Lobbyist');
    await page.context().close(); await friend.context().close();
  });

  it('Ranked needs an account: the login screen says why, and the arrow leads back', async () => {
    const page = await open({ has: GUEST });
    await inMenu(page, 'Gus');
    await page.click('#btn-ranked'); await page.click('#btn-play');
    await says(page, 'Log in to play Ranked.');
    await page.keyboard.press('Escape');
    await at(page, 'menu');
    await page.click('#btn-classic');
    await page.context().close();
  });

  it('signing out leads to the login screen; deleting the account, too, and then it is gone', async () => {
    const page = await open({ has: { 'zd.name': 'Olga' } });
    await at(page, 'login');
    await makeAccount(page, 'Quinn');
    await inMenu(page, 'Quinn');
    await page.click('#btn-account'); await page.click('#btn-signout');
    await at(page, 'login');
    expect(await page.evaluate(() => window.__zd.socket.socket)).toBe(null);
    expect(await page.textContent('#login-guest')).toBe('Continue as Olga');
    await page.reload();
    await at(page, 'login'); // (still)
    await page.click('#login-email');
    await fill(page, { 'acc-email': 'quinn@example.com', 'acc-pass': 'long-enough' });
    await page.click('#acc-submit');
    await inMenu(page, 'Quinn');
    await page.click('#btn-account'); await page.click('#btn-delete');
    await page.click('#btn-delete-no');
    expect(repo._byName('Quinn')).toBeTruthy();
    await page.click('#btn-account'); await page.click('#btn-delete'); await page.click('#btn-delete-sure');
    await at(page, 'login');
    expect(repo._byName('Quinn')).toBeFalsy();
    await page.click('#login-guest');
    await inMenu(page, 'Olga');
    await page.context().close();
  });

  it('an account that is gone: "Please log in again", not a guest without a word', async () => {
    const page = await open();
    await at(page, 'login');
    await makeAccount(page, 'Rita');
    await inMenu(page, 'Rita');
    await repo.erase(repo._byName('Rita').id); // (on another device)
    await page.evaluate(() => sessionStorage.clear()); // the next day
    await page.reload();
    await says(page, 'Please log in again.');
    expect(await page.locator('#screen-login').isVisible()).toBe(true);
    await page.context().close();
  });

  it('signed out on another device: the account window notices, and says that they have to log in again', async () => {
    const page = await open(PHONE);
    await at(page, 'login');
    await makeAccount(page, 'Sina');
    await inMenu(page, 'Sina');
    page.auth.ended = true;
    await page.click('#btn-account');
    await at(page, 'login');
    await says(page, 'Please log in again.');
    expect(await page.locator('.overlay').count()).toBe(0);
    page.auth.ended = false;
    await page.click('#login-email');
    await page.click('[data-mode="in"]');
    await fill(page, { 'acc-email': 'sina@example.com', 'acc-pass': 'long-enough' });
    await page.click('#acc-submit');
    await inMenu(page, 'Sina');
    await page.click('#btn-account');
    await page.click('#btn-signout'); // themselves: nobody has to tell them
    await at(page, 'login');
    expect(await page.textContent('#screen-login')).not.toContain('Please log in again.');
    await page.context().close();
  });

  it('the login screen fits every phone, and the privacy page opens', async () => {
    for (const viewport of [{ width: 320, height: 568 }, { width: 390, height: 664 }, { width: 844, height: 390 }, { width: 820, height: 1180 }]) {
      const page = await open({ ...PHONE, viewport });
      await page.waitForSelector('#login-facebook');
      await page.waitForTimeout(500);
      const bad = await page.evaluate(() => {
        const W = window.innerWidth, out = [];
        for (const n of document.querySelectorAll('.login-card .brand, .login-card .btn:not([hidden]), .login-wrap .menu-title img')) {
          const r = n.getBoundingClientRect();
          if (r.width && (r.left < 0 || r.right > W + 0.5)) out.push(n.id || n.className);
        }
        for (const b of document.querySelectorAll('.brand')) { const l = b.querySelector('span').getBoundingClientRect(), t = b.querySelector('b').getBoundingClientRect(), r = b.getBoundingClientRect(); if (t.left < l.right || t.right > r.right) out.push(`text of ${b.id}`); }
        const card = document.querySelector('.login-card').getBoundingClientRect(), logo = document.querySelector('.login-wrap .menu-title img').getBoundingClientRect();
        if (card.left < logo.right && card.right > logo.left && card.top < logo.bottom && card.bottom > logo.top) out.push('card over the title');
        return out;
      });
      expect(bad, JSON.stringify(viewport)).toEqual([]);
      await page.context().close();
    }
    const page = await open();
    await page.click('#login-privacy');
    await page.waitForSelector('h1:has-text("Privacy")');
    await page.click('.back');
    await at(page, 'login');
    await page.context().close();
  });

  it('nothing went wrong along the way', () => {
    expect(problems).toEqual([]);
    expect([...repo.users.values()].some((u) => isAutoName(u.username))).toBe(false); // everybody has a name
  });
});
