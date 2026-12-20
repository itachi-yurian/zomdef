import { describe, it, expect } from 'vitest';
import { generateMap, TILE_SIZE, MAP_TILES } from '@zd/shared';
import { ClientWorld } from '../src/systems/ClientWorld.js';
import { Interpolation } from '../src/multiplayer/Interpolation.js';

const map = generateMap(1234);
const me = { x: map.baseZone?.x ?? 1280, y: map.baseZone?.y ?? 1280 };
const rich = { wood: 999, stone: 999, iron: 999, gold: 999 };

/** First placeable tile near a point, found with the same shared rules the server uses. */
function freeTile(cw, type, near) {
  for (let r = 3; r < 20; r++)
    for (let a = 0; a < 6.3; a += 0.4) {
      const tx = Math.round(near.x / TILE_SIZE + Math.cos(a) * r), ty = Math.round(near.y / TILE_SIZE + Math.sin(a) * r);
      if (cw.previewPlacement(type, tx, ty, 0, near, rich).ok) return { tx, ty };
    }
  throw new Error('no free tile');
}

describe('ClientWorld', () => {
  it('applies init buildings and keeps colliders + occupancy in sync with events', () => {
    const cw = new ClientWorld(map);
    const { tx, ty } = freeTile(cw, 'wood_wall', me);
    cw.applyInit({ buildings: [{ id: 5, type: 'wood_wall', team: 'coop', owner: 'x', tx, ty, rot: 0, lv: 1, hp: 150, mx: 150, open: false }], nodes: [], loot: [] });
    expect(cw.buildings.size).toBe(1);
    expect(cw.occ.has(ty * MAP_TILES + tx)).toBe(true);
    // a solid building blocks movement and placement
    expect(cw.move.circleBlocked(tx * TILE_SIZE + 16, ty * TILE_SIZE + 16, 10)).toBe(true);
    expect(cw.previewPlacement('wood_wall', tx, ty, 0, me, rich)).toMatchObject({ ok: false, reason: 'overlap_building' });
    cw.removeBuilding(5);
    expect(cw.occ.has(ty * MAP_TILES + tx)).toBe(false);
    expect(cw.move.circleBlocked(tx * TILE_SIZE + 16, ty * TILE_SIZE + 16, 10)).toBe(false);
  });

  it('an open gate stops blocking, a closed one blocks again', () => {
    const cw = new ClientWorld(map);
    const { tx, ty } = freeTile(cw, 'wood_gate', me);
    cw.addBuilding({ id: 9, type: 'wood_gate', team: 'coop', owner: 'x', tx, ty, rot: 0, lv: 1, hp: 200, mx: 200, open: false });
    const px = (tx + 1) * TILE_SIZE, py = ty * TILE_SIZE + 16;
    expect(cw.move.circleBlocked(px, py, 8)).toBe(true);
    cw.updateBuilding({ id: 9, hp: 200, mx: 200, lv: 1, open: true });
    expect(cw.move.circleBlocked(px, py, 8)).toBe(false);
    cw.updateBuilding({ id: 9, hp: 200, mx: 200, lv: 1, open: false });
    expect(cw.move.circleBlocked(px, py, 8)).toBe(true);
  });

  it('preview mirrors server rules: range, affordability, map bounds, nests', () => {
    const cw = new ClientWorld(map);
    const { tx, ty } = freeTile(cw, 'wood_wall', me);
    expect(cw.previewPlacement('wood_wall', tx, ty, 0, me, rich).ok).toBe(true);
    expect(cw.previewPlacement('wood_wall', tx, ty, 0, me, { wood: 1, stone: 0, iron: 0, gold: 0 })).toMatchObject({ ok: false, reason: 'cannot_afford' });
    expect(cw.previewPlacement('wood_wall', tx, ty, 0, { x: me.x + 2000, y: me.y }, rich)).toMatchObject({ ok: false, reason: 'too_far' });
    expect(cw.previewPlacement('wood_wall', -1, 5, 0, me, rich).ok).toBe(false);
    const n = map.nests[0];
    expect(cw.previewPlacement('wood_wall', Math.round(n.x / TILE_SIZE), Math.round(n.y / TILE_SIZE), 0, { x: n.x, y: n.y }, rich).ok).toBe(false);
  });

  it('harvest nodes: depleted nodes stop colliding and come back when respawned', () => {
    const cw = new ClientWorld(map);
    const tree = map.objects.find((o) => o.kind === 'tree');
    expect(cw.move.circleBlocked(tree.x, tree.y, 4)).toBe(true);
    cw.setNode(tree.id, 0);
    expect(cw.isDead(tree.id)).toBe(true);
    expect(cw.move.circleBlocked(tree.x, tree.y, 4)).toBe(false);
    cw.setNode(tree.id, 100);
    expect(cw.isDead(tree.id)).toBe(false);
    expect(cw.move.circleBlocked(tree.x, tree.y, 4)).toBe(true);
  });

  it('zone restriction hook is honoured by the preview', () => {
    const cw = new ClientWorld(map);
    const { tx, ty } = freeTile(cw, 'wood_wall', me);
    cw.zoneRestriction = () => 'protected_spawn_zone';
    expect(cw.previewPlacement('wood_wall', tx, ty, 0, me, rich)).toMatchObject({ ok: false, reason: 'protected_spawn_zone' });
  });
});

