import { describe, it, expect } from 'vitest';
import { actionSchema } from '@zd/shared/schemas';
import { makeRoom, P, idle } from './gameplay.helpers.js';

const room = (mode, n) => makeRoom(mode, n, { firstPrepSeconds: 60, prepSeconds: 60 });
const tap = (r, i, on = true) => r.handleAction(`p${i}`, { t: 'start', on });

describe('"Start now"', () => {
  it('alone: the wave comes after a short countdown', () => {
    const r = room('coop', 1), w = r.waves.get('coop');
    expect(w.info(P(r)).go).toEqual([0, 1, 0]);
    expect(tap(r, 0).ok).toBe(true);
    idle(r, 2);
    expect(w.info(P(r))).toMatchObject({ ph: 0, t: 3 });
    expect(w.info(P(r)).go).toBeUndefined();
    idle(r, 62);
    expect(w).toMatchObject({ phase: 'active', wave: 1 });
    expect(tap(r, 0)).toMatchObject({ ok: false, error: 'wave_running' });
  });

  it('together: only when everybody has tapped it, and it can be taken back', () => {
    const r = room('coop', 2), w = r.waves.get('coop');
    tap(r, 0); idle(r, 20);
    expect(w.timer).toBeGreaterThan(50);
    expect(w.info(P(r, 0)).go).toEqual([1, 2, 1]);
    expect(w.info(P(r, 1)).go).toEqual([1, 2, 0]);
    tap(r, 0, false); tap(r, 1); idle(r, 20);
    expect(w.timer).toBeGreaterThan(50);
    tap(r, 0); idle(r, 1);
    expect(w.timer).toBeLessThanOrEqual(3);
  });

  it('nobody waits for bots or for somebody who lost the connection, and it counts for one wave only', () => {
    const r = room('coop', 3), w = r.waves.get('coop');
    P(r, 1).bot = true;
    tap(r, 0); idle(r, 2);
    expect(w.timer).toBeGreaterThan(50);
    r.setConnected('p2', false); idle(r, 1);
    expect(w.timer).toBeLessThanOrEqual(3);
    idle(r, 70); expect(w.phase).toBe('active');
    w.end(); idle(r, 20);
    expect(w.timer).toBeGreaterThan(50);
  });

  it('Homes and Versus: everybody has their own waves and starts their own', () => {
    for (const mode of ['homes', 'competitive']) {
      const r = room(mode, 2);
      tap(r, 0); idle(r, 1);
      expect(r.waves.get('p0').timer).toBeLessThanOrEqual(3);
      expect(r.waves.get('p1').timer).toBeGreaterThan(50);
    }
  });

  it('modes without waves say no, and so does the list of requests to nonsense', () => {
    expect(tap(room('bomb', 2), 0).ok).toBe(false);
    expect(actionSchema.safeParse({ t: 'start', on: true }).success).toBe(true);
    for (const a of [{ t: 'start' }, { t: 'start', on: 1 }, { t: 'start', on: true, timer: 0 }]) expect(actionSchema.safeParse(a).success).toBe(false);
  });
});
