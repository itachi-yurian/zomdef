import { describe, it, expect, vi, afterAll } from 'vitest';
import { CLASSES, ZOMBIE_BY_ID } from '@zd/shared';
import { PULL, bestSpot, firstInLine, landing, pulledTo } from '../src/systems/BombAim.js';

vi.stubGlobal('localStorage', { getItem: () => null, setItem() {} });
const { Throwing } = await import('../src/core/Throwing.js');
afterAll(() => vi.unstubAllGlobals());

const { move } = CLASSES.demolisher, BLAST = move.radius * 1.3, me = { x: 0, y: 0 };
const open = () => false, wall = (x0, x1) => (x) => x >= x0 && x <= x1; // (a wall across the way to the right)
const foe = (x, y, o = {}) => ({ x, y, r: 12, ...o });
const deg = (a) => Math.round((a * 180) / Math.PI);

describe('where the skill bomb lands', () => {
  it('as far away as you want, or in front of whatever is in the way', () => {
    expect(landing(0, 0, 0, 200, open)).toEqual({ x: 200, y: 0, d: 200, hit: false });
    const up = landing(10, 20, -Math.PI / 2, 120, open);
    expect([Math.round(up.x), Math.round(up.y), up.hit]).toEqual([10, -100, false]);
    const stopped = landing(0, 0, 0, 200, wall(100, 130));
    expect(stopped.hit).toBe(true);
    expect(stopped.x).toBeLessThan(100);
    expect(stopped.x).toBeGreaterThan(80);
    expect(landing(0, 0, 0, 90, wall(100, 130)).hit).toBe(false);
    expect(landing(0, 0, 0, 200, wall(10, 30)).d).toBeLessThanOrEqual(16); // right in front of your nose
  });
  it('thrown straight ahead: at the first one in its way', () => {
    const line = [foe(210, 5), foe(120, -6), foe(60, 40), foe(-50, 0)];
    expect(firstInLine(0, 0, 0, 300, line)).toBeCloseTo(120 - Math.sqrt(144 - 36));
    expect(firstInLine(0, 0, 0, 300, [])).toBe(300);
    expect(firstInLine(0, 0, 0, 300, [foe(10, 0)])).toBe(16);
  });
  it('the further you pull the button, the further it flies', () => {
    expect(pulledTo(PULL.from, move)).toBe(move.nearest);
    expect(pulledTo(PULL.full, move)).toBe(move.range);
    expect(pulledTo(500, move)).toBe(move.range);
    expect(pulledTo((PULL.from + PULL.full) / 2, move)).toBeCloseTo((move.nearest + move.range) / 2);
  });
});

describe('the aim assist for the skill bomb', () => {
  const best = (foes, blocked = open, late) => bestSpot(me, foes, move, BLAST, blocked, late);
  it('finds nobody, or the one there is', () => {
    expect(best([])).toBeNull();
    expect(best([foe(900, 0)])).toBeNull(); // out of reach
    expect(best([foe(0, 180)])).toMatchObject({ n: 1, d: 180 });
    expect(deg(best([foe(0, 180)]).a)).toBe(90);
    expect(best([foe(20, 0)]).d).toBe(move.nearest); // not on your own feet
    expect(best([foe(move.range + 8, 0)]).d).toBe(move.range); // (its edge is within reach)
  });
  it('prefers a group to somebody alone who is closer', () => {
    const s = best([foe(-90, 0), foe(200, 0), foe(225, 30), foe(215, -30), foe(240, 0)]);
    expect(s.n).toBe(4);
    expect(Math.abs(deg(s.a))).toBeLessThan(12);
  });
  it('goes for a boss before a few ordinary ones, but not before a crowd', () => {
    const boss = foe(-200, 0, { worth: 4.5, r: 40 }), few = [foe(200, 0), foe(210, 40), foe(220, -40)];
    expect(deg(best([boss, ...few]).a)).toBe(180);
    expect(Math.abs(deg(best([boss, ...few, ...few, ...few]).a))).toBeLessThan(20);
  });
  it('throws ahead of those who walk', () => {
    const s = best([foe(0, 200, { vx: 80, vy: 0 })], open, 0.1);
    expect(s.x).toBeGreaterThan(30);
    expect(s.x).toBeLessThan(60);
  });
  it('never through a wall', () => {
    const behind = [foe(200, 0), foe(210, 20), foe(210, -20)];
    expect(best(behind, wall(100, 130))).toBeNull();
    expect(deg(best([...behind, foe(-150, 0)], wall(100, 130)).a)).toBe(180);
  });
});

