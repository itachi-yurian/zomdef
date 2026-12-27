import { createRequire } from 'node:module';
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { createServer } from 'vite';
import { createGameServer } from '../../backend/src/server.js';
import { comeBack, played } from './helpers.js';
import { ProgressTokens } from '../../backend/src/auth/ProgressTokens.js';
import { LEVELS_WITH_LOOKS, levelCoinsBetween, levelForXp, xpForLevel } from '../../shared/index.js';
import { VERSIONS } from '../../frontend/src/versions.js';

const require = createRequire(import.meta.url);
const { chromium, devices } = require('playwright');
const SHOTS = process.env.E2E_SHOTS || '/tmp/claude-0/s/155799717771/scratchpad/shots';

let backend, vite, browser, url;
const problems = [];
async function watch(page, label) {
  await played(page); // (straight to the menu)
  page.on('console', (m) => m.type() === 'error' && problems.push(`[${label}] console: ${m.text()}`));
  page.on('pageerror', (e) => problems.push(`[${label}] pageerror: ${e.message}`));
}

beforeAll(async () => {
  backend = createGameServer({ port: 0, host: '127.0.0.1', corsOrigins: ['*'], reconnectGraceMs: 5000, progressSecret: 'e2e-secret', resultsLingerMs: 500 });
  const bport = await backend.listen(0, '127.0.0.1');
  process.env.VITE_BACKEND_URL = `http://127.0.0.1:${bport}`;
  vite = await createServer({ root: 'frontend', server: { port: 0, host: '127.0.0.1' }, logLevel: 'error', configFile: 'frontend/vite.config.js' });
  await vite.listen();
  url = `http://127.0.0.1:${vite.httpServer.address().port}/`;
  browser = await chromium.launch();
});
afterAll(async () => { await browser?.close(); await vite?.close(); await backend?.close(); });

/** A window slides in when it opens: where it is, once it has arrived. */
async function dialogBox(page, sel = '.dialog') {
  await page.locator(sel).evaluate((e) => Promise.all(e.getAnimations().map((a) => a.finished)).then(() => {}));
  return page.locator(sel).boundingBox();
}

async function soloCoop(page, name) {
  await page.goto(url);
  await page.fill('#player-name', name);
  await page.click('#btn-create');
  await page.waitForSelector('#btn-start:not([disabled])');
  const code = (await page.textContent('#room-code')).trim();
  await page.click('#btn-start');
  await page.waitForFunction(() => window.__zd.game?.prediction && window.__zd.game.you);
  return backend.rooms.rooms.get(code).game;
}

