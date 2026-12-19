import { describe, it, expect } from 'vitest';
import { SupabaseRepo } from '../src/services/SupabaseRepo.js';

/** Contract checks against a fake client: argument mapping only (not a live Supabase project). */
describe('SupabaseRepo (fake client)', () => {
  it('sends rewards through the apply_match_result RPC with server-side values', async () => {
    const calls = [];
    const client = { rpc: async (fn, args) => { calls.push([fn, args]); return { data: { applied: true }, error: null }; } };
    const repo = new SupabaseRepo({ client });
    const r = await repo.applyMatchResult('u1', 'k1', { mode: 'coop', wave: 4, duration: 90, won: false, place: 2, kills: 7, deaths: 1, built: 2, gathered: 30, revives: 0, bossKills: 0, xp: 120 });
    expect(r).toEqual({ applied: true });
    expect(calls[0][0]).toBe('apply_match_result');
    expect(calls[0][1]).toMatchObject({ p_user: 'u1', p_match_key: 'k1', p_wave: 4, p_kills: 7, p_xp: 120, p_place: 2 });
  });
  it('surfaces database errors instead of swallowing them', async () => {
    const repo = new SupabaseRepo({ client: { rpc: async () => ({ data: null, error: { message: 'permission denied' } }) } });
    await expect(repo.applyMatchResult('u', 'k', { mode: 'coop', wave: 1, duration: 1, won: false, kills: 0, deaths: 0, built: 0, gathered: 0, revives: 0, bossKills: 0, xp: 0 })).rejects.toThrow(/permission denied/);
  });
  it('rejects an invalid access token', async () => {
    const repo = new SupabaseRepo({ client: { auth: { getUser: async () => ({ data: null, error: { message: 'bad jwt' } }) } } });
    await expect(repo.verifyAccessToken('x')).rejects.toThrow('invalid_token');
  });
});