/** A match as far as the throwing knows it. */
function match({ zombies = [], assist = true, touch = true, id = 'demolisher' } = {}) {
  const sent = [], hints = [];
  const g = {
    you: { cls: { id } }, time: 5, alive: true, ended: false, moveCd: 0, localAim: 1, me: 'a', init: {}, settings: { bombAssist: assist }, socket: { rtt: 0 }, pvp: false,
    entities: new Map([['a', { x: 0, y: 0 }]]), drawPlayers: [], cw: { shotBlocked: open, buildingAt: () => null }, _hostile: () => true,
    zombies: new Map(zombies.map(([x, y], i) => [i, { x, y, vx: 0, vy: 0, row: [i, ZOMBIE_BY_ID.indexOf('walker'), x, y, 100, 0] }])),
    lc: { own: { move }, mods: { blast: 1.3 } }, input: { touchMode: touch, mouse: { active: !touch, x: 0, y: -100 } }, camera: { screenToWorldX: (x) => x, screenToWorldY: (y) => y },
    special: (at) => sent.push(at), _hint: (k) => hints.push(k),
  };
  g.throwing = new Throwing(g);
  return { g, t: g.throwing, sent, hints };
}

describe('the button of the skill bomb', () => {
  it('tapped: the assist picks the spot, and somebody new hears that it can be pulled', () => {
    const { t, sent, hints } = match({ zombies: [[0, 200]] });
    t.begin('button');
    expect(t.view).toMatchObject({ lob: true, own: false });
    t.release();
    expect(sent).toEqual([{ a: 1.571, d: 200 }]);
    expect(hints).toEqual(['pull_bomb']);
    expect(t.aiming).toBe(false);
    expect(t.facing).toBeCloseTo(Math.PI / 2, 2); // you look where you have thrown
  });
  it('pulled: you aim, whatever the assist would like', () => {
    const { t, sent, hints } = match({ zombies: [[0, 200]] });
    t.begin('button');
    t.pull(-PULL.full, 0);
    t.update();
    expect(t.view).toMatchObject({ own: true, tx: -move.range });
    t.release();
    expect(sent).toEqual([{ a: 3.142, d: move.range }]);
    expect(hints).toEqual([]);
  });
  it('pulled and back to its middle: nothing is thrown', () => {
    const { t, sent } = match({ zombies: [[0, 200]] });
    t.begin('button');
    t.pull(40, 0); t.update();
    t.pull(3, 2); t.update();
    expect(t.view).toBeNull();
    t.release();
    expect(sent).toEqual([]);
  });
  it('assist off, or nobody there: straight ahead', () => {
    for (const o of [{ assist: false, zombies: [[0, 200]] }, { zombies: [] }]) {
      const { t, sent } = match(o);
      t.begin('button'); t.release();
      expect(sent).toEqual([{ a: 1 }]);
    }
  });
  it('assist off: you see at whom it stops', () => {
    const { t } = match({ assist: false, zombies: [[Math.cos(1) * 150, Math.sin(1) * 150], [0, 200]] });
    t.begin('button');
    expect(t.view).toMatchObject({ lob: false, hit: false });
    expect(Math.hypot(t.view.tx, t.view.ty)).toBeGreaterThan(130);
    expect(Math.hypot(t.view.tx, t.view.ty)).toBeLessThan(150);
  });
  it('F: it goes where the mouse is, and no further than it can', () => {
    const { g, t, sent } = match({ touch: false, zombies: [[0, 200]] });
    t.begin('key'); g.time += 1; t.release();
    g.input.mouse.y = -900;
    t.begin('key'); g.time += 1; t.release();
    expect(sent).toEqual([{ a: -1.571, d: 100 }, { a: -1.571, d: move.range }]);
  });
  it('ends by itself when it cannot be thrown any more', () => {
    for (const change of [{ alive: false }, { ended: true }, { moveCd: 3 }, { you: { cls: { id: 'demolisher' }, zombie: true } }]) {
      const { g, t, sent } = match({ zombies: [[0, 200]] });
      t.begin('button');
      Object.assign(g, change);
      t.update(); t.release();
      expect([t.aiming, sent.length], JSON.stringify(change)).toEqual([false, 0]);
    }
    expect(match({ id: 'medic' }).t.able).toBe(false); // (nothing to aim)
  });
});
