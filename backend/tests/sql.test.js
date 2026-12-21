import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { PGlite } from '@electric-sql/pglite';
import { readFileSync } from 'node:fs';

/**
 * Runs the real migration against an in-process Postgres (PGlite) with a stub of Supabase's
 * `auth` schema, roles and default privileges, then exercises triggers, RLS and the reward RPC.
 * NOTE: this proves the SQL and policies behave as written; it is not a run against hosted Supabase.
 */
let db;
const U1 = '11111111-1111-1111-1111-111111111111';
const U2 = '22222222-2222-2222-2222-222222222222';
const U3 = '33333333-3333-3333-3333-333333333333';

const asUser = async (uid, fn) => {
  await db.exec(`set role authenticated; select set_config('request.jwt.claim.sub', '${uid}', false);`);
  try { return await fn(); } finally { await db.exec('reset role;'); }
};
const asService = async (fn) => { await db.exec('set role service_role;'); try { return await fn(); } finally { await db.exec('reset role;'); } };
const rejects = async (p) => { try { await p; } catch (e) { return String(e.message); } return null; };

const rpc = (u, key, o = {}) => db.query(
  'select public.apply_match_result($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14) as r',
  [u, key, o.mode ?? 'coop', o.wave ?? 5, o.dur ?? 300, o.won ?? false, o.place ?? 0, o.kills ?? 10, o.deaths ?? 1, o.built ?? 4, o.gathered ?? 50, o.revives ?? 0, o.boss ?? 0, o.xp ?? 150],
).then((r) => r.rows[0].r);

beforeAll(async () => {
  db = new PGlite();
  await db.exec(`
    create role anon nologin; create role authenticated nologin; create role service_role nologin bypassrls;
    create schema auth;
    create table auth.users (id uuid primary key, raw_user_meta_data jsonb default '{}'::jsonb);
    create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
    grant usage on schema auth, public to anon, authenticated, service_role;
    alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
    alter default privileges in schema public grant all on functions to anon, authenticated, service_role;
    alter default privileges in schema public grant all on sequences to anon, authenticated, service_role;
  `);
  await db.exec(readFileSync(new URL('../../supabase/migrations/0001_init.sql', import.meta.url), 'utf8'));
  for (const f of ['0002_level_curve.sql', '0003_ranked.sql', '0004_clans.sql', '0005_clan_week_shop.sql']) await db.exec(readFileSync(new URL(`../../supabase/migrations/${f}`, import.meta.url), 'utf8'));
  await db.exec(`
    insert into auth.users (id, raw_user_meta_data) values
      ('${U1}', '{"username":"Alice"}'), ('${U2}', '{"username":"Bobby"}'), ('${U3}', '{"username":"x"}');
  `);
});
afterAll(async () => { await db?.close(); });

describe('migration + triggers', () => {
  it('creates a profile, stats and progression row for every new auth user', async () => {
    const r = await db.query('select p.username, s.matches_played, g.level, g.coins from profiles p join player_stats s on s.user_id = p.id join player_progression g on g.user_id = p.id order by p.username');
    expect(r.rows.map((x) => x.username)).toContain('Alice');
    expect(r.rows.find((x) => x.username === 'Alice')).toMatchObject({ matches_played: 0, level: 1, coins: 0 });
  });
  it('falls back to a generated username when the requested one is invalid or taken', async () => {
    const r = await db.query('select username from profiles where id = $1', [U3]);
    expect(r.rows[0].username).toMatch(/^player_[0-9a-f]{6}$/);
  });
  it('enforces constraints: username shape, friend self-reference, non-negative stats', async () => {
    expect(await rejects(db.query("update profiles set username = 'a' where id = $1", [U1]))).toMatch(/check|violates/i);
    expect(await rejects(db.query('insert into friends (user_id, friend_id) values ($1, $1)', [U1]))).toMatch(/check|violates/i);
    expect(await rejects(db.query('update player_stats set kills = -1 where user_id = $1', [U1]))).toMatch(/check|violates/i);
  });
});

