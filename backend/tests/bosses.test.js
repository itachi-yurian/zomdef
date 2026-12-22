import { describe, it, expect } from 'vitest';
import { BOSS_VARIANTS, BOSS_ABILITY, bossVariantFor, isBigBossWave, waveSpec } from '@zd/shared';
import { makeRoom, P, idle, place, zombieOf } from './gameplay.helpers.js';

const variant = (name) => BOSS_VARIANTS.findIndex((v) => v.name === name);
const spot = (room) => { const p = P(room); return { x: p.x, y: p.y }; };

describe('big bosses every 10th wave', () => {
  it('every 10th wave has a big boss of its own; the other boss waves keep the old three', () => {
    expect(isBigBossWave(10) && isBigBossWave(40) && !isBigBossWave(15)).toBe(true);
    const names = [10, 20, 30, 40, 50].map((w) => BOSS_VARIANTS[bossVariantFor(w)].name);
    expect(names).toEqual(['Gravedigger', 'Inferno Titan', 'Bone Colossus', 'Storm Howler', 'Gravedigger']);
    for (const w of [5, 15, 25, 35]) expect(BOSS_VARIANTS[bossVariantFor(w)].big).toBeFalsy();
    expect(waveSpec(20).boss.hp).toBeGreaterThan(1);
    expect(waveSpec(15).boss.hp).toBe(1);
  });

  it('the Gravedigger digs in, can not be hit underground, and bursts out where you stood', () => {
    const room = makeRoom('coop', 1);
    const p = P(room), s = spot(room);
    const z = zombieOf(room, 'boss', s.x + 300, s.y, 'coop', { variant: variant('Gravedigger') });
    z.ab.burrow = 0; z.ab.summon = 99;
    z.tp = p; z.retarget = 99;
    idle(room, 3);
    expect(z.dig > 0 || z.under > 0).toBe(true);
    idle(room, Math.ceil(BOSS_ABILITY.burrow.dig * 20) + 2);
    expect(z.under).toBeGreaterThan(0);
    let near = false; room.zhash.forEachNear(z.x, z.y, 50, (o) => { if (o === z) near = true; });
    expect(near).toBe(false); // can't be shot while underground
    const hp = p.health;
    idle(room, Math.ceil(BOSS_ABILITY.burrow.under * 20) + 2);
    expect(z.under).toBe(0);
    expect(Math.hypot(z.x - s.x, z.y - s.y)).toBeLessThan(60);
    expect(p.health).toBeLessThan(hp);
    expect(room.events.some((e) => e.k === 'fx' && e.f === 'erupt')).toBe(true);
  });

  it('the Inferno Titan throws a ring of fireballs', () => {
    const room = makeRoom('coop', 1);
    const p = P(room), s = spot(room);
    const z = zombieOf(room, 'boss', s.x + 200, s.y, 'coop', { variant: variant('Inferno Titan') });
    z.ab.firering = 0; z.ab.slam = 99; z.tp = p; z.retarget = 99;
    idle(room, 1);
    expect(room.combat.projectiles.filter((pr) => pr.kind === 'fireball').length).toBe(BOSS_ABILITY.firering.count);
  });

  it('Bone Colossus boulders land after a warning and hurt whoever stays in the circle', () => {
    const room = makeRoom('coop', 1);
    const p = P(room), s = spot(room);
    const z = zombieOf(room, 'boss', s.x + 400, s.y, 'coop', { variant: variant('Bone Colossus') });
    z.ab.boulders = 0; z.ab.charge = 99; z.tp = p; z.retarget = 99;
    idle(room, 1);
    expect(room.events.filter((e) => e.k === 'fx' && e.f === 'mark').length).toBe(BOSS_ABILITY.boulders.count);
    z.ab.boulders = 99;
    place(room, 0, s.x, s.y);
    const hp = p.health;
    idle(room, 5);
    expect(p.health).toBe(hp); // not yet: there is time to run
    idle(room, Math.ceil(BOSS_ABILITY.boulders.delay * 20));
    expect(p.health).toBeLessThan(hp);
  });

  it('the Storm Howler nova misses you up close and hits you mid-range', () => {
    for (const [d, hurt] of [[60, false], [180, true]]) {
      const room = makeRoom('coop', 1);
      const p = P(room), s = spot(room);
      const z = zombieOf(room, 'boss', s.x + d, s.y, 'coop', { variant: variant('Storm Howler') });
      z.ab.nova = 0; z.ab.howl = 99; z.tp = p; z.retarget = 99; z.cd = 99;
      const hp = p.health;
      idle(room, Math.ceil(BOSS_ABILITY.nova.windup * 20) + 3);
      expect(room.events.some((e) => e.k === 'fx' && e.f === 'nova')).toBe(true);
      expect(p.health < hp).toBe(hurt);
    }
  });
});

describe('milestone wave rewards', async () => {
  const { sanitizeLook, waveUnlocks, WAVE_REWARDS } = await import('@zd/shared');
  it('looks for clearing waves 10, 20, ... need that wave cleared, at any level', () => {
    expect(WAVE_REWARDS.map((r) => r.wave)).toEqual([...WAVE_REWARDS.map((r) => r.wave)].sort((a, b) => a - b));
    expect(sanitizeLook({ hat: 'miner' }, 1, 9).hat).toBe('none');
    expect(sanitizeLook({ hat: 'miner' }, 1, 10).hat).toBe('miner');
    expect(sanitizeLook({ hat: 'crown' }, 99, 999).hat).toBe('crown');
    expect(waveUnlocks(9, 20).map((r) => r.id)).toEqual(['miner', 'ember', 'horns', 'dog_undead']);
    expect(waveUnlocks(20, 20)).toEqual([]);
  });
});

describe('spectating teammates while dead', async () => {
  const { PSTATE } = await import('../src/game/Player.js');
  it('a dead player watches a living teammate and can switch; snapshots follow that view', () => {
    const room = makeRoom('coop', 3);
    const [a, b, c] = [0, 1, 2].map((i) => P(room, i));
    expect(room.focusOf(a)).toBe(a); // alive: your own view
    a.state = PSTATE.DEAD; a.respawnLeft = 99;
    expect([b, c]).toContain(room.focusOf(a));
    expect(room.handleAction('p0', { t: 'spectate', p: 'p2' }).ok).toBe(true);
    expect(room.focusOf(a)).toBe(c);
    expect(room.handleAction('p0', { t: 'spectate', p: 'p0' }).ok).toBe(false); // not yourself
    expect(room.handleAction('p1', { t: 'spectate', p: 'p2' }).error).toBe('not_dead');
    c.state = PSTATE.DEAD; c.respawnLeft = 99; // the one you watch dies: you move on to someone alive
    expect(room.focusOf(a)).toBe(b);
    place(room, 1, 900, 900);
    const z = zombieOf(room, 'walker', 940, 900);
    let snap = null;
    room.emitTo = (id, ev, s) => { if (id === 'p0' && ev === 'match:snapshot') snap = s; };
    idle(room, 1);
    expect(snap.z.some((r) => r[0] === z.id)).toBe(true);
  });
});
