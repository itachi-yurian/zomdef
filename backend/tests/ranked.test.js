import { describe, it, expect } from 'vitest';
import { RANK_LEAVE_PENALTY, rankDelta, xpForLevel } from '@zd/shared';
import { makeRoom, P, idle, place, core, zombieOf } from './gameplay.helpers.js';

/** A ranked room whose leavers' results are kept: `points(id)` is what leaving was worth to them. */
function ranked(mode, n, opts = {}) {
  const left = {}, end = [];
  const room = makeRoom(mode, n, {}, 42, opts.who ?? [], { ranked: true, stage: opts.stage ?? 1, onLeave: (r) => { left[r.players[0].id] = r; }, onEnd: (r) => end.push(r) });
  const worth = (r, id, rp) => { const p = r.players.find((x) => x.id === id); return rankDelta({ mode: r.mode, wave: r.wave, cleared: r.cleared, stage: r.stage, place: p.place, players: r.size, left: r.outcome === 'left', won: p.won }, rp); };
  return { room, end, points: (id, rp = 0) => worth(left[id] ?? end[0], id, rp), place: (id) => (left[id] ?? end[0]).players.find((x) => x.id === id).place };
}
const knockOut = (room, i) => room.rules.onPlayerHealthZero(P(room, i), null);

describe('leaving a ranked match', () => {
  it('versus: knocked out, you may go at once and get what your place is worth', () => {
    const stayed = ranked('competitive', 4), gone = ranked('competitive', 4);
    for (const { room } of [stayed, gone]) { knockOut(room, 1); knockOut(room, 3); }
    gone.room.removePlayer('p1');
    gone.room.removePlayer('p3');
    for (const { room } of [stayed, gone]) knockOut(room, 2);
    for (const [i, place] of [[0, 1], [2, 2], [3, 3], [1, 4]]) {
      expect(gone.place(`p${i}`), `p${i}`).toBe(place);
      expect(gone.points(`p${i}`), `p${i}`).toBe(stayed.points(`p${i}`));
    }
    expect(gone.points('p0')).toBeGreaterThan(gone.points('p2'));
  });

  it('versus: still in the game, it costs the penalty, and so it does in brawl and bomb', () => {
    for (const mode of ['competitive', 'brawl', 'bomb']) {
      const r = ranked(mode, 4);
      r.room.removePlayer('p2');
      expect(r.points('p2'), mode).toBe(-RANK_LEAVE_PENALTY);
      expect(r.place('p2'), mode).toBe(0);
    }
  });

  for (const mode of ['coop', 'homes']) {
    it(`${mode}: the waves cleared until then count, exactly as at the end`, () => {
      const r = ranked(mode, 2);
      r.room.cleared = 9; r.room.maxWave = 10;
      r.room.removePlayer('p1');
      r.room.finish({ reason: 'test', winnerId: null });
      expect(r.points('p1')).toBe(35);
      for (const rp of [0, 750, 2100]) expect(r.points('p1', rp), rp).toBe(r.points('p0', rp));
      const none = ranked(mode, 2);
      none.room.removePlayer('p1');
      expect(none.points('p1')).toBe(-RANK_LEAVE_PENALTY);
    });
  }

  it('a late start is worth nothing until its wave is cleared, whether you leave or lose', () => {
    const at = (stage, cleared, left, rp = 0) => rankDelta({ mode: 'coop', wave: stage, cleared, stage, left }, rp);
    for (const rp of [0, 300, 1350, 3000]) {
      expect(at(15, 0, true, rp), rp).toBe(-RANK_LEAVE_PENALTY);
      expect(at(15, 0, false, rp), rp).toBeLessThanOrEqual(0);
      expect(at(15, 15, true, rp), rp).toBe(at(15, 15, false, rp));
    }
    expect(at(15, 15, false)).toBe(50);
    expect(at(1, 0, false)).toBeLessThan(0);
  });

  it('staying never makes it worse: one more wave is always worth at least as much', () => {
    for (const rp of [0, 500, 1350, 3000]) for (let w = 1; w < 25; w++) {
      const now = rankDelta({ mode: 'coop', cleared: w, wave: w + 1, left: true }, rp);
      expect(rankDelta({ mode: 'coop', cleared: w + 1, wave: w + 2 }, rp), `${rp}/${w}`).toBeGreaterThanOrEqual(now);
      expect(rankDelta({ mode: 'coop', cleared: w, wave: w + 1 }, rp), `${rp}/${w}`).toBe(now);
    }
  });
});

describe('pets in Ranked', () => {
  /** A dog's owner next to the core, with loot and a zombie nearby. */
  const field = (opts) => {
    const room = makeRoom('coop', 1, {}, 42, [{ xp: xpForLevel(8) }], opts), c = core(room, P(room).team);
    place(room, 0, c.x + 170, c.y);
    P(room).pet = 'dog'; P(room).petCd = 0;
    const z = zombieOf(room, 'brute', c.x + 170, c.y + 90, P(room).team);
    room.zsys.update = () => {};
    room.events.length = 0;
    return { room, z, x: c.x + 170, y: c.y };
  };

  it('only keep you company: they fetch nothing and bite nobody', () => {
    for (const on of [false, true]) {
      const { room, z, x, y } = field({ ranked: on });
      const d = room.pets.drop('wood', x + 120, y), hp = z.hp;
      idle(room, 100);
      expect(room.pets.drops.has(d.id), `ranked ${on}`).toBe(on);
      expect(z.hp === hp, `ranked ${on}`).toBe(on);
      expect(room.events.some((e) => e.k === 'petgo'), `ranked ${on}`).toBe(!on);
    }
  });

  it('you still have them with you, and loot is there for whoever walks over it', () => {
    const { room, x, y } = field({ ranked: true });
    expect(room.initPayload('p0').players[0].pet).toBe('dog');
    const d = room.pets.drop('wood', x, y), before = room.poolOf(P(room)).res.wood;
    idle(room, 2);
    expect(room.pets.drops.has(d.id)).toBe(false);
    expect(room.poolOf(P(room)).res.wood).toBeGreaterThan(before);
  });
});
