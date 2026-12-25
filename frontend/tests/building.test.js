import { describe, it, expect, vi, afterAll, afterEach, beforeEach } from 'vitest';
import { BASE, BUILDINGS, MAP_TILES, RULES, TILE_SIZE, buildingSize, generateMap, ringTiles } from '@zd/shared';
import { inDoor, isGate, isSmall, isWall, openSpots, nextSpot, planFor, rowTiles, snapSpot, frontSpot, exactSpot } from '../src/systems/BuildAssist.js';
import { ClientWorld } from '../src/systems/ClientWorld.js';
import { Camera } from '../src/core/Camera.js';

const said = [];
vi.mock('../src/ui/dom.js', () => ({ toast: (text) => said.push(text), el() {} }));
const { BuildMode, TO_BUILD } = await import('../src/core/BuildMode.js');
const T = TILE_SIZE, key = ([x, y]) => `${x},${y}`;
afterAll(() => vi.unstubAllGlobals());

const cells = (type, [x, y], rot = 0) => { const [w, h] = buildingSize(type, rot), out = []; for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) out.push(`${x + i},${y + j}`); return out; };

describe('the plan of a base', () => {
  it('is a closed wall around the crystal with one opening, tile by tile', () => {
    for (const out of [0, 1, 2]) {
      const ring = ringTiles(out);
      expect(new Set(ring.map(key)).size).toBe(ring.length);
      const gaps = ring.filter(([x, y], i) => { const [a, b] = ring[(i + 1) % ring.length]; return Math.abs(a - x) + Math.abs(b - y) !== 1; });
      expect(gaps).toEqual([[BASE.door + 2, BASE.to + out]]); // (right before the opening)
    }
  });
  it('has a place for everything you can build, and nothing in it is in the way of anything else', () => {
    const crystal = new Set(cells('basic_turret', [0, 0])), walls = new Set(planFor('wood_wall')[0].map(key));
    for (const type of TO_BUILD) for (const [n, layer] of planFor(type).entries()) {
      const all = layer.flatMap((at) => cells(type, at));
      expect(new Set(all).size, `${type} ${n}`).toBe(all.length);
      expect(all.some((k) => crystal.has(k)), type).toBe(false);
      if (!isWall(type)) expect(all.some((k) => walls.has(k)), type).toBe(false);
      if (!isGate(type) && n === 0) expect(layer.some(([x, y]) => inDoor({ tx: 0, ty: 0 }, x, y)), type).toBe(false);
    }
    expect(planFor('wood_gate')[0]).toEqual([[BASE.door, BASE.to]]);
    const inner = [...planFor('basic_turret')[0], ...planFor('storage')[0]].flatMap((at) => cells('storage', at));
    expect(new Set(inner).size).toBe(inner.length); // guns and useful things share the yard
    expect([...TO_BUILD].sort()).toEqual(Object.keys(BUILDINGS).filter((t) => !BUILDINGS[t].unbuildable).sort());
  });
  it('begins where the zombies come from', () => {
    const first = (type, a) => planFor(type, a)[0][0];
    expect(first('wood_wall', -Math.PI / 2)[1]).toBe(BASE.from); // from above
    expect(first('wood_wall', 0)[0]).toBe(BASE.to); // from the right
    expect(first('wood_wall', Math.PI / 2)[1]).toBe(BASE.to);
    expect(first('wood_wall', Math.PI)[0]).toBe(BASE.from);
    expect(first('basic_turret', -Math.PI / 4)).toEqual([2, -2]);
    expect(first('basic_turret', (Math.PI * 3) / 4)).toEqual([-2, 2]);
    expect(first('repair_station', 0)).toEqual([-2, 0]); // away from them
  });
});

