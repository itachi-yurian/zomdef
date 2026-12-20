-- Ranked play: rank points per player, changed only by the game server after a ranked match.
alter table public.player_progression add column if not exists rank_points integer not null default 0 check (rank_points >= 0);
alter table public.player_progression add column if not exists ranked_played integer not null default 0 check (ranked_played >= 0);

-- One row per (player, ranked match): makes applying a result idempotent.
create table if not exists public.rank_results (
  user_id uuid not null references public.profiles (id) on delete cascade,
  match_key text not null check (char_length(match_key) between 1 and 100),
  delta integer not null,
  rp_after integer not null,
  created_at timestamptz not null default now(),
  primary key (user_id, match_key)
);
alter table public.rank_results enable row level security;
drop policy if exists "own rank results" on public.rank_results;
create policy "own rank results" on public.rank_results for select to authenticated using (user_id = auth.uid());

create or replace function public.apply_rank(p_user uuid, p_match_key text, p_delta integer) returns integer
language plpgsql security definer set search_path = public as $$
declare v_rp integer;
begin
  if exists (select 1 from public.rank_results where user_id = p_user and match_key = p_match_key) then
    select rank_points into v_rp from public.player_progression where user_id = p_user;
    return v_rp;
  end if;
  update public.player_progression
     set rank_points = greatest(0, rank_points + greatest(-100, least(100, p_delta))), ranked_played = ranked_played + 1
   where user_id = p_user
   returning rank_points into v_rp;
  if v_rp is null then raise exception 'no progression row'; end if;
  insert into public.rank_results (user_id, match_key, delta, rp_after) values (p_user, p_match_key, p_delta, v_rp);
  return v_rp;
end $$;
revoke execute on function public.apply_rank(uuid, text, integer) from public, anon, authenticated;
grant execute on function public.apply_rank(uuid, text, integer) to service_role;

drop view if exists public.leaderboard;
create view public.leaderboard with (security_invoker = false) as
  select p.username, s.kills, s.wins, s.highest_wave, s.matches_played, g.level, g.rank_points
  from public.player_stats s
  join public.profiles p on p.id = s.user_id
  join public.player_progression g on g.user_id = s.user_id;
grant select on public.leaderboard to authenticated, anon;
