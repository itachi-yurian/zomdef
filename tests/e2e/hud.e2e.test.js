import { createRequire } from 'node:module';
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { createServer } from 'vite';
import { createGameServer } from '../../backend/src/server.js';
import { AUTH_URL, FakeAuth } from './auth.helpers.js';
import { played } from './helpers.js';
import { MemoryRepo } from '../../backend/src/services/MemoryRepo.js';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const SHOTS = process.env.E2E_SHOTS || '/tmp/claude-0/s/155799717771/scratchpad/shots';
const PHONE = { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, deviceScaleFactor: 1 };

const repo = new MemoryRepo();
let backend, vite, browser, url;
const problems = [];

beforeAll(async () => {
  backend = createGameServer({ port: 0, host: '127.0.0.1', corsOrigins: ['*'], accountRepo: repo, reconnectGraceMs: 5000 });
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

/** A page with the menu open; `account`: signed in (see friends.e2e.test.js). */
async function open(name, { account = false, ...opts } = {}) {
  const user = account ? repo.register(name) : null, token = user && [...repo.tokens].find(([, id]) => id === user.id)[0];
  const ctx = await browser.newContext({ reducedMotion: 'reduce', ...opts }); // (nothing slides while we measure)
  await new FakeAuth(repo).on(ctx);
  await played(ctx);
  await ctx.addInitScript(([t, id, username]) => {
    if (t) localStorage.setItem('sb-e2e-auth-token', JSON.stringify({ access_token: t, refresh_token: 'r', token_type: 'bearer', expires_in: 9e5, expires_at: Math.floor(Date.now() / 1000) + 9e5, user: { id, email: 'player@example.com', user_metadata: { username } } }));
  }, [token, user?.id, name]);
  const page = await ctx.newPage();
  page.on('pageerror', (e) => problems.push(`[${name}] ${e.message}`));
  page.on('console', (m) => m.type() === 'error' && problems.push(`[${name}] console: ${m.text()}`));
  await page.goto(url);
  return page;
}
const inMatch = (page) => page.waitForFunction(() => window.__zd.game?.prediction && window.__zd.game.you && !document.querySelector('.curtain'), null, { timeout: 45000 }); // (and the pictures are loaded)
/** A match alone; returns the server's room, too. */
async function solo(name, opts = PHONE) {
  const page = await open(name, opts);
  await page.fill('#player-name', name);
  await page.click('#btn-create');
  await page.waitForSelector('#btn-start:not([disabled])');
  const code = (await page.textContent('#room-code')).trim();
  await page.click('#btn-start');
  await inMatch(page);
  return { page, room: backend.rooms.rooms.get(code).game };
}

/** What lies over something else, off the screen, or under something that takes the tap. */
const mistakes = (page) => page.evaluate(() => {
  const PARTS = ['.hud-card', '#hud-res', '#btn-antidote', '#hud-wave', '.hud-tc', '#btn-chat', '#btn-pause', '.minimap-wrap', '.toast', '.chat-line', '#ammo', '#hotbar', '#joystick', '.abtn'];
  const shown = (e) => e.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true }) && e.getBoundingClientRect().width > 1;
  const log = document.querySelector('#chat-log').getBoundingClientRect(), out = [], parts = [];
  for (const sel of PARTS) for (const e of document.querySelectorAll(sel)) {
    if (!shown(e)) continue;
    let { left: l, top: t, right: r, bottom: b } = e.getBoundingClientRect();
    if (sel === '.chat-line') { if (l >= log.right) continue; t = Math.max(t, log.top); b = Math.min(b, log.bottom); } // (lines without room are left out)
    parts.push({ e, name: e.id || sel, l, t, r, b, disc: sel === '.abtn' || sel === '#joystick' });
    if (l < -1 || t < -1 || r > innerWidth + 1 || b > innerHeight + 1) out.push(`${e.id || sel} is off the screen`);
  }
  const mid = (p) => [(p.l + p.r) / 2, (p.t + p.b) / 2, (p.r - p.l) / 2], near = (v, a, b) => Math.max(a, Math.min(v, b));
  const touch = (p, q) => {
    if (Math.min(p.r, q.r) - Math.max(p.l, q.l) < 2 || Math.min(p.b, q.b) - Math.max(p.t, q.t) < 2) return false;
    if (!p.disc && !q.disc) return true;
    const [x, y, k] = mid(p.disc ? p : q), o = p.disc ? q : p; // (round buttons: their corners do not count)
    if (o.disc) { const [a, b, c] = mid(o); return Math.hypot(x - a, y - b) < k + c - 2; }
    return Math.hypot(x - near(x, o.l, o.r), y - near(y, o.t, o.b)) < k - 2;
  };
  parts.forEach((p, i) => parts.slice(i + 1).forEach((q) => { if (!p.e.contains(q.e) && !q.e.contains(p.e) && touch(p, q)) out.push(`${p.name} × ${q.name}`); }));
  for (const b of document.querySelectorAll('#hud button')) {
    const r = b.getBoundingClientRect(), bar = b.closest('.hotbar')?.getBoundingClientRect(), x = r.left + r.width / 2;
    if (!shown(b) || b.closest('.overlay, .sheet') || (bar && (x < bar.left || x > bar.right)) || getComputedStyle(b).pointerEvents === 'none') continue;
    const top = document.elementFromPoint(x, r.top + r.height / 2);
    if (!b.contains(top)) out.push(`${b.id || b.className} is under ${top?.id || top?.className}`);
  }
  return [...new Set(out)];
});