/** What the assist has to know, in a world without anything but a crystal and what is `taken`. */
function around({ taken = [], me = { x: 5 * T, y: 1 * T }, reach = 380, last = null, threat = null, rot = null, aim = 0, core = { tx: 0, ty: 0 } } = {}) {
  const full = new Set([...cells('storage', [0, 0]), ...taken.map(key)]);
  const free = (type, x, y, r = 0) => !cells(type, [x, y], r).some((k) => full.has(k));
  const can = (type, x, y, r = 0) => { const [w, h] = buildingSize(type, r); return free(type, x, y, r) && Math.hypot((x + w / 2) * T - me.x, (y + h / 2) * T - me.y) <= reach; };
  return { me, aim, core, threat, last, rot, free, can, wall: (x, y) => full.has(`${x},${y}`) && !cells('storage', [0, 0]).includes(`${x},${y}`), full };
}

describe('where the next piece goes', () => {
  const build = (type, n, o) => { const c = around(o), at = []; for (let i = 0; i < n; i++) { const s = nextSpot(type, c); at.push([s[0], s[1]]); cells(type, s, s[2]).forEach((k) => c.full.add(k)); } return at; };
  it('one after the other around the crystal, then a second wall around the first', () => {
    const n = ringTiles(0).length;
    expect(build('wood_wall', n)).toEqual(ringTiles(0));
    expect(build('wood_wall', n + 3).slice(n)).toEqual(ringTiles(1).slice(0, 3));
  });
  it('goes around what stands there already', () => {
    expect(build('wood_wall', 3, { taken: [[-3, -3], [-2, -3], [0, -3]] })).toEqual([[-1, -3], [1, -3], [2, -3]]);
  });
  it('goes on from the last piece you have placed yourself, in the way you were going', () => {
    const c = (dx, dy, tx, ty) => nextSpot('wood_wall', around({ last: { tx, ty, dx, dy }, taken: [[tx, ty]] })).slice(0, 2);
    expect(c(1, 0, 0, -3)).toEqual([1, -3]);
    expect(c(-1, 0, 0, -3)).toEqual([-1, -3]);
    expect(c(1, 0, 4, -3)).toEqual([4, -2]); // around the corner
    expect(c(0, 1, 9, 3)).toEqual([9, 4]); // somewhere else: straight on
  });
  it('one wall after the other: the place where somebody stands is not left out for a second one', () => {
    const c = around({ taken: ringTiles(0).slice(0, -1) }), last = ringTiles(0).at(-1), can = c.can;
    c.can = (type, x, y, r) => key([x, y]) !== key(last) && can(type, x, y, r);
    expect(nextSpot('wood_wall', c)).toEqual([...last, 0]);
  });
  it('is within your reach, and in front of you when nothing of the plan is', () => {
    const near = around({ me: { x: 4.5 * T, y: -2.5 * T }, reach: 70 }), [x, y] = nextSpot('wood_wall', near);
    expect(Math.hypot((x + 0.5) * T - near.me.x, (y + 0.5) * T - near.me.y)).toBeLessThan(70);
    expect(ringTiles(0).map(key)).toContain(`${x},${y}`);
    const away = around({ me: { x: 60 * T, y: 0 } });
    expect(nextSpot('wood_wall', away)).toEqual(frontSpot('wood_wall', away));
    expect(openSpots('wood_wall', away)).toEqual([]);
    expect(nextSpot('wood_wall', around({ core: null }))[0]).toBeGreaterThan(5);
  });
  it('without the assist: in front of you, and beside it when that is taken', () => {
    const c = around({ me: { x: 20.5 * T, y: 20.5 * T }, aim: 0 }), [x, y] = frontSpot('wood_wall', c);
    expect([x, y]).toEqual([22, 20]);
    c.full.add('22,20');
    expect(frontSpot('wood_wall', c)).toEqual([22, 21, 0]);
    expect(frontSpot('wood_gate', c)[2]).toBe(1); // a gate stands across your way
    expect(frontSpot('wood_gate', { ...c, aim: Math.PI / 2 })[2]).toBe(0);
  });
});

