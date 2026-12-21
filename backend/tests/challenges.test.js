import { describe, it, expect } from 'vitest';
import { applyChallenges, challengeView, dailyChallenges, weeklyChallenges, normalizeChallenges, dayIndex, weekIndex, msToNextWeek } from '@zd/shared';
import { ProgressTokens } from '../src/auth/ProgressTokens.js';

const NOW = Date.UTC(2026, 11, 21, 12); // a Monday
const match = (o = {}) => ({ kills: 0, built: 0, gathered: 0, revives: 0, bossKills: 0, won: false, waves: 0, cleared: 0, ...o });

describe('daily and weekly challenges', () => {
  it('everyone gets the same three dailies and three weeklies, changing each day / week', () => {
    const d = dayIndex(NOW);
    expect(dailyChallenges(d).map((c) => c.id)).toEqual(dailyChallenges(d).map((c) => c.id));
    expect(new Set(dailyChallenges(d).map((c) => c.id)).size).toBe(3);
    expect(weeklyChallenges(weekIndex(NOW)).length).toBe(3);
    const days = new Set(Array.from({ length: 7 }, (_, i) => dailyChallenges(d + i).map((c) => c.id).join()));
    expect(days.size).toBeGreaterThan(1);
    expect(weekIndex(NOW)).toBe(weekIndex(NOW + 6 * 86400000)); // Monday .. Sunday
    expect(weekIndex(NOW - 13 * 3600000)).toBe(weekIndex(NOW) - 1); // Sunday night is last week
    expect(msToNextWeek(NOW)).toBe(7 * 86400000 - 12 * 3600000);
  });

  it('matches move them forward; finishing one pays its xp once', () => {
    let st = null, xp = 0, done = [];
    for (let i = 0; i < 40; i++) {
      const r = applyChallenges(st, 'coop', match({ kills: 200, built: 40, gathered: 600, revives: 3, bossKills: 1, waves: 10, cleared: 25 }), NOW);
      st = r.state; xp += r.xp; done.push(...r.done);
    }
    const v = challengeView(st, NOW);
    const all = [...v.daily, ...v.weekly].filter((c) => !c.id.endsWith('win') && c.id !== 'd_homes');
    expect(all.every((c) => c.done)).toBe(true);
    expect(new Set(done.map((d) => d.id)).size).toBe(done.length); // never paid twice
    expect(xp).toBe(done.reduce((a, d) => a + d.xp, 0));
  });

  it('progress resets with a new day', () => {
    const { state } = applyChallenges(null, 'coop', match({ kills: 5, built: 5, gathered: 5, revives: 1, waves: 1 }), NOW);
    expect(state.dp.some((n) => n > 0) || state.wp.some((n) => n > 0)).toBe(true);
    expect(normalizeChallenges(state, NOW + 86400000).dp).toEqual([0, 0, 0]);
  });

  it('the device keeps a signed copy that can not be edited or used as xp', () => {
    const t = new ProgressTokens('secret');
    const st = normalizeChallenges({ d: dayIndex(), w: weekIndex(), dp: [1, 2, 3], wp: [4, 5, 6] });
    const tok = t.signChallenges(st);
    expect(t.readChallenges(tok)).toEqual(st);
    const [body, sig] = tok.split('.');
    const forged = Buffer.from(JSON.stringify({ v: 'c1', d: st.d, w: st.w, dp: [999, 999, 999], wp: st.wp })).toString('base64url');
    expect(t.readChallenges(`${forged}.${sig}`)).toBe(null);
    expect(t.read(tok)).toBe(null);
    expect(t.readChallenges(t.sign(100, 3))).toBe(null);
    expect(body.length).toBeGreaterThan(0);
  });
});
