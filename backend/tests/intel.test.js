import { describe, it, expect } from 'vitest';
import { RULES, COMPASS, raidSize, isBossWave } from '@zd/shared';
import { makeRoom } from './gameplay.helpers.js';

const waveEv = (room) => room.events.filter((e) => e.k === 'wave').at(-1);

describe('next-wave intel (build phase)', () => {
  it('shows where the next horde comes from, and the horde really comes from there', () => {
    const room = makeRoom('coop', 1);
    const wm = room.waves.get('coop');
    wm.wave = RULES.hordeFirstWave - 1; // the build phase before a horde wave
    const info = wm.info();
    expect(info.hd).toHaveLength(3);
    expect(COMPASS[info.hd[2]]).toBeTypeOf('string');
    expect(wm.info().hd).toEqual(info.hd); // decided once, not re-rolled every tick
    wm.start();
    room.tick();
    const ev = waveEv(room);
    expect(ev.horde).toMatchObject({ x: info.hd[0], y: info.hd[1], dir: COMPASS[info.hd[2]] });
    expect(wm.info().hd).toBeUndefined(); // only during the build phase
  });

  it('announces raiders (direction and size) ahead of the wave', () => {
    const room = makeRoom('coop', 1);
    room.cfg.raidChance = 1;
    const wm = room.waves.get('coop');
    let w = room.cfg.raidFirstWave;
    while (isBossWave(w)) w++;
    wm.wave = w - 1;
    const info = wm.info();
    expect(info.rd).toEqual([expect.any(Number), expect.any(Number), expect.any(Number), raidSize(w)]);
    wm.start();
    room.tick();
    expect(waveEv(room).raid).toMatchObject({ n: raidSize(w), x: info.rd[0], y: info.rd[1], dir: COMPASS[info.rd[2]] });
  });

  it('quiet waves carry no intel', () => {
    const room = makeRoom('coop', 1);
    room.cfg.raidChance = 0;
    const wm = room.waves.get('coop');
    wm.wave = 0;
    const info = wm.info();
    expect(info.hd).toBeUndefined();
    expect(info.rd).toBeUndefined();
  });
});