describe('thick fingers', () => {
  const at = (x, y) => [(x + 0.5) * T, (y + 0.5) * T];
  it('hit the tile of the plan next to them', () => {
    expect(snapSpot('wood_wall', ...at(1, -3.9), around())).toEqual([1, -3, 0]);
    expect(snapSpot('wood_wall', ...at(1.3, -2.2), around())).toEqual([1, -3, 0]);
    expect(snapSpot('basic_turret', 2.4 * T, -0.4 * T, around())).toEqual([2, -2, 0]);
  });
  it('and the exact one where there is nothing to help with', () => {
    expect(snapSpot('wood_wall', ...at(9.2, 1.3), around())).toEqual([9, 1, 0]);
    expect(exactSpot('wood_wall', ...at(9.2, 1.3))).toEqual([9, 1, 0]);
    expect(exactSpot('basic_turret', 10 * T, 10 * T)).toEqual([9, 9, 0]);
  });
  it('never on something, nor out of reach', () => {
    const c = around({ taken: [[1, -3]] }), [x, y] = snapSpot('wood_wall', ...at(1, -3), c);
    expect(c.free('wood_wall', x, y)).toBe(true);
    expect(snapSpot('wood_wall', ...at(60, 60), around())).toBeNull();
  });
  it('a gate goes between two walls, turned the way it has to be', () => {
    const c = around({ core: null, me: { x: 12 * T, y: 9 * T }, taken: [[10, 8], [10, 11]] });
    expect(snapSpot('wood_gate', 10.6 * T, 10.1 * T, c)).toEqual([10, 9, 1]);
    const flat = around({ core: null, me: { x: 12 * T, y: 9 * T }, taken: [[10, 8], [13, 8]] });
    expect(snapSpot('wood_gate', 12 * T, 8.6 * T, flat)).toEqual([11, 8, 0]);
  });
});

describe('a row that is drawn with a finger', () => {
  it('is straight, even when the finger is not', () => {
    expect(rowTiles([2, 2], [6, 3])).toEqual([[2, 2], [3, 2], [4, 2], [5, 2], [6, 2]]);
    expect(rowTiles([2, 6], [1, 3])).toEqual([[2, 6], [2, 5], [2, 4], [2, 3]]);
    expect(rowTiles([2, 2], [2, 2])).toEqual([[2, 2]]);
  });
  it('goes around one corner, the way the finger went first', () => {
    expect(rowTiles([0, 0], [2, 3], 'x')).toEqual([[0, 0], [1, 0], [2, 0], [2, 1], [2, 2], [2, 3]]);
    expect(rowTiles([0, 0], [2, 3], 'y')).toEqual([[0, 0], [0, 1], [0, 2], [0, 3], [1, 3], [2, 3]]);
  });
  it('has an end', () => { expect(rowTiles([0, 0], [80, 0])).toHaveLength(RULES.rowMost); });
});

// ---- the whole thing, with a server that answers a moment later ---------------------------------------------------
const map = generateMap(1234), C = Math.floor(MAP_TILES / 2) - 1, S = (C + 1) * T;
let screen; // what is under a finger that is lifted
beforeEach(() => {
  vi.useFakeTimers();
  said.length = 0;
  screen = 'canvas';
  vi.stubGlobal('window', { innerWidth: 390, innerHeight: 844 });
  vi.stubGlobal('document', { activeElement: null, elementFromPoint: () => screen });
});
afterEach(() => vi.useRealTimers());