describe('the match screen', () => {
  it('a full screen on every kind of device: nothing lies over anything else', async () => {
    const { page, room } = await solo('Packed');
    const me = [...room.players.values()][0], waves = room.waves.get('coop');
    // a break before a late wave with everything there can be: many weapons, a bite and the cure, materials, messages, chat
    waves.wave = 23; waves.timer = 600; waves.plan = { wave: 24, horde: 1, raid: 2, hd: [200, 200, 5], rd: [3000, 200, 7, 5] };
    for (const w of ['assault_rifle', 'shotgun', 'smg', 'sniper_rifle']) me.giveWeapon(w);
    Object.assign(me, { infected: 80 }); me.gear.antidote = 2; me.dirty = true;
    await page.waitForSelector('#btn-antidote:not([hidden])');
    await page.waitForSelector('#btn-start-wave');
    const NOTES = [['Wave 23 cleared! Time to loot and build', 'good'], ['Bag full: no room for more wood', 'warn'], ['Next wave: horde from NW, 5 raiders from NE', 'info']];
    const fill = () => page.evaluate((notes) => {
      const { hud } = window.__zd.game;
      document.querySelectorAll('.toast').forEach((t) => t.remove());
      hud.renderChatLog(['Help!', 'I need ammo for my rifle, has anybody got some?', 'Thanks!', 'Come to the base, I have a lot of ammo for you', 'Nice!'].map((text, i) => ({ name: 'Marble', text, color: '#7ed957', at: i })), 5, 300);
      for (const [text, kind] of notes) hud.flash(text, kind, 60000);
    }, NOTES);
    for (const [w, h] of [[390, 844], [375, 667], [360, 640], [844, 390], [667, 375], [820, 1180]]) {
      await page.setViewportSize({ width: w, height: h });
      await page.waitForTimeout(250);
      await fill();
      await page.waitForTimeout(400);
      await page.screenshot({ path: `${SHOTS}/hud-full-${w}x${h}.png` });
      expect(await mistakes(page), `${w}x${h}`).toEqual([]);
      // where there is no room for all the messages, the oldest are the ones to go
      const said = NOTES.map(([text]) => text), all = await page.locator('.toast:not(.out)').allTextContents();
      const shown = [...new Set(all.filter((t) => said.includes(t)))]; // (the game itself may announce the wave at the same moment)
      expect(shown.length, `${w}x${h}`).toBeGreaterThan(0);
      expect(shown, `${w}x${h}`).toEqual(said.slice(-shown.length));
    }
    await page.context().close();
  });

  it('a PC: small panels, nothing over anything else, the middle stays free', async () => {
    const { page, room } = await solo('Deskmate', { viewport: { width: 1280, height: 720 } });
    const me = [...room.players.values()][0];
    for (const w of ['assault_rifle', 'shotgun', 'smg', 'sniper_rifle']) me.giveWeapon(w);
    me.infected = 80; me.dirty = true;
    await page.waitForSelector('#btn-antidote:not([hidden])');
    await page.evaluate(() => { for (const t of ['Wave 23 cleared! Time to loot and build', 'Next wave: horde from NW, 5 raiders from NE']) window.__zd.game.hud.flash(t, 'info', 60000); });
    await page.waitForTimeout(400);
    await page.screenshot({ path: `${SHOTS}/hud-full-pc.png` });
    expect(await mistakes(page)).toEqual([]);
    const over = await page.evaluate(() => document.elementsFromPoint(innerWidth / 2, innerHeight / 2).filter((e) => e.matches('#hud .panel, #hud button, .toast')).length);
    expect(over).toBe(0);
    await page.context().close();
  });

  it('the transparency slider works at once, in the middle of a match, and is remembered', async () => {
    const { page } = await solo('Glassy');
    const seen = () => page.evaluate(() => [Number(getComputedStyle(document.querySelector('.hud-card'), '::before').opacity), document.querySelector('.peeker')?.textContent ?? '']);
    expect((await seen())[0]).toBeCloseTo(0.5);
    await page.click('#btn-pause');
    await page.click('.dialog >> text=Settings');
    await page.click('#stab-graphics');
    const slide = page.locator('#set-hudClear');
    for (const [v, a, says] of [['1', 0, /Only icons and texts/], ['0', 1, /Solid/], ['0.8', 0.2, /80%/]]) {
      await slide.fill(v);
      await expect.poll(async () => (await seen())[0], { timeout: 2000 }).toBeCloseTo(a);
      expect((await seen())[1]).toMatch(says);
    }
    // while it moves, the windows step aside and show the game
    await page.waitForFunction(() => !document.body.classList.contains('peek'));
    await slide.evaluate((n) => { n.value = '0.6'; n.dispatchEvent(new Event('input', { bubbles: true })); });
    expect(await page.evaluate(() => document.body.classList.contains('peek'))).toBe(true);
    await page.screenshot({ path: `${SHOTS}/hud-slider.png` });
    await slide.evaluate((n) => n.dispatchEvent(new Event('change', { bubbles: true })));
    await page.waitForFunction(() => !document.body.classList.contains('peek'));
    await page.reload();
    await inMatch(page); // (back in the same match)
    expect((await seen())[0]).toBeCloseTo(0.4);
    await page.context().close();
  });

  it('a phone held upright: the chat can be closed again, and typed lines have a Send button', async () => {
    const { page } = await solo('Chatty');
    const panel = page.locator('#chat-panel');
    await page.tap('#btn-chat');
    await panel.waitFor({ state: 'visible' });
    await page.tap('#btn-chat-close'); // (fails if anything lies over it)
    await panel.waitFor({ state: 'hidden' });
    await page.tap('#btn-chat');
    await page.fill('#chat-panel input', 'Hello there');
    await page.tap('#chat-panel form button[type="submit"]');
    await page.waitForSelector('.chat-line:has-text("Hello there")');
    await page.waitForTimeout(300);
    if (await panel.isHidden()) await page.tap('#btn-chat');
    await page.touchscreen.tap(195, 700); // beside it
    await panel.waitFor({ state: 'hidden' });
    await page.context().close();
  });

  it('Ranked: the menu in a match says what leaving costs', async () => {
    const page = await open('Climber', { ...PHONE, account: true });
    await page.waitForFunction(() => window.__zd.socket.online && window.__zd.socket.session.signedIn);
    await page.click('#btn-ranked');
    await page.click('#btn-play');
    await page.waitForSelector('#btn-ready, #btn-start');
    const room = await page.evaluate(() => window.__zd.room);
    expect(room.ranked).toBe(true);
    if (await page.locator('#btn-start:not([disabled])').count()) await page.click('#btn-start');
    await inMatch(page);
    await page.click('#btn-pause');
    expect(await page.textContent('#pause-ranked')).toMatch(/waves you cleared count.*30 rank points/);
    await page.context().close();
  });

  it('without errors in the browser', () => expect(problems).toEqual([]));
});