describe('apply_match_result (service role only)', () => {
  it('is not callable by signed-in users or anonymous visitors', async () => {
    const e1 = await asUser(U1, () => rejects(rpc(U1, 'm-forged', { xp: 5000 })));
    expect(e1).toMatch(/permission denied/i);
    await db.exec('set role anon;');
    const e2 = await rejects(rpc(U1, 'm-forged2'));
    await db.exec('reset role;');
    expect(e2).toMatch(/permission denied/i);
  });

  it('applies stats, xp, coins, level and unlocks cosmetics; replays are ignored', async () => {
    const r = await asService(() => rpc(U1, 'm1', { wave: 6, kills: 20, xp: 1400, won: true, mode: 'competitive', place: 1 }));
    expect(r).toMatchObject({ applied: true, xp: 1400, level: 3, leveled_up: true });
    const again = await asService(() => rpc(U1, 'm1', { wave: 6, kills: 20, xp: 1400 }));
    expect(again.applied).toBe(false);
    const s = (await db.query('select * from player_stats where user_id = $1', [U1])).rows[0];
    expect(s).toMatchObject({ matches_played: 1, wins: 1, kills: 20, highest_wave: 6 });
    const g = (await db.query('select * from player_progression where user_id = $1', [U1])).rows[0];
    expect(g).toMatchObject({ xp: 1400, level: 3 });
    expect(g.coins).toBeGreaterThan(0);
    const cos = (await db.query('select cosmetic_id from player_cosmetics where user_id = $1 order by 1', [U1])).rows.map((x) => x.cosmetic_id);
    expect(cos).toEqual(['color_mint', 'color_sky']); // level 3 unlocks: levels 1 and 3 only
  });

  it('caps xp per match and never lowers the best wave', async () => {
    const r = await asService(() => rpc(U1, 'm2', { wave: 2, xp: 999999 }));
    expect(r.xp).toBe(5000);
    const s = (await db.query('select highest_wave from player_stats where user_id = $1', [U1])).rows[0];
    expect(s.highest_wave).toBe(6);
  });
});

describe('row level security', () => {
  it("users read only their own progression/history and can't write rewards", async () => {
    const rows = await asUser(U2, async () => (await db.query('select user_id from player_progression')).rows);
    expect(rows.map((r) => r.user_id)).toEqual([U2]);
    const hist = await asUser(U2, async () => (await db.query('select * from match_history')).rows);
    expect(hist).toHaveLength(0);
    const e1 = await asUser(U2, () => rejects(db.query('update player_progression set coins = 99999 where user_id = $1', [U2])));
    expect(e1).toMatch(/permission denied/i);
    const e2 = await asUser(U2, () => rejects(db.query("insert into match_history (match_key, user_id, mode, wave, duration_sec, won) values ('x', $1, 'coop', 1, 1, true)", [U2])));
    expect(e2).toMatch(/permission denied/i);
    const e3 = await asUser(U2, () => rejects(db.query('insert into player_inventory (user_id, item_id, qty) values ($1, $2, 5)', [U2, 'gold_bar'])));
    expect(e3).toMatch(/permission denied/i);
  });

  it('profiles: anyone signed in can read; you can rename only yourself', async () => {
    const n = await asUser(U2, async () => (await db.query('select count(*)::int as n from profiles')).rows[0].n);
    expect(n).toBeGreaterThanOrEqual(3);
    await asUser(U2, () => db.query("update profiles set username = 'BobbyNew' where id = $1", [U2]));
    const other = await asUser(U2, async () => (await db.query("update profiles set username = 'Hacked' where id = $1 returning id", [U1])).rows);
    expect(other).toHaveLength(0); // RLS filters the row: nothing changed
    expect((await db.query('select username from profiles where id = $1', [U1])).rows[0].username).toBe('Alice');
  });

  it('friends: request as yourself, only the receiver accepts, both can remove', async () => {
    expect(await asUser(U1, () => rejects(db.query("insert into friends (user_id, friend_id) values ($1, $2)", [U2, U1])))).toMatch(/row-level security/i); // can't send as someone else
    await asUser(U1, () => db.query("insert into friends (user_id, friend_id) values ($1, $2)", [U1, U2]));
    const selfAccept = await asUser(U1, async () => (await db.query("update friends set status = 'accepted' where user_id = $1 and friend_id = $2 returning 1", [U1, U2])).rows);
    expect(selfAccept).toHaveLength(0); // the requester cannot accept their own request
    const acc = await asUser(U2, async () => (await db.query("update friends set status = 'accepted' where user_id = $1 and friend_id = $2 returning 1", [U1, U2])).rows);
    expect(acc).toHaveLength(1);
    const seenByStranger = await asUser(U3, async () => (await db.query('select * from friends')).rows);
    expect(seenByStranger).toHaveLength(0);
    const del = await asUser(U1, async () => (await db.query('delete from friends where friend_id = $1 returning 1', [U2])).rows);
    expect(del).toHaveLength(1);
  });

  it('cosmetics: owners may only toggle equipped; the leaderboard exposes aggregates only', async () => {
    const e = await asUser(U1, () => rejects(db.query("update player_cosmetics set cosmetic_id = 'color_gold' where user_id = $1", [U1])));
    expect(e).toMatch(/permission denied/i);
    await asUser(U1, () => db.query("update player_cosmetics set equipped = true where user_id = $1 and cosmetic_id = 'color_sky'", [U1]));
    const lb = await asUser(U2, async () => (await db.query('select * from leaderboard order by kills desc')).rows);
    expect(lb[0]).toMatchObject({ username: 'Alice', kills: 20 + 10 });
    expect(Object.keys(lb[0]).sort()).toEqual(['highest_wave', 'kills', 'level', 'matches_played', 'rank_points', 'username', 'wins']);
  });
});