function match({ settings = {}, res = {}, late = 80, tutorial = false, mode = 'coop' } = {}) {
  const cw = new ClientWorld(map), me = { x: S + 90, y: S + 8, state: 0 }, sent = [];
  cw.applyInit({ buildings: [{ id: 1, type: 'core', team: 'coop', owner: null, tx: C, ty: C, rot: 0, lv: 1, hp: 2000, mx: 2000 }], nodes: [], loot: [] });
  const g = {
    init: { mode, tutorial }, settings, time: 1, me: 'a', myTeam: 'coop', alive: true, ended: false, localAim: 0, cw, canvas: 'canvas', entities: new Map([['a', me]]), drawPlayers: [me], zombies: new Map(),
    you: { res: { wood: 1000, stone: 1000, iron: 1000, gold: 1000, ...res } }, lc: { mods: { build: 1 } }, camera: new Camera(),
    input: { mouse: { active: false }, touchMode: true, fixedStick: true, joystickEl: { getBoundingClientRect: () => ({ left: 16, right: 136, top: 708, bottom: 828, width: 120, height: 120 }) } },
    buildMenu: { hide() {} }, inventory: { hide() {} }, deselect() {}, cancelBuild() { g.building.close(); },
  };
  g.camera.resize(390, 844); g.camera.follow(me.x, me.y, 0);
  let id = 10;
  const place = (type, tx, ty, rot = 0) => {
    const cost = BUILDINGS[type].build, r = cw.previewPlacement(type, tx, ty, rot, me, g.you.res);
    if (!r.ok) return { ok: false, error: r.reason };
    for (const k of Object.keys(cost)) g.you.res[k] -= cost[k];
    cw.addBuilding({ id: ++id, type, team: 'coop', owner: 'a', tx, ty, rot, lv: 1, hp: 100, mx: 100, open: false });
    return { ok: true, id };
  };
  const answer = (a) => {
    if (a.t === 'build') return place(a.type, a.tx, a.ty, a.rot);
    if (a.t === 'row') { const all = a.at.map(([x, y]) => place(a.type, x, y)), ids = all.filter((r) => r.ok).map((r) => r.id); return ids.length ? { ok: true, ids } : all[0]; }
    if (a.t === 'undo') { for (const b of a.ids) { for (const [k, v] of Object.entries(BUILDINGS[cw.buildings.get(b).type].build)) g.you.res[k] += v; cw.removeBuilding(b); } return { ok: true, n: a.ids.length }; }
    let n = 0; for (const b of cw.buildings.values()) if (b.hp < b.mx) { b.hp = b.mx; n++; } return { ok: true, n };
  };
  g.act = async (a) => { sent.push(a); await new Promise((r) => { setTimeout(r, late); }); return answer(a); };
  g.go = async (secs) => { for (let i = 0; i < Math.round(secs * 60); i++) { g.time += 1 / 60; g.building.update(); await vi.advanceTimersByTimeAsync(1000 / 60); } };
  g.building = new BuildMode(g);
  g.at = (tx, ty) => ({ x: g.camera.worldToScreenX((tx + 0.5) * T), y: g.camera.worldToScreenY((ty + 0.5) * T), touch: true, button: 0 });
  g.draw = async (...way) => { const [a, ...rest] = way.map((w) => g.at(...w)); g.building.pointer('down', a); await g.go(0.05); for (const p of rest) { g.building.pointer('move', p); await g.go(0.05); } g.building.pointer('up', rest.at(-1) ?? a); };
  g.has = (type) => [...cw.buildings.values()].filter((b) => b.type === type).map((b) => [b.tx - C, b.ty - C]);
  return { g, b: g.building, sent, me, cw };
}
const ring = ringTiles(0).map(key).sort();