describe('Interpolation channels (zombies / projectiles)', () => {
  it('interpolates positions and angles, and drops entities that left the snapshot', () => {
    const ip = new Interpolation(100);
    // t is in ticks (50 ms each); entity 1 moves 0 -> 100 in x, entity 2 only exists in the first snapshot
    ip.push({ t: 10, p: [], z: [[1, 0, 0, 0, 100, 0, 0.0, 0], [2, 0, 5, 5, 100, 0, 0, 0]], pr: [] }, 0);
    ip.push({ t: 12, p: [], z: [[1, 0, 100, 0, 100, 0, 1.0, 0]], pr: [[7, 0, 10, 10, 0.5]] }, 100);
    const out = new Map();
    // server time 11 ticks = 550ms; local = render time + delay(100) - offset
    const localNow = 550 - ip.offset + 100;
    ip.sampleChannel(localNow, 'z', out, 2, 3, 6);
    const e = out.get(1);
    expect(e.x).toBeGreaterThan(30); expect(e.x).toBeLessThan(70);
    expect(e.aim).toBeGreaterThan(0.2); expect(e.aim).toBeLessThan(0.8);
    expect(out.has(2)).toBe(false); // not in the newest snapshot
    const pr = ip.sampleChannel(localNow + 200, 'pr', new Map(), 2, 3, 4);
    expect(pr.get(7).x).toBeCloseTo(10, 0);
  });

  it('walls join their neighbours; a gate joins only at its two ends', () => {
    const cw = new ClientWorld(map);
    let id = 100;
    const add = (type, tx, ty, rot = 0) => cw.addBuilding({ id: id++, type, team: 'coop', owner: 'x', tx, ty, rot, lv: 1, hp: 100, mx: 100, open: false });
    const N = 1, E = 2, S = 4, W = 8;
    // a row: wall, horizontal gate (2 wide), wall — and a wall north of the first one
    const a = add('stone_wall', 10, 10), gate = add('wood_gate', 11, 10), b = add('stone_wall', 13, 10), top = add('wood_wall', 10, 9);
    expect(cw.joinMask(a)).toBe(N | E); // different wall materials still join
    expect(cw.joinMask(gate)).toBe(E | W);
    expect(cw.joinMask(b)).toBe(W);
    expect(cw.joinMask(top)).toBe(S);
    // a wall against the long side of the gate does not join it
    const side = add('stone_wall', 11, 11);
    expect(cw.joinMask(side)).toBe(0);
    expect(cw.joinMask(gate)).toBe(E | W);
    // removing a neighbour updates the cached masks
    cw.removeBuilding(gate.id);
    expect(cw.joinMask(a)).toBe(N);
    expect(cw.joinMask(b)).toBe(0);
    // a vertical gate joins walls above and below it only
    const vg = add('wood_gate', 20, 20, 1), up = add('wood_wall', 20, 19), down = add('wood_wall', 20, 22), beside = add('wood_wall', 21, 20);
    expect([vg.w, vg.h]).toEqual([1, 2]);
    expect(cw.joinMask(vg)).toBe(N | S);
    expect(cw.joinMask(up)).toBe(S);
    expect(cw.joinMask(down)).toBe(N);
    expect(cw.joinMask(beside)).toBe(0);
  });
});
