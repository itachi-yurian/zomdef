import { createRequire } from 'node:module';
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { createServer } from 'vite';
import { createGameServer } from '../../backend/src/server.js';
import { played } from './helpers.js';
import { RULES, BUILDINGS, moveOf, playerMods } from '@zd/shared';

const require = createRequire(import.meta.url);
const { chromium, devices } = require('playwright');
const SHOTS = process.env.E2E_SHOTS || '/tmp/claude-0/s/155799717771/scratchpad/shots';

let backend, vite, browser, url;
const problems = [];

async function watch(page, label) {
  await played(page); // (straight to the menu)
  page.on('console', (m) => m.type() === 'error' && problems.push(`[${label}] console: ${m.text()}`));
  page.on('pageerror', (e) => problems.push(`[${label}] pageerror: ${e.message}`));
  page.on('requestfailed', (r) => problems.push(`[${label}] requestfailed: ${r.url()}`));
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
afterAll(async () => { await browser?.close(); await vite?.close(); await backend?.close(); });

/** Opens a page, creates a private co-op room alone and starts it. */
async function soloCoop(name, ctxOpts = {}) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 }, ...ctxOpts });
  const page = await ctx.newPage();
  await watch(page, name);
  await page.goto(url);
  await page.fill('#player-name', name);
  await page.click('#btn-create');
  await page.waitForSelector('#room-code');
  const code = (await page.textContent('#room-code')).trim();
  await page.waitForSelector('#btn-start:not([disabled])');
  await page.click('#btn-start');
  await page.waitForFunction(() => window.__zd.game?.prediction && window.__zd.game.you);
  return { ctx, page, code, room: backend.rooms.rooms.get(code).game };
}