describe('build mode', () => {
  it('the button held: a wall grows around the crystal, piece by piece, and leaves room for a gate', async () => {
    const { g, b, me } = match();
    b.open(); await g.go(0.1);
    expect(b.view).toMatchObject({ type: 'wood_wall', ok: true, n: 1, row: false });
    expect(b.view.plan).toHaveLength(ring.length);
    b.press('place'); await g.go(0.3);
    expect(g.has('wood_wall')).toHaveLength(1);
    await g.go(4.5);
    // all of it but the place where they stand: it says so, and does not begin a second wall
    expect(ring.filter((k) => !g.has('wood_wall').map(key).includes(k))).toEqual(['4,0', '4,1']);
    expect(g.has('wood_wall')).toHaveLength(ring.length - 2);
    expect(b.view).toMatchObject({ ok: false, reason: 'player_in_the_way' });
    me.x -= 30; await g.go(0.2);
    b.press('place'); await g.go(1); b.press('place', false); await g.go(0.5);
    expect(g.has('wood_wall').map(key).sort()).toEqual(expect.arrayContaining(ring));
    expect(g.has('wood_wall').length).toBeGreaterThan(ring.length); // (only now the second one)
    b.pick('wood_gate'); await g.go(0.1); b.press('place'); b.press('place', false); await g.go(0.5);
    expect(g.has('wood_gate')).toEqual([[BASE.door, BASE.to]]);
    const n = g.cw.buildings.size; await g.go(1);
    expect(g.cw.buildings.size).toBe(n); // (let go is let go)
  });
  it('the button makes the row longer that you have drawn, for a while', async () => {
    const { g, b } = match();
    b.open(); await g.go(0.1);
    await g.draw([C - 3, C - 6], [C, C - 6]); await g.go(0.4);
    for (let i = 0; i < 5; i++) { b.press('place'); b.press('place', false); await g.go(0.3); }
    expect(g.has('wood_wall')).toEqual([-3, -2, -1, 0, 1, 2, 3, 4, 5].map((x) => [x, -6]));
    await g.go(11); b.press('place'); b.press('place', false); await g.go(0.3);
    expect(g.has('wood_wall').at(-1)).toEqual(ringTiles(0)[0]); // back to the plan
  });
  it('a place that the server has refused is left alone for a moment', async () => {
    const { g, b, sent } = match();
    const act = g.act; let no = 1;
    g.act = async (a) => { if (no-- > 0) { sent.push(a); return { ok: false, error: 'zombie_in_the_way' }; } return act(a); };
    b.open(); await g.go(0.1);
    b.press('place'); await g.go(0.1); b.press('place'); b.press('place', false); await g.go(0.3);
    expect(sent.map((a) => [a.tx - C, a.ty - C])).toEqual(ringTiles(0).slice(0, 2));
    await g.go(2.5); b.press('place'); b.press('place', false); await g.go(0.3);
    expect(g.has('wood_wall')).toEqual([ringTiles(0)[1], ringTiles(0)[0]]);
  });
  it('turrets come one by one, however long you hold it', async () => {
    const { g, b } = match();
    b.open('basic_turret'); await g.go(0.1); b.press('place'); await g.go(2);
    expect(g.has('basic_turret')).toHaveLength(1);
  });
  it('what is on its way counts already: no two on one tile, and nothing you cannot pay for', async () => {
    const { g, b, sent } = match({ late: 700, res: { wood: 25 } });
    b.open(); await g.go(0.1);
    for (let i = 0; i < 4; i++) { b.press('place'); b.press('place', false); await g.go(0.05); }
    expect(sent.map((a) => a.t)).toEqual(['build', 'build']);
    expect(new Set(sent.map((a) => `${a.tx},${a.ty}`)).size).toBe(2);
    expect(b.affords()).toBe(0);
    expect(said).toEqual(['Need 5 more wood', 'Need 5 more wood']);
    await g.go(1.5);
    expect([g.has('wood_wall').length, g.you.res.wood, b.affords()]).toEqual([2, 5, 0]);
  });
  it('a tap builds right there: with the assist on the good tile beside it, without it on exactly this one', async () => {
    const on = match(), off = match({ settings: { buildAssist: false } });
    for (const { g, b } of [on, off]) { b.open(); await g.go(0.1); await g.draw([C + 1, C - 4]); await g.go(0.3); }
    expect(on.g.has('wood_wall')).toEqual([[1, -3]]);
    expect(off.g.has('wood_wall')).toEqual([[1, -4]]);
    expect(off.b.view.plan).toEqual([]);
  });
  it('a finger drawn over the map makes a row, for one press of "undo"', async () => {
    const { g, b, sent } = match(), wood = g.you.res.wood;
    b.open(); await g.go(0.1);
    await g.draw([C - 3, C - 6], [C - 1, C - 6], [C + 3, C - 6]); await g.go(0.4);
    expect(sent).toHaveLength(1);
    expect(sent[0]).toMatchObject({ t: 'row', type: 'wood_wall' });
    expect(g.has('wood_wall')).toEqual([-3, -2, -1, 0, 1, 2, 3].map((x) => [x, -6]));
    b.press('undo'); b.press('undo', false); await g.go(0.3);
    expect([g.has('wood_wall').length, g.you.res.wood]).toEqual([0, wood]);
  });
  it('a row along the plan leaves the opening for the gate free, without the assist it does what you draw', async () => {
    for (const [settings, n] of [[{}, 6], [{ buildAssist: false }, 8]]) {
      const { g, b } = match({ settings });
      g.entities.get('a').y = S - 60;
      b.open(); await g.go(0.1);
      await g.draw([C + BASE.from, C + BASE.to], [C, C + BASE.to], [C + BASE.to, C + BASE.to]); await g.go(0.4);
      expect(g.has('wood_wall')).toHaveLength(n);
    }
  });
  it('a finger that is lifted over a button, or taken away by the phone, builds nothing', async () => {
    const { g, b, sent } = match();
    b.open(); await g.go(0.1);
    screen = 'button'; await g.draw([C + 1, C - 4]);
    screen = 'canvas'; b.pointer('down', g.at(C + 1, C - 4)); await g.go(0.1); b.pointer('cancel', g.at(C + 1, C - 4)); await g.go(0.1);
    expect(sent).toEqual([]);
  });
  it('a gate can be turned, other things cannot', async () => {
    const { g, b } = match();
    b.open('wood_gate'); await g.go(0.15);
    expect(b.view).toMatchObject({ rot: 0, w: 2, h: 1 });
    b.turn(); await g.go(0.15);
    expect(b.view).toMatchObject({ rot: 1, w: 1, h: 2, ok: true });
    b.pick('basic_turret'); b.turn(); await g.go(0.15);
    expect(b.view).toMatchObject({ rot: 0, w: 2, h: 2 });
  });
  it('repairs everything around you, and knows how much there is to do', async () => {
    const { g, b, cw } = match();
    b.open(); await g.go(0.1); b.press('place'); await g.go(1.2); b.press('place', false); await g.go(0.5);
    const hurt = [...cw.buildings.values()].filter((x) => x.type === 'wood_wall').slice(0, 3);
    for (const x of hurt) x.hp = 40;
    await g.go(0.5);
    expect(b.broken.n).toBe(3);
    b.mend(); await g.go(0.6);
    expect(said).toEqual(['🔧 Repaired 3 buildings']);
    expect(b.broken.n).toBe(0);
  });
  it('the camera moves over when the next piece would be out of sight, and back when you are done', async () => {
    const { g, b, me } = match();
    b.sign = { getBoundingClientRect: () => ({ top: 547 }) };
    b.open('wood_gate'); await g.go(0.2);
    expect(b.look).toEqual({ x: 0, y: 0 });
    b.sign = { getBoundingClientRect: () => ({ top: 450 }) };
    await g.go(0.2);
    expect(b.look.y).toBeGreaterThan(20); // (it was below the bar)
    me.x += 230; await g.go(0.2);
    expect(b.look.x).toBeLessThan(-20);
    b.close();
    expect(b.look).toEqual({ x: 0, y: 0 });
  });
  it('is over when you are down, riding or a zombie; and there is none of it in Bomb', async () => {
    for (const change of [{ alive: false }, { ended: true }, { zombie: true }, { veh: { ride: 'car' } }]) {
      const { g, b } = match();
      b.open(); await g.go(0.1); b.press('place');
      Object.assign('alive' in change || 'ended' in change ? g : g.you, change); await g.go(0.05);
      expect([b.on, b.view, b.open()], JSON.stringify(change)).toEqual([false, null, false]);
    }
    expect(match({ mode: 'bomb' }).b.open()).toBe(false);
    expect(match({ tutorial: true }).b.type).toBe('basic_turret');
  });
  it('only a finger where the stick is walks, all others build', () => {
    const { b } = match();
    b.strip = { getBoundingClientRect: () => ({ height: 42, bottom: 640 }) };
    expect([b.walks(80, 300), b.walks(300, 300)]).toEqual([true, false]); // not building: the left half
    b.open();
    expect([b.walks(80, 300), b.walks(76, 768), b.walks(20, 720), b.walks(160, 700)]).toEqual([false, true, true, false]);
    b.game.input.fixedStick = false; // it appears where the thumb lands
    expect([b.walks(80, 300), b.walks(120, 700)]).toEqual([false, true]);
  });
});