describe('new features in the browser', () => {
  it('somebody new is offered the training once, and is taught step by step', async () => {
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 } });
    const page = await ctx.newPage();
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.stack.split('\n').slice(0, 5).join(' | ')));
    await page.goto(url);
    await page.click('#login-agree'); // (the rules come before a name)
    await page.click('#login-guest');
    await page.fill('#login-name', 'Newbie');
    await page.click('#login-go');
    await page.click('#btn-play');
    await page.click('#btn-offer-training');
    await page.waitForSelector('#coach');
    await page.waitForFunction(() => /Walk to the arrow/.test(document.querySelector('#coach').textContent));
    const room = [...backend.rooms.rooms.values()].find((r) => r.tutorial).game, p = [...room.players.values()][0];
    const { mark } = room.rules;
    p.x = mark.x; p.y = mark.y;
    await page.waitForFunction(() => /Chop wood/.test(document.querySelector('#coach').textContent));
    expect(await page.evaluate(() => document.querySelector('[data-w="axe"]').classList.contains('coach-hi'))).toBe(true);
    await page.keyboard.press('Digit3');
    await page.waitForFunction(() => /hold the left mouse button/.test(document.querySelector('#coach').textContent));
    room.finish({ reason: 'trained', winnerId: p.id });
    await page.waitForFunction(() => /100 coins/.test(document.querySelector('#trained-gift')?.textContent ?? ''));
    await page.click('#btn-trained-menu');
    await page.waitForSelector('#btn-play:visible');
    // not asked again, and the cap is there
    await page.click('#btn-customize');
    await page.click('.look-tabs [data-tab="hat"]');
    expect(await page.locator('[data-look="hat:cadet"]').isEnabled()).toBe(true);
    await page.keyboard.press('Escape');
    await page.click('#btn-play');
    await page.waitForSelector('#room-code');
    expect(errors).toEqual([]);
    await ctx.close();
  });

  it('rude names are refused before connecting', async () => {
    const page = await played(await browser.newPage());
    await page.goto(url);
    await page.fill('#player-name', 'Sh1t Lord');
    await page.click('#btn-play');
    await page.waitForSelector('.toast');
    expect(await page.locator('.toast').first().textContent()).toMatch(/different name/);
    await page.close();
  });

  it('new zombies, crossbow + grenade, quick chat, skill tree, looks in the match', async () => {
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 } });
    const page = await ctx.newPage();
    await watch(page, 'desk');
    // a player who has earned level 21 picks some looks first
    await played(page, { 'zd.progress': new ProgressTokens('e2e-secret').sign(250000), 'zd.xp': '250000', 'zd.look': JSON.stringify({ hat: 'viking', color: 'navy', skin: 'gold', gender: 'woman', tone: 'cocoa', hair: 'long', dye: 'ginger' }) });
    const room = await soloCoop(page, 'Looker');
    const me = [...room.players.values()][0];
    expect(me).toMatchObject({ hat: 'viking', skin: 'gold', color: '#3d5afe' });
    expect(await page.evaluate(() => { const g = window.__zd.game, p = g.entities.get(g.me); return [p.hat, p.wskin, p.woman, p.style, p.skin, p.hair]; })).toEqual(['viking', 'gold', true, 'long', '#6f4630', '#d3702f']);

    // zombies of the three new types in front of the player
    for (const [t, dx, dy] of [['crawler', 120, -60], ['shielder', 150, 0], ['splitter', 130, 70]]) { const z = room.zsys.spawn(t, 'coop', me.x + dx, me.y + dy); z.aim = Math.PI; z.cd = 99; }
    for (const z of room.zombies.values()) z.tp = null;
    me.giveWeapon('crossbow'); me.giveWeapon('grenade'); me.reserve.bolt = 30; me.reserve.grenade = 6;
    await page.waitForTimeout(400);
    expect(await page.locator('#hotbar .slot').count()).toBe(6);
    expect(await page.textContent('#hotbar .slot[data-w="grenade"] .k')).toBe('6'); // keys follow the weapons you own
    await page.keyboard.press('Digit5');
    await page.waitForFunction(() => window.__zd.game.you.cur === 'crossbow');
    await page.screenshot({ path: `${SHOTS}/f1-new-zombies.png` });
    await page.evaluate(() => window.__zd.game.camera.setZoom(2.6));
    await page.waitForTimeout(500);
    await page.screenshot({ path: `${SHOTS}/f1b-closeup.png` });
    await page.evaluate(() => window.__zd.game.camera.setZoom(1));

    // quick chat: button -> phrase -> bubble over our head
    await page.click('#btn-chat');
    await page.click('#chat-panel [data-chat="0"]');
    await page.waitForFunction(() => { const g = window.__zd.game; return g.entities.get(g.me).chat?.text === 'Help!'; });
    await page.waitForTimeout(150);
    await page.screenshot({ path: `${SHOTS}/f2-chat.png` });

    // the skill tree in the middle of a match: every level is a point, and what you learn counts at once
    const health = me.maxHealth;
    expect(await page.textContent('#btn-skills')).toBe(`${me.level - 1} skill points`);
    await page.click('#btn-skills');
    await page.click('.sk-dialog [data-skill="tough"]');
    await page.screenshot({ path: `${SHOTS}/f3-skill-tree.png` });
    expect(await page.locator('#btn-reset-skills').count()).toBe(0); // (points come back in the menu only)
    await page.click('#btn-learn');
    await page.waitForSelector('.sk-dialog [data-skill="tough"].has');
    expect(me.skills).toEqual({ tough: 1 });
    expect(me.maxHealth).toBeGreaterThan(health);
    await page.keyboard.press('KeyK');
    await page.waitForSelector('.sk-dialog', { state: 'detached' });
    expect(await page.isVisible('#btn-skills')).toBe(false); // seen: it comes back with the next level

    // throw a grenade at the group
    await page.keyboard.press('Digit6');
    await page.waitForFunction(() => window.__zd.game.you.cur === 'grenade');
    const hpBefore = [...room.zombies.values()].reduce((a, z) => a + z.hp, 0);
    const s = await page.evaluate(() => { const g = window.__zd.game, p = g.entities.get(g.me); return { x: g.camera.worldToScreenX(p.x + 140), y: g.camera.worldToScreenY(p.y) }; });
    await page.mouse.move(s.x, s.y);
    await page.mouse.down(); await page.waitForTimeout(400); await page.mouse.up(); // the weapon switch has a 0.2 s delay
    await page.waitForTimeout(220);
    await page.screenshot({ path: `${SHOTS}/f4-grenade.png` });
    await page.waitForTimeout(700);
    const hpAfter = [...room.zombies.values()].reduce((a, z) => a + z.hp, 0);
    expect(hpAfter).toBeLessThan(hpBefore);
    expect(problems).toEqual([]);
    await ctx.close();
  });

  it('Customize screen: who you are, level, locked items, choosing a look (phone)', async () => {
    const ctx = await browser.newContext({ ...devices['iPhone 13'] });
    const page = await ctx.newPage();
    await watch(page, 'phone');
    await played(page, { 'zd.progress': new ProgressTokens('e2e-secret').sign(3200), 'zd.xp': '3200' });
    await page.goto(url);
    expect(await page.textContent('#btn-customize .lvl-pip')).toBe('Lv 4');
    await page.click('#btn-customize');
    await page.waitForSelector('.customize');
    // you: a character made up by chance until you choose; nothing of it is locked
    const look = () => page.evaluate(() => JSON.parse(localStorage.getItem('zd.look')));
    expect(Object.keys(await look())).toEqual(expect.arrayContaining(['gender', 'tone', 'hair', 'dye']));
    expect(await page.locator('.look-you button[disabled]').count()).toBe(0);
    await page.click('[data-look="gender:man"]');
    await page.click('[data-look="hair:beard"]');
    await page.click('[data-look="gender:woman"]');
    expect((await look()).hair).not.toBe('beard'); // …a typical hairdo comes with it, and yours is back when you change your mind
    await page.click('[data-look="gender:man"]');
    expect(await look()).toMatchObject({ gender: 'man', hair: 'beard' });
    await page.click('[data-look="gender:woman"]');
    await page.click('[data-look="tone:espresso"]');
    await page.click('[data-look="hair:pigtails"]');
    await page.click('[data-look="dye:candy"]');
    expect(await page.getAttribute('[data-look="tone:espresso"]', 'aria-checked')).toBe('true');
    expect(await look()).toMatchObject({ gender: 'woman', tone: 'espresso', hair: 'pigtails', dye: 'candy' });
    await page.screenshot({ path: `${SHOTS}/f5-character-phone.png` });
    await page.click('.look-tabs [data-tab="hat"]');
    expect(await page.locator('.look-tile.locked').count()).toBeGreaterThan(5);
    expect(await page.isDisabled('[data-look="hat:crown"]')).toBe(true);
    await page.click('[data-look="hat:bandana"]');
    await page.click('.look-tabs [data-tab="color"]');
    await page.click('[data-look="color:teal"]');
    await page.waitForTimeout(150);
    await page.screenshot({ path: `${SHOTS}/f5-customize-phone.png` });
    expect(JSON.parse(await page.evaluate(() => localStorage.getItem('zd.look')))).toMatchObject({ hat: 'bandana', color: 'teal', gender: 'woman', hair: 'pigtails' });
    expect(problems).toEqual([]);
    await ctx.close();
  });

  it('pets need a level and coins; classes open at level 5 (phone)', async () => {
    const ctx = await browser.newContext({ ...devices['iPhone 13'] });
    const page = await ctx.newPage();
    await watch(page, 'shop');
    await page.goto(url);
    const be = async (xp, coins) => {
      await comeBack(page, { 'zd.progress': new ProgressTokens('e2e-secret').sign(xp, 0, coins, [], null, levelForXp(xp)), 'zd.xp': xp, 'zd.coins': coins }); // (paid for their levels)
      await page.fill('#player-name', 'Pia');
    };
    const chosen = () => page.getAttribute('.look-tiles .on', 'data-look');
    await be(3200, 130); // level 4
    // the classes can be looked at, but not picked
    expect(await page.textContent('#btn-class b')).toBe('From level 5');
    await page.click('#btn-class');
    expect(await page.locator('.dialog .cls-card').count()).toBe(5);
    expect(await page.locator('.dialog button.cls-card').count()).toBe(0);
    await page.keyboard.press('Escape');
    await page.click('#btn-customize');
    await page.click('.look-tabs [data-tab="pet"]');
    expect(await chosen()).toBe('pet:none'); // nobody starts with one
    await page.click('[data-look="pet:drone"]');
    expect(await page.textContent('#buy-bar')).toMatch(/From level 5 on, for 300 coins/);
    await page.click('[data-look="pet:dog_choco"]');
    expect(await page.textContent('#buy-bar')).toMatch(/20 more coins needed/);
    await page.click('[data-look="pet:dog"]');
    const box = await page.locator('#btn-buy').boundingBox();
    expect(box.y + box.height).toBeLessThanOrEqual(page.viewportSize().height); // always in sight
    await page.click('#btn-buy');
    await page.waitForFunction(() => /Owned/.test(document.querySelector('[data-look="pet:dog"]').textContent));
    expect(await chosen()).toBe('pet:dog');
    expect(await page.textContent('#coin-balance')).toBe('30');
    await page.screenshot({ path: `${SHOTS}/f8-pets-phone.png` });
    await page.keyboard.press('Escape');
    expect([...backend.sessions.byId.values()].at(-1)).toMatchObject({ coins: 30, owned: ['dog'], look: { pet: 'dog' } });
    // level 5: pick one, and it is what the lobby and the match know
    await be(6000, 0);
    await page.click('#btn-class');
    await page.click('[data-class="medic"]');
    expect(await page.textContent('#btn-class b')).toBe('Medic');
    for (const [press, says] of [['#btn-ranked', 'Medic'], ['#btn-bomb', 'Not in Bomb'], ['#btn-classic', 'Not in Bomb'], ['#btn-brawl', 'Medic'], ['#btn-coop', 'Medic']]) { // (classes count everywhere but in Bomb)
      await page.click(press);
      expect(await page.textContent('#btn-class b'), press).toBe(says);
    }
    await page.click('#btn-create');
    await page.waitForSelector('#btn-start:not([disabled])');
    expect(await page.textContent('#btn-my-class')).toMatch(/Medic/);
    const code = (await page.textContent('#room-code')).trim();
    await page.click('#btn-start');
    await page.waitForSelector('#btn-special:visible');
    const game = backend.rooms.rooms.get(code).game;
    expect([...game.players.values()][0].cls).toBe('medic');
    await page.waitForFunction(() => !document.querySelector('.curtain'));
    await page.tap('#btn-special');
    await page.waitForFunction(() => /\b(on|cooling)\b/.test(document.querySelector('#btn-special').className));
    expect(problems).toEqual([]);
    await ctx.close();
  });

  it('levels: coins for the ones from before, once, and a page that shows what every one gives (phone)', async () => {
    const ctx = await browser.newContext({ ...devices['iPhone 13'] });
    const page = await ctx.newPage();
    await watch(page, 'levels');
    const xp = xpForLevel(9) + 100;
    await played(page, { 'zd.progress': new ProgressTokens('e2e-secret').sign(xp, 0, 10), 'zd.xp': String(xp), 'zd.coins': '10' });
    await page.goto(url);
    await page.fill('#player-name', 'Lena');
    await page.tap('#btn-levels-mini');
    await page.waitForSelector('.lv-track');
    expect(await page.locator('.lv-step').count()).toBe(LEVELS_WITH_LOOKS - 1);
    expect([await page.locator('.lv-step.got').count(), await page.getAttribute('.lv-step.next', 'data-level')]).toEqual([8, '10']);
    expect(await page.locator('.lv-step img, .lv-step canvas, .lv-step i').count()).toBeGreaterThan(LEVELS_WITH_LOOKS);
    const box = await dialogBox(page), vp = page.viewportSize();
    expect([box.x >= 0, box.x + box.width <= vp.width, box.y + box.height <= vp.height + 1]).toEqual([true, true, true]);
    await page.keyboard.press('Escape');
    // the first time the server knows them it pays for the levels they have, and says so
    const coins = 10 + levelCoinsBetween(1, 9);
    await page.click('#btn-challenges');
    await page.waitForSelector(`.toast:has-text("+${levelCoinsBetween(1, 9)}")`);
    expect(await page.evaluate(() => localStorage.getItem('zd.coins'))).toBe(String(coins));
    await page.keyboard.press('Escape');
    await page.click('.toast button');
    await page.waitForSelector('.lv-track');
    await page.screenshot({ path: `${SHOTS}/f9-levels-phone.png` });
    // the other ways to the page and from it
    await page.click('.lv-end button:has-text("Customize")');
    await page.waitForSelector('.look-tabs');
    await page.click('#btn-all-levels');
    await page.waitForSelector('.lv-track');
    await page.keyboard.press('Escape');
    await page.click('#btn-stats');
    await page.click('.dialog button:has-text("What every level gives")');
    await page.waitForSelector('.lv-track');
    await page.keyboard.press('Escape');
    await page.evaluate(() => sessionStorage.clear()); // somebody who comes back another day
    await page.reload();
    await page.click('#btn-challenges');
    await page.waitForFunction(() => window.__zd.socket.online);
    await page.waitForTimeout(300);
    expect(await page.locator('.toast').count()).toBe(0);
    expect([...backend.sessions.byId.values()].at(-1)).toMatchObject({ coins, paid: 9 });
    expect(problems).toEqual([]);
    await ctx.close();
  });

  it('versions log: NEW after an update until you have looked, what every version brought, and all the ways to it (phone)', async () => {
    const ctx = await browser.newContext({ ...devices['iPhone 13'] });
    const page = await ctx.newPage(), marked = () => page.isVisible('.news-badge .season-pip');
    await watch(page, 'versions');
    await played(page, { 'zd.version': VERSIONS[2].v }); // (two updates ago)
    await page.goto(url);
    await page.waitForSelector('#btn-play');
    expect(await marked()).toBe(true);
    await page.tap('#btn-versions-mini');
    await page.waitForSelector('.versions');
    expect(await page.$$eval('.ver', (all) => all.map((d) => d.dataset.version))).toEqual(VERSIONS.map((x) => x.v));
    expect([await page.$$eval('.ver[open]', (all) => all.map((d) => d.dataset.version)), await page.locator('.ver .new-tag').count()]).toEqual([[VERSIONS[0].v], 2]);
    expect(await page.$$eval('.ver summary small', (all) => all.map((n) => n.textContent))).toEqual(VERSIONS.map((x) => x.v)); // just the versions, no dates
    const box = await dialogBox(page), vp = page.viewportSize();
    expect([box.x >= 0, box.x + box.width <= vp.width, box.y + box.height <= vp.height + 1]).toEqual([true, true, true]);
    // an older one folds out, with pictures of the maps it brought
    const worlds = VERSIONS.find((x) => x.maps?.length === 3), row = `[data-version="${worlds.v}"]`;
    await page.tap(`${row} summary`);
    await page.waitForFunction((r) => [...document.querySelectorAll(`${r} img`)].filter((i) => i.naturalWidth).length === 3, row);
    for (const [, text] of worlds.news) expect(await page.textContent(`${row} ul`)).toContain(text);
    await page.screenshot({ path: `${SHOTS}/f10-versions-phone.png` });
    // on the narrowest phone, with all of them open, nothing sticks out
    await page.setViewportSize({ width: 320, height: 568 });
    expect(await page.$$eval('.ver', (all) => { for (const d of all) d.open = true; return [...document.querySelectorAll('.versions *')].filter((n) => { const r = n.getBoundingClientRect(); return r.left < 0 || r.right > innerWidth; }).length; })).toBe(0);
    await page.keyboard.press('Escape');
    // read: the mark is gone, also the next time
    expect(await marked()).toBe(false);
    await page.reload();
    await page.waitForSelector('#btn-play');
    expect([await page.isVisible('#btn-versions-mini'), await marked()]).toEqual([true, false]);
    // held sideways it is next to the connection; and it is in the settings
    await page.setViewportSize({ width: 844, height: 390 });
    expect(await page.isVisible('#btn-versions-mini')).toBe(false);
    await page.tap('#btn-versions');
    await page.waitForSelector('.versions');
    await page.keyboard.press('Escape');
    await page.click('#btn-settings');
    await page.click('.settings-tabs button:has-text("App")');
    await page.click('#set-versions');
    await page.waitForSelector('.versions');
    expect(await page.locator('.ver .new-tag').count()).toBe(0);
    await ctx.close();

    // somebody who opens the game for the first time can read it on the login screen, but has missed nothing
    const other = await browser.newContext({ ...devices['iPhone 13'] }), first = await other.newPage();
    first.on('pageerror', (e) => problems.push(`[first] pageerror: ${e.message}`));
    await first.goto(url);
    await first.tap('#login-version');
    await first.waitForSelector('.versions');
    expect([await first.locator('.ver').count(), await first.locator('.ver .new-tag').count()]).toEqual([VERSIONS.length, 0]);
    await first.keyboard.press('Escape');
    await first.tap('#login-agree');
    await first.tap('#login-guest');
    await first.fill('#login-name', 'Nova');
    await first.tap('#login-go');
    await first.waitForSelector('#btn-play');
    expect([await first.isVisible('#btn-versions-mini'), await first.isVisible('.news-badge .season-pip')]).toEqual([true, false]);
    expect(problems).toEqual([]);
    await other.close();
  });

  it('skill tree: a point for every level, two paths for every class, and all of it back for coins (phone)', async () => {
    const ctx = await browser.newContext({ ...devices['iPhone 13'] });
    const page = await ctx.newPage();
    await watch(page, 'tree');
    await page.goto(url);
    const be = async (level, coins) => {
      const xp = xpForLevel(level) + 50;
      await comeBack(page, { 'zd.progress': new ProgressTokens('e2e-secret').sign(xp, 0, coins, [], null, level), 'zd.xp': xp, 'zd.coins': coins });
      await page.fill('#player-name', 'Tess');
    };
    const free = (n) => page.waitForFunction((k) => document.querySelector('#sk-free')?.textContent === k, String(n)), info = () => page.textContent('.sk-info');
    // below level 5 there is the part for everybody; the classes can be looked at
    await be(4, 0);
    await page.tap('#btn-tree-mini');
    await free(3);
    const box = await dialogBox(page), vp = page.viewportSize();
    expect([box.x >= 0, box.x + box.width <= vp.width, box.y + box.height <= vp.height + 1]).toEqual([true, true, true]);
    await page.tap('.sk-dialog [data-cls="soldier"]');
    expect(await info()).toMatch(/Opens at level 5/);
    expect(await page.isDisabled('#btn-learn')).toBe(true);
    await page.keyboard.press('Escape');

    await be(8, 150);
    await page.tap('#btn-tree-mini');
    await page.tap('[data-skill="sharp"]');
    await page.tap('#btn-learn');
    await free(6);
    // the first point in a path closes the other one, and picks the class of somebody who has none
    await page.tap('.sk-dialog [data-cls="medic"]');
    await page.tap('[data-skill="medicine"]');
    expect(await info()).toMatch(/takes the Healer path and closes the Fighter path/);
    await page.tap('#btn-learn');
    await free(5);
    await page.screenshot({ path: `${SHOTS}/f10-skill-tree-phone.png` });
    await page.tap('[data-skill="burning"]');
    expect(await info()).toMatch(/You have taken the Healer path/);
    expect(await page.isDisabled('#btn-learn')).toBe(true);
    expect([...backend.sessions.byId.values()].at(-1).skills).toEqual({ sharp: 1, medicine: 1 });
    await page.keyboard.press('Escape');
    expect(await page.textContent('#btn-class b')).toBe('Medic');

    // it is still there another day, and in the match; and it can be taken back for coins
    await page.reload();
    await page.tap('#btn-tree-mini');
    await free(5);
    await page.tap('#btn-reset-skills');
    await page.tap('#btn-reset-no');
    await page.tap('#btn-reset-skills');
    await page.tap('#btn-reset-yes');
    await free(7);
    expect(await page.evaluate(() => localStorage.getItem('zd.coins'))).toBe('50');
    await page.tap('[data-skill="burning"]');
    await page.tap('#btn-learn');
    await free(6);
    await page.keyboard.press('Escape');
    await page.tap('#btn-create');
    await page.waitForSelector('#btn-start:not([disabled])');
    expect(await page.textContent('#btn-my-tree')).toBe('6 skill points');
    const code = (await page.textContent('#room-code')).trim();
    await page.tap('#btn-start');
    await page.waitForSelector('#btn-skills:visible');
    const me = [...backend.rooms.rooms.get(code).game.players.values()][0];
    expect([me.cls, me.skills]).toEqual(['medic', { burning: 1 }]);
    expect(problems).toEqual([]);
    await ctx.close();
  });

  it('the skill tree and quick chat fit an iPhone held sideways, in a match', async () => {
    const ctx = await browser.newContext({ ...devices['iPhone 13 landscape'] });
    const page = await ctx.newPage();
    await watch(page, 'land');
    await played(page, { 'zd.progress': new ProgressTokens('e2e-secret').sign(xpForLevel(6) + 50, 0, 0, [], null, 6), 'zd.tree': '1' });
    await soloCoop(page, 'Thumbs');
    await page.waitForFunction(() => !document.querySelector('.curtain'));
    await page.tap('#btn-skills');
    await dialogBox(page, '.sk-dialog');
    const vp = page.viewportSize();
    for (const part of ['.sk-dialog', '.sk-info', '#btn-learn']) {
      const box = await page.locator(part).boundingBox();
      expect([part, box.y >= 0, box.y + box.height <= vp.height, box.x >= 0, box.x + box.width <= vp.width]).toEqual([part, true, true, true, true]);
    }
    await page.tap('.sk-dialog .dialog-head button');
    await page.waitForSelector('.sk-dialog', { state: 'detached' });
    await page.click('#btn-chat');
    await page.waitForTimeout(200);
    await page.screenshot({ path: `${SHOTS}/f7-phone-landscape.png` });
    expect(problems).toEqual([]);
    await ctx.close();
  });

  it('chat lines stay between your bag and the stick on a phone held sideways', async () => {
    const ctx = await browser.newContext({ ...devices['iPhone 13 landscape'], viewport: { width: 844, height: 390 } });
    const page = await ctx.newPage();
    await watch(page, 'chat-lines');
    await page.goto(url);
    await soloCoop(page, 'Talky');
    const [log, left, stick] = await page.evaluate(() => {
      window.__zd.game.hud.renderChatLog(['Help!', 'Thanks!', 'Come to the base, I have a lot of ammo for you', 'Nice!', 'Help!'].map((text, i) => ({ name: 'Marble', text, color: '#7ed957', at: i })), 5, 300);
      return ['#chat-log', '.hud-left', '#joystick'].map((s) => { const r = document.querySelector(s).getBoundingClientRect(); return { top: r.top, bottom: r.bottom }; });
    });
    expect(log.top).toBeGreaterThanOrEqual(left.bottom);
    expect(log.bottom).toBeLessThanOrEqual(stick.top);
    expect(log.bottom - log.top).toBeGreaterThan(60);
    expect(problems).toEqual([]);
    await ctx.close();
  });

  it('somebody who leaves in the middle of a match is told what it gave', async () => {
    const page = await browser.newPage();
    await watch(page, 'leaving');
    const room = await soloCoop(page, 'Quitter');
    room.addXp([...room.players.values()][0], 360);
    await page.waitForSelector('.toast:has-text("Level 2!")'); // (the one in the match)
    await page.evaluate(() => { document.querySelector('#toasts').replaceChildren(); window.__zd.leave(); });
    await page.waitForSelector('.toast:has-text("Level 2! +4 health · +1.5% damage · 1 skill point · 20 coins · Cap")');
    await page.waitForSelector('#btn-play', { state: 'visible' });
    expect(await page.evaluate(() => [localStorage.getItem('zd.xp'), localStorage.getItem('zd.coins')])).toEqual(['360', '20']);
    expect(problems).toEqual([]);
    await page.close();
  });

  it('guest earns XP at match end and the token is stored', async () => {
    const page = await browser.newPage();
    await watch(page, 'xp');
    const room = await soloCoop(page, 'Grinder');
    [...room.players.values()][0].xpEarned = 500;
    room.buildings.damage(room.buildings.coreOf('coop'), 1e6, null);
    await page.waitForFunction(() => Number(localStorage.getItem('zd.xp')) === 500);
    expect(await page.evaluate(() => localStorage.getItem('zd.progress'))).toMatch(/\./);
    await page.waitForSelector('.toast');
    await page.screenshot({ path: `${SHOTS}/f6-levelup.png` });
    expect(problems).toEqual([]);
    await page.close();
  });
});