describe('gameplay in the browser', () => {
  it('desktop: HUD, build via the menu, inspect + upgrade, zombies, shooting, kills, no console errors', async () => {
    const { ctx, page, room } = await soloCoop('Hero');
    await page.waitForTimeout(400);

    // HUD is backed by real server state
    expect(await page.textContent('.res-wood b')).toBe(String(RULES.startResources.wood));
    expect(await page.textContent('#hud-wave')).toMatch(/Wave 1/);
    expect(await page.locator('#hotbar .slot').count()).toBe(4); // pistol, bat, axe, pickaxe
    await page.screenshot({ path: `${SHOTS}/g1-start.png` });

    // Build a wall through the UI: the Build button, then a click on the map.
    const count = () => page.evaluate(() => window.__zd.game.cw.buildings.size);
    expect(await count()).toBe(1); // the base core
    await page.click('#btn-build');
    await page.waitForSelector('#build-bar [data-b="wood_wall"].sel');
    expect(await page.locator('#hotbar').isVisible()).toBe(false); // (what you can build is there instead)
    await page.screenshot({ path: `${SHOTS}/g2-buildmode.png` });
    const me = await page.evaluate(() => { const g = window.__zd.game, p = g.entities.get(g.me); return { x: g.camera.worldToScreenX(p.x), y: g.camera.worldToScreenY(p.y) }; });
    let placed = false;
    for (const [dx, dy] of [[100, 0], [-100, 0], [0, 100], [0, -100], [140, 60], [-140, -60]]) {
      await page.mouse.move(me.x + dx, me.y + dy);
      await page.waitForTimeout(80);
      if (await page.evaluate(() => window.__zd.game.build?.ok)) { await page.mouse.click(me.x + dx, me.y + dy); placed = true; break; }
    }
    expect(placed).toBe(true);
    await page.waitForFunction(() => window.__zd.game.cw.buildings.size === 2, null, { timeout: 4000 }).catch(async (e) => {
      throw new Error(`build not applied; toasts=${JSON.stringify(await page.locator('.toast').allTextContents())} build=${JSON.stringify(await page.evaluate(() => window.__zd.game.build))}`);
    });
    await page.screenshot({ path: `${SHOTS}/g3-built.png` });
    const paid = String(RULES.startResources.wood - BUILDINGS.wood_wall.build.wood), wood = (n) => page.waitForFunction((x) => document.querySelector('.res-wood b').textContent === x, n, { timeout: 4000 });
    await wood(paid);
    // the space bar builds where it glows, Z takes it back for all it has cost
    await page.keyboard.press('Space');
    await page.waitForFunction(() => window.__zd.game.cw.buildings.size === 3, null, { timeout: 4000 });
    await page.keyboard.press('KeyZ');
    await page.waitForFunction(() => window.__zd.game.cw.buildings.size === 2, null, { timeout: 4000 });
    await wood(paid);
    // the list of everything with what it does; picking a card goes on with it
    await page.click('#btn-build-all');
    await page.waitForSelector('#build-menu .card[data-type="spike_trap"]');
    await page.screenshot({ path: `${SHOTS}/g2-buildmenu.png` });
    await page.click('#build-menu .card[data-type="spike_trap"]');
    await page.waitForSelector('#build-bar [data-b="spike_trap"].sel');

    // leave build mode, right-click the wall -> inspect panel -> upgrade
    await page.keyboard.press('Escape');
    expect(await page.evaluate(() => window.__zd.game.build)).toBeNull();
    const wall = await page.evaluate(() => { const g = window.__zd.game; const b = [...g.cw.buildings.values()].find((x) => x.type === 'wood_wall'); return { sx: g.camera.worldToScreenX(b.x), sy: g.camera.worldToScreenY(b.y) }; });
    await page.mouse.click(wall.sx, wall.sy, { button: 'right' });
    await page.waitForSelector('#inspect:not([hidden])');
    await page.click('#inspect .btn.primary');
    await page.waitForFunction(() => [...window.__zd.game.cw.buildings.values()].some((b) => b.type === 'wood_wall' && b.lv === 2), null, { timeout: 4000 });
    await page.screenshot({ path: `${SHOTS}/g4-inspect.png` });

    // Skip the prep timer, then fight.
    room.waves.get('coop').timer = 0.05;
    for (let t = 0; t < 80 && room.zombies.size === 0; t++) await new Promise((r) => setTimeout(r, 100)); // the map is big: they spawn far out of view
    expect(room.zombies.size).toBeGreaterThan(0);
    await page.waitForFunction(() => /\d+ left/.test(document.querySelector('#hud-wave').textContent), null, { timeout: 4000 });
    // Zombies spawn ~900 units away; bring them into pistol range so the test is quick.
    const sp = [...room.players.values()][0];
    [...room.zombies.values()].forEach((z, i) => { if (i < 2) { z.x = sp.x + 300 + i * 20; z.y = sp.y + 40; } else room.removeZombie(z, false); });
    const kills = () => page.evaluate(() => window.__zd.game.you.kills);
    const start = await kills();
    const t0 = Date.now();
    await page.mouse.move(640, 200); // the pointer was last over the inspect panel
    await page.mouse.down();
    await page.waitForTimeout(300);
    console.log('DBG', JSON.stringify(await page.evaluate(() => { const g = window.__zd.game; return { down: g.input.mouse.down, st: g.you.st, hp: g.you.hp, el: document.elementFromPoint(640, 200)?.id || document.elementFromPoint(640, 200)?.className }; })), sp.fire, sp.state);
    while (Date.now() - t0 < 30000) {
      const t = await page.evaluate(() => {
        const g = window.__zd.game, p = g.entities.get(g.me);
        let best = null, bd = 1e12;
        for (const z of g.zombies.values()) { const d = (z.x - p.x) ** 2 + (z.y - p.y) ** 2; if (d < bd) { bd = d; best = z; } }
        return best ? { x: g.camera.worldToScreenX(best.x), y: g.camera.worldToScreenY(best.y) } : null;
      });
      if (t) await page.mouse.move(t.x, t.y);
      if (sp.kills > 0) break;
      await page.waitForTimeout(100);
    }
    await page.mouse.up();
    const dump = JSON.stringify({ srvKills: sp.kills, fire: sp.fire, st: sp.state, hp: sp.health, z: room.zombies.size, cli: await page.evaluate(() => ({ down: window.__zd.game.input.mouse.down, you: window.__zd.game.you })) });
    expect(sp.kills, dump).toBeGreaterThan(0);
    await page.waitForFunction((n) => window.__zd.game.you.kills >= n, sp.kills, { timeout: 3000 }); // match:you reaches the client
    await page.screenshot({ path: `${SHOTS}/g5-combat.png` });

    // weapon switching + inventory UI
    await page.keyboard.press('2');
    await page.waitForFunction(() => window.__zd.game.you.cur === 'bat');
    await page.click('#btn-bag');
    await page.waitForSelector('#inventory:not([hidden]) .card');
    await page.screenshot({ path: `${SHOTS}/g6-inventory.png` });
    // gold lies beside the slots of the bag, and the shop says when a bag is too small for a price
    const pool = room.poolOf(sp);
    Object.assign(pool.res, { wood: 50, stone: 40, iron: 0, gold: 37 });
    sp.bagLv = 1; room.recomputeCaps(); pool.slots = 6; pool.dirty = true; sp.dirty = true;
    await page.waitForFunction(() => window.__zd.game.you.res.gold === 37 && window.__zd.game.you.bag.slots === 6);
    await page.click('#inventory [data-tab="bag"]');
    await page.waitForFunction(() => document.querySelector('#bag-gold b')?.textContent === '37');
    expect(await page.locator('#inventory .bag-slot:not(.empty)').count()).toBe(2);
    expect(await page.locator('#inventory .bag-slot').count()).toBe(6);
    await page.click('#inventory [data-tab="shop"]');
    expect(await page.textContent('#inventory [data-buy="car"] .no-room')).toBe('Needs 14 bag slots, you have 6');
    expect(await page.locator('#inventory .no-room').count()).toBe(2); // the Car and the Motorcycle
    await ctx.close();
  });

  it('mobile: stars for a gun, from a tap on the Crafting Station to the harder shot', async () => {
    const { ctx, page, room } = await soloCoop('Starry', { ...devices['iPhone 13'] });
    const p = [...room.players.values()][0], pool = room.poolOf(p), core = room.buildings.coreOf(p.team);
    for (const w of room.waves.values()) w.timer = 999;
    pool.slots = 40;
    Object.assign(pool.res, { wood: 60, stone: 150, iron: 150, gold: 30 });
    p.x = core.x; p.y = core.y + 100;
    const built = room.handleAction(p.id, { t: 'build', type: 'crafting_station', tx: core.tx + 2, ty: core.ty + 3, rot: 0 });
    expect(built.ok, built.error).toBe(true);
    const station = room.buildings.list.get(built.id), stone = pool.res.stone, iron = pool.res.iron;

    // a small message at the right side tells you about it
    await page.waitForFunction(() => /You can upgrade your Pistol here/.test(document.querySelector('#toasts')?.textContent), null, { timeout: 15000 });
    const note = await page.locator('#toasts .toast', { hasText: 'upgrade your Pistol' }).boundingBox();
    expect(note.x + note.width).toBeGreaterThan(devices['iPhone 13'].viewport.width - 24);

    // tap on the station, then on the button in its window: the shop, with your guns first
    const [x, y] = await page.evaluate(() => { const g = window.__zd.game, b = [...g.cw.buildings.values()].find((q) => q.type === 'crafting_station'); return [g.camera.worldToScreenX(b.x), g.camera.worldToScreenY(b.y)]; });
    await page.touchscreen.tap(x, y);
    await page.waitForSelector('#inspect:not([hidden]) #btn-guns');
    expect(await page.textContent('#inspect .stats')).toBe('guns up to 1 star · next: guns up to 2 stars');
    await page.screenshot({ path: `${SHOTS}/m4-station.png` });
    await page.tap('#btn-guns');
    const card = page.locator('#inventory #gun-stars [data-star="pistol"]');
    expect(await card.textContent()).toContain('Damage 16 → 20');
    await card.tap();
    await page.waitForFunction(() => window.__zd.game.you.stars?.pistol === 1);
    expect([stone - pool.res.stone, iron - pool.res.iron, p.weapon.damage]).toEqual([20, 6, 20]);
    expect(await page.evaluate(() => window.__zd.game.lc.gun('pistol').damage)).toBe(20); // (your own shots show at once)
    await page.waitForFunction(() => document.querySelectorAll('#hotbar .slot .stars i').length === 1);

    // the second one needs a better station; that is said, and nothing is paid
    expect(await card.textContent()).toContain('level 2');
    await card.tap();
    await page.waitForFunction(() => /Upgrade the Crafting Station first/.test(document.querySelector('#toasts')?.textContent));
    expect(p.starsOf('pistol')).toBe(1);
    expect(room.handleAction(p.id, { t: 'upgrade', id: station.id }).ok).toBe(true);
    await page.waitForFunction(() => !/level 2/.test(document.querySelector('[data-star="pistol"]').textContent));
    await card.tap();
    await page.waitForFunction(() => window.__zd.game.you.stars?.pistol === 2 && window.__zd.game.you.mags.pistol === 16);
    await page.screenshot({ path: `${SHOTS}/m5-stars.png` });
    await ctx.close();
  });

  it('mobile: touch buttons visible, HUD fits, building with the big button, a tap and a finger', async () => {
    const phone = devices['iPhone 13'];
    const { ctx, page, room } = await soloCoop('Phoney', { ...phone });
    await page.waitForTimeout(500);
    for (const id of ['#btn-attack', '#btn-use', '#btn-reload', '#btn-build', '#btn-bag']) {
      const box = await page.locator(id).boundingBox();
      expect(box, id).toBeTruthy();
      expect(box.width).toBeGreaterThanOrEqual(44); // comfortable touch target
      expect(box.x + box.width).toBeLessThanOrEqual(phone.viewport.width);
      expect(box.y + box.height).toBeLessThanOrEqual(phone.viewport.height);
    }
    // nothing in the HUD may overflow the screen
    const overflow = await page.evaluate(() => [...document.querySelectorAll('#hud > *:not([hidden])')].map((n) => ({ id: n.className, r: n.getBoundingClientRect() }))
      .filter((o) => o.r.width > 0 && (o.r.right > innerWidth + 1 || o.r.left < -1 || o.r.bottom > innerHeight + 1)).map((o) => o.id));
    expect(overflow).toEqual([]);
    await page.screenshot({ path: `${SHOTS}/m1-hud.png` });

    const pool = room.poolOf([...room.players.values()][0]);
    pool.res.wood = 200; pool.dirty = true;
    const walls = () => page.evaluate(() => [...window.__zd.game.cw.buildings.values()].filter((b) => b.type === 'wood_wall').length);
    const wallsAre = (n) => page.waitForFunction((k) => [...window.__zd.game.cw.buildings.values()].filter((b) => b.type === 'wood_wall').length === k, n, { timeout: 4000 });
    const cdp = await ctx.newCDPSession(page), touch = (type, ...pts) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pts.map(([x, y], id) => ({ x, y, id })) });
    const mid = async (sel) => { const b = await page.locator(sel).boundingBox(); return [b.x + b.width / 2, b.y + b.height / 2]; };

    await page.tap('#btn-build');
    await page.waitForSelector('#build-bar [data-b="wood_wall"].sel');
    for (const id of ['#btn-place', '#btn-undo', '#btn-mend', '#btn-build', '#build-sign', '#build-bar']) {
      const box = await page.locator(id).boundingBox();
      expect(box, id).toBeTruthy();
      expect(Math.min(box.width, box.height), id).toBeGreaterThanOrEqual(id === '#build-bar' ? 40 : 44);
      expect([box.x >= 0, box.x + box.width <= phone.viewport.width + 1, box.y + box.height <= phone.viewport.height], id).toEqual([true, true, true]);
    }
    for (const id of ['#btn-attack', '#btn-dash', '#btn-turn', '#hotbar']) expect(await page.locator(id).isVisible(), id).toBe(false);
    await page.screenshot({ path: `${SHOTS}/m2-build.png` });

    // the big button, held: one wall after the other; once more on "undo" and the last one is gone
    await touch('touchStart', await mid('#btn-place'));
    await page.waitForTimeout(900);
    await touch('touchEnd');
    await page.waitForTimeout(400);
    const n = await walls();
    expect(n).toBeGreaterThanOrEqual(3);
    await page.tap('#btn-undo');
    await wallsAre(n - 1);

    // a tap on the map: right there. A finger drawn over it: a row
    const free = (len) => page.evaluate((k) => { // `k` free tiles beside each other, in the open part of the screen
      const g = window.__zd.game, me = g.entities.get(g.me), c = g.camera, X = Math.floor(me.x / 32), Y = Math.floor(me.y / 32), at = (tx, ty) => [c.worldToScreenX((tx + 0.5) * 32), c.worldToScreenY((ty + 0.5) * 32)];
      for (let ty = Y - 9; ty < Y + 9; ty++) for (let tx = X - 8; tx < X + 8 - k; tx++) {
        const row = Array.from({ length: k }, (_, i) => [tx + i, ty]);
        if (row.every(([x, y]) => g.cw.previewPlacement('wood_wall', x, y, 0, me).ok && document.elementFromPoint(...at(x, y)) === g.canvas) && Math.hypot((tx + k / 2) * 32 - me.x, ty * 32 - me.y) > 90) return row.map(([x, y]) => [[x, y], at(x, y)]);
      }
      return null;
    }, len);
    await page.tap('#btn-build-assist'); // (without the build assist it is exactly that tile)
    expect(await page.evaluate(() => JSON.parse(localStorage.getItem('zd.settings')).buildAssist)).toBe(false);
    const [[tile, xy]] = await free(1);
    await page.touchscreen.tap(...xy);
    await wallsAre(n);
    expect(await page.evaluate(([x, y]) => [...window.__zd.game.cw.buildings.values()].some((b) => b.type === 'wood_wall' && b.tx === x && b.ty === y), tile)).toBe(true);
    const row = await free(5);
    await touch('touchStart', row[0][1]);
    for (const [, p] of row.slice(1)) { await touch('touchMove', p); await page.waitForTimeout(30); }
    expect(await page.evaluate(() => window.__zd.game.build)).toMatchObject({ row: true, n: 5 });
    await page.screenshot({ path: `${SHOTS}/m3-row.png` });
    await touch('touchEnd');
    await wallsAre(n + 5);
    // the joystick still walks
    const from = await page.evaluate(() => { const g = window.__zd.game, p = g.entities.get(g.me); return [p.x, p.y]; }), [jx, jy] = await mid('#joystick');
    await touch('touchStart', [jx, jy]); await touch('touchMove', [jx, jy + 40]); await page.waitForTimeout(500); await touch('touchEnd');
    expect(await page.evaluate(([x, y]) => { const g = window.__zd.game, p = g.entities.get(g.me); return Math.hypot(p.x - x, p.y - y); }, from)).toBeGreaterThan(20);
    expect(await walls()).toBe(n + 5);
    // done: the weapons are back
    await page.tap('#btn-build');
    expect(await page.evaluate(() => window.__zd.game.build)).toBeNull();
    expect(await page.locator('#hotbar').isVisible()).toBe(true);
    await page.screenshot({ path: `${SHOTS}/m4-done.png` });
    await ctx.close();
  });

  it('mobile: the skill bomb is aimed with its button, and the aim assists go on and off in the pause window', async () => {
    const { ctx, page, room } = await soloCoop('Bomber', { ...devices['iPhone 13'] });
    const p = [...room.players.values()][0], ready = async () => { p.moveCd = 0; p.dirty = true; await page.waitForFunction(() => window.__zd.game.moveCd <= 0); };
    p.cls = 'demolisher'; p.mods = playerMods({}, p.cls); p.ownMove = moveOf(p.cls, {}); p.dirty = true;
    await page.waitForSelector('#btn-special:visible');
    await page.waitForFunction(() => !document.querySelector('.curtain'));
    const cdp = await ctx.newCDPSession(page), touch = (type, ...pts) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pts.map(([x, y], id) => ({ x, y, id })) });
    const box = await page.locator('#btn-special').boundingBox(), x = box.x + box.width / 2, y = box.y + box.height / 2;
    const bombs = () => room.combat.projectiles.filter((b) => b.kind === 'sticky').map((b) => b.angle);
    // pull it to the left: it shows where the bomb lands, and there it flies
    await ready();
    await touch('touchStart', [x, y]); await touch('touchMove', [x - 20, y]); await touch('touchMove', [x - 50, y]); await page.waitForTimeout(150);
    expect(await page.evaluate(() => window.__zd.game.throwing.view)).toMatchObject({ own: true });
    await page.screenshot({ path: `${SHOTS}/m5-aim.png` });
    await touch('touchEnd');
    await expect.poll(() => bombs().length, { timeout: 3000 }).toBe(1);
    expect(Math.abs(Math.abs(bombs()[0]) - Math.PI)).toBeLessThan(0.1);
    // pulled, and back to its middle: nothing is thrown
    room.combat.projectiles.length = 0;
    await ready();
    await touch('touchStart', [x, y]); await touch('touchMove', [x - 50, y]); await touch('touchMove', [x - 2, y]); await page.waitForTimeout(80); await touch('touchEnd');
    await page.waitForTimeout(300);
    expect(bombs()).toEqual([]);
    // the switches in the pause window
    await page.tap('#btn-pause');
    for (const key of ['aimAssist', 'bombAssist', 'buildAssist']) {
      const b = page.locator(`#quick-${key}`);
      expect(await b.getAttribute('aria-pressed'), key).toBe('true');
      await b.tap();
      expect(await b.getAttribute('aria-pressed'), key).toBe('false');
      expect(await b.textContent(), key).toMatch(/OFF/);
    }
    await page.screenshot({ path: `${SHOTS}/m6-pause.png` });
    expect(await page.evaluate(() => { const s = JSON.parse(localStorage.getItem('zd.settings')); return [s.aimAssist, s.bombAssist, s.buildAssist]; })).toEqual([false, false, false]);
    await ctx.close();
  });

  it('competitive: two browsers, separate bases, a core falls -> results screen on both -> back to lobby', async () => {
    const mk = async (name) => {
      const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 } });
      const page = await ctx.newPage();
      await watch(page, name);
      await page.goto(url);
      await page.fill('#player-name', name);
      return { ctx, page };
    };
    const A = await mk('RedTeam'), B = await mk('BlueTeam');
    await A.page.click('#btn-versus');
    await A.page.click('#btn-play');
    await A.page.waitForSelector('#room-code');
    await B.page.click('#btn-versus');
    await B.page.click('#btn-play');
    const look = (p) => p.evaluate(() => JSON.stringify({ room: window.__zd.room && [window.__zd.room.code, window.__zd.room.mode, window.__zd.room.members.length], online: window.__zd.socket.online, says: [...document.querySelectorAll('.toast')].map((t) => t.textContent) }));
    await B.page.waitForSelector('#btn-ready').catch(async (e) => { throw new Error(`Blue did not get into Red's lobby. Red: ${await look(A.page)}, Blue: ${await look(B.page)}`, { cause: e }); });
    await B.page.click('#btn-ready');
    await A.page.waitForSelector('#btn-start:not([disabled])');
    await A.page.click('#btn-start');
    for (const p of [A.page, B.page]) await p.waitForFunction(() => window.__zd.game?.prediction && window.__zd.game.you);
    const code = await A.page.evaluate(() => window.__zd.game.code);
    const room = backend.rooms.rooms.get(code).game;
    expect(room.mode).toBe('competitive');
    // Two separate bases and separate resource pools.
    expect(await A.page.evaluate(() => window.__zd.game.cw.buildings.size)).toBe(2);
    expect(room.pools.size).toBe(2);
    await A.page.screenshot({ path: `${SHOTS}/c1-competitive.png` });

    // Destroy Blue's core (server-side) -> Blue is eliminated, Red wins.
    const blueId = await B.page.evaluate(() => window.__zd.game.me);
    room.buildings.damage(room.buildings.coreOf(blueId), 1e6, null);
    for (const p of [A.page, B.page]) await p.waitForSelector('#results .dialog', { timeout: 5000 });
    expect(await A.page.textContent('#results h2')).toMatch(/Victory/);
    expect(await B.page.textContent('#results h2')).toMatch(/Match Over/);
    expect((await A.page.locator('#results th').allTextContents()).join()).not.toMatch(/boss/i); // (none fell in this match)
    await A.page.screenshot({ path: `${SHOTS}/c2-results.png` });

    // The room returns to its lobby after a moment; "Back to Lobby" then shows it for a rematch.
    await A.page.click('#btn-results-lobby');
    await A.page.waitForSelector('#screen-lobby:not([hidden])', { timeout: 20000 });
    await A.ctx.close(); await B.ctx.close();
  }, 60000);

  it('co-op: a boss pays both friends; a small message and the scoreboard say who got the kill and who an assist', async () => {
    const open = async (name, opts) => {
      const ctx = await browser.newContext(opts), page = await ctx.newPage();
      await watch(page, name);
      await page.goto(url);
      await page.fill('#player-name', name);
      return { ctx, page };
    };
    const A = await open('Slayer', { viewport: { width: 1280, height: 720 } }), B = await open('Helper', { ...devices['iPhone 13'] });
    await A.page.click('#btn-create');
    await A.page.waitForSelector('#room-code');
    const code = (await A.page.textContent('#room-code')).trim();
    await B.page.fill('#join-code', code);
    await B.page.click('#btn-join');
    await B.page.click('#btn-ready');
    await A.page.click('#btn-start:not([disabled])');
    for (const p of [A.page, B.page]) await p.waitForFunction(() => window.__zd.game?.prediction && window.__zd.game.you && !document.querySelector('.curtain'));
    const { game } = backend.rooms.rooms.get(code), slayer = [...game.players.values()].find((p) => p.name === 'Slayer');
    const z = game.zsys.spawn('boss', 'coop', slayer.x + 200, slayer.y);
    game.combat.damageZombie(z, z.hp + 1, slayer.id);
    for (const [page, text] of [[A.page, 'Boss kill!'], [B.page, 'Boss assist!']]) {
      const t = page.locator('.toast', { hasText: text });
      await t.waitFor({ timeout: 5000 });
      expect((await t.textContent()).trim()).toMatch(/^Boss (kill|assist)! \+\d{3} XP$/);
      const box = await t.boundingBox(), { width } = page.viewportSize();
      expect(box.x, text).toBeGreaterThan(width / 2); // small and at the right side
      expect(box.x + box.width, text).toBeLessThanOrEqual(width);
      expect(box.height, text).toBeLessThan(40);
    }

    game.finish({ reason: 'core_destroyed', winnerId: null });
    for (const { page } of [A, B]) {
      await page.waitForSelector('#results .dialog');
      expect(await page.locator('#results th').allTextContents()).toEqual(['#', 'Player', 'Kills', 'Boss kills', 'Boss assists', 'Deaths', 'Built', 'Gathered', 'Revives', 'Level']);
      const rows = await page.locator('#results tbody tr').evaluateAll((r) => r.map((x) => [...x.children].slice(1, 5).map((c) => c.textContent)));
      expect(rows).toEqual([['Slayer', '1', '1', '0'], ['Helper', '0', '0', '1']]);
      const [end, edge] = await page.evaluate(() => [document.querySelectorAll('#results th')[4], document.querySelector('#results .table-wrap')].map((e) => e.getBoundingClientRect().right));
      expect(end).toBeLessThanOrEqual(edge); // seen without moving the table, on a phone, too
    }
    await A.ctx.close(); await B.ctx.close();
  }, 60000);

  it('account features are honest when no database is configured', async () => {
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 } });
    const page = await ctx.newPage();
    await watch(page, 'acct');
    await page.goto(url);
    await page.click('#btn-account');
    await page.waitForSelector('.dialog');
    expect(await page.textContent('.dialog')).toMatch(/not enabled on this deployment/i);
    await page.click('.dialog-head button');
    await page.click('#btn-friends'); // guests: asks to log in, no fake data
    await page.waitForFunction(() => /Log in to use this/i.test(document.querySelector('.dialog')?.textContent ?? ''));
    await page.click('.dialog-head button');
    await page.click('#btn-leaderboard'); // reaches the server, which has no accounts repository
    await page.waitForSelector('.dialog');
    await page.waitForFunction(() => /not enabled on this server/i.test(document.querySelector('.dialog').textContent));
    await page.screenshot({ path: `${SHOTS}/a1-leaderboard.png` });
    await ctx.close();
  });

  it('had no console errors or failed requests', () => {
    expect(problems).toEqual([]);
  });
});