describe('ranked (service role only)', () => {
  const rank = (u, key, d) => db.query('select public.apply_rank($1,$2,$3) as rp', [u, key, d]).then((r) => r.rows[0].rp);
  it('moves rank points once per match, never below zero, and players cannot call it', async () => {
    expect(await asUser(U1, () => rejects(rank(U1, 'r1', 50)))).toMatch(/permission denied/i);
    expect(await asService(() => rank(U1, 'r1', 40))).toBe(40);
    expect(await asService(() => rank(U1, 'r1', 40))).toBe(40); // same match: not applied twice
    expect(await asService(() => rank(U1, 'r2', -90))).toBe(0);
    const g = (await db.query('select rank_points, ranked_played from player_progression where user_id = $1', [U1])).rows[0];
    expect(g).toEqual({ rank_points: 0, ranked_played: 2 });
    expect(await asUser(U1, () => rejects(db.query('update player_progression set rank_points = 9999 where user_id = $1', [U1])))).toMatch(/permission denied|row-level/i);
  });
});

describe('clans (service role only)', () => {
  const call = (fn, ...a) => db.query(`select public.${fn}(${a.map((_, i) => `$${i + 1}`).join(',')}) as r`, a).then((r) => r.rows[0].r);
  it('create, join, one clan each, owner hand-over and the last one out closes it', async () => {
    expect(await asUser(U1, () => rejects(call('create_clan', U1, 'Night Crew', 'nc')))).toMatch(/permission denied/i);
    await asService(() => call('create_clan', U1, 'Night Crew', 'nc'));
    expect(await asService(() => rejects(call('create_clan', U1, 'Other', 'OT')))).toMatch(/already_in_clan/);
    expect(await asService(() => rejects(call('create_clan', U2, 'night crew', 'XX')))).toMatch(/name_taken/);
    expect(await asService(() => rejects(call('join_clan', U2, 'ZZZ')))).toMatch(/clan_not_found/);
    await asService(() => call('join_clan', U2, 'NC'));
    const board = await asUser(U2, () => db.query('select * from clan_leaderboard'));
    expect(board.rows[0]).toMatchObject({ tag: 'NC', members: 2 });
    expect(await asUser(U2, () => rejects(db.query("update clans set tag = 'HAX'")))).toMatch(/permission denied/i);
    await asService(() => call('leave_clan', U1));
    expect((await db.query('select owner_id from clans')).rows[0].owner_id).toBe(U2);
    await asService(() => call('leave_clan', U2));
    expect((await db.query('select count(*)::int as n from clans')).rows[0].n).toBe(0);
  });
});

describe('coin shop and clan week (0005)', () => {
  const call = (fn, ...a) => db.query(`select public.${fn}(${a.map((_, i) => `$${i + 1}`).join(',')}) as r`, a).then((r) => r.rows[0].r);
  it('buy_item: service role only, needs the coins, one of each', async () => {
    await db.query('update player_progression set coins = 300 where user_id = $1', [U1]);
    expect(await asUser(U1, () => rejects(call('buy_item', U1, 'party_hat', 0)))).toMatch(/permission denied/i);
    expect(await asService(() => call('buy_item', U1, 'party_hat', 150))).toBe(150);
    expect(await asService(() => rejects(call('buy_item', U1, 'party_hat', 150)))).toMatch(/already_owned/);
    expect(await asService(() => rejects(call('buy_item', U1, 'wizard_hat', 600)))).toMatch(/not_enough_coins/);
    expect((await db.query('select coins from player_progression where user_id = $1', [U1])).rows[0].coins).toBe(150);
    expect((await db.query('select item_id from player_inventory where user_id = $1', [U1])).rows.map((r) => r.item_id)).toEqual(['party_hat']);
  });
  it('clan_weekly sums xp members earned since joining, this week and last', async () => {
    await asService(() => call('create_clan', U1, 'Week Crew', 'WK'));
    await db.query("insert into match_history (match_key, user_id, mode, wave, duration_sec, won, xp_earned, finished_at) values ('wk1', $1, 'coop', 3, 60, false, 400, now()), ('wk0', $1, 'coop', 3, 60, false, 999, now() - interval '30 days')", [U1]);
    const rows = (await asUser(U2, () => db.query("select tag, xp from clan_weekly where tag = 'WK'"))).rows;
    expect(rows).toEqual([{ tag: 'WK', xp: 400 }]);
  });
});
