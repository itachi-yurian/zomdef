-- Zombie Defense: accounts, progression, friends, match history.
-- Writes that affect rewards (stats, xp, coins, unlocks, match history) are only possible through
-- apply_match_result(), which is executable by the service role (the game backend) alone.

create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  username text not null unique check (username ~ '^[A-Za-z0-9 _-]{2,16}$'),
  created_at timestamptz not null default now()
);

create table public.player_stats (
  user_id uuid primary key references public.profiles (id) on delete cascade,
  matches_played integer not null default 0 check (matches_played >= 0),
  wins integer not null default 0 check (wins >= 0),
  kills integer not null default 0 check (kills >= 0),
  deaths integer not null default 0 check (deaths >= 0),
  highest_wave integer not null default 0 check (highest_wave >= 0),
  buildings_built integer not null default 0 check (buildings_built >= 0),
  resources_gathered integer not null default 0 check (resources_gathered >= 0),
  revives integer not null default 0 check (revives >= 0),
  boss_kills integer not null default 0 check (boss_kills >= 0),
  play_seconds integer not null default 0 check (play_seconds >= 0)
);

create table public.player_progression (
  user_id uuid primary key references public.profiles (id) on delete cascade,
  xp integer not null default 0 check (xp >= 0),
  level integer not null default 1 check (level >= 1),
  coins integer not null default 0 check (coins >= 0)
);

create table public.player_inventory (
  user_id uuid not null references public.profiles (id) on delete cascade,
  item_id text not null check (item_id ~ '^[a-z_]{2,40}$'),
  qty integer not null default 0 check (qty >= 0),
  primary key (user_id, item_id)
);

-- Cosmetic catalogue: unlocked purely by account level (nothing here changes gameplay stats).
create table public.cosmetics (
  id text primary key check (id ~ '^[a-z_]{2,40}$'),
  name text not null,
  kind text not null check (kind in ('color', 'hair', 'trail')),
  unlock_level integer not null check (unlock_level >= 1),
  value text not null
);

create table public.player_cosmetics (
  user_id uuid not null references public.profiles (id) on delete cascade,
  cosmetic_id text not null references public.cosmetics (id) on delete cascade,
  unlocked_at timestamptz not null default now(),
  equipped boolean not null default false,
  primary key (user_id, cosmetic_id)
);

create table public.friends (
  user_id uuid not null references public.profiles (id) on delete cascade,
  friend_id uuid not null references public.profiles (id) on delete cascade,
  status text not null default 'pending' check (status in ('pending', 'accepted')),
  created_at timestamptz not null default now(),
  primary key (user_id, friend_id),
  check (user_id <> friend_id)
);
create index friends_friend_idx on public.friends (friend_id);

create table public.match_history (
  id bigint generated always as identity primary key,
  match_key text not null,
  user_id uuid not null references public.profiles (id) on delete cascade,
  mode text not null check (mode in ('coop', 'competitive')),
  wave integer not null check (wave >= 0),
  duration_sec integer not null check (duration_sec >= 0),
  won boolean not null,
  place integer check (place >= 1),
  kills integer not null default 0,
  deaths integer not null default 0,
  xp_earned integer not null default 0,
  coins_earned integer not null default 0,
  finished_at timestamptz not null default now(),
  unique (match_key, user_id) -- makes reward application idempotent
);
create index match_history_user_idx on public.match_history (user_id, finished_at desc);
create index player_stats_kills_idx on public.player_stats (kills desc);
create index player_stats_wave_idx on public.player_stats (highest_wave desc);

insert into public.cosmetics (id, name, kind, unlock_level, value) values
  ('color_sky', 'Sky Blue', 'color', 1, '#3ea6ff'),
  ('color_mint', 'Mint', 'color', 3, '#5fd6a2'),
  ('color_gold', 'Golden', 'color', 8, '#ffc233'),
  ('hair_punk', 'Punk Pink', 'hair', 5, '#ff6fae'),
  ('trail_dust', 'Dust Trail', 'trail', 10, '#d9c08a');

-- ---- helpers --------------------------------------------------------------------------------
create function public.level_for_xp(p_xp integer) returns integer
language sql immutable as $$ select 1 + floor(sqrt(greatest(p_xp, 0) / 100.0))::integer $$;

-- New auth user -> profile (+ empty stats/progression rows)
create function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  want text := coalesce(new.raw_user_meta_data ->> 'username', '');
begin
  if want !~ '^[A-Za-z0-9 _-]{2,16}$' or exists (select 1 from public.profiles where lower(username) = lower(want)) then
    want := 'player_' || substr(md5(new.id::text), 1, 6);
  end if;
  insert into public.profiles (id, username) values (new.id, want);
  insert into public.player_stats (user_id) values (new.id);
  insert into public.player_progression (user_id) values (new.id);
  return new;
end $$;

create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

-- ---- the only way rewards are written ---------------------------------------------------------
create function public.apply_match_result(
  p_user uuid, p_match_key text, p_mode text, p_wave integer, p_duration integer, p_won boolean, p_place integer,
  p_kills integer, p_deaths integer, p_built integer, p_gathered integer, p_revives integer, p_boss_kills integer, p_xp integer
) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_xp integer := least(greatest(p_xp, 0), 5000);                -- hard cap per match
  v_coins integer := least(greatest(p_wave, 0) * 5 + (case when p_won then 25 else 0 end) + p_kills / 4, 500);
  v_new_level integer;
  v_old_level integer;
  v_inserted integer;
begin
  insert into public.match_history (match_key, user_id, mode, wave, duration_sec, won, place, kills, deaths, xp_earned, coins_earned)
  values (p_match_key, p_user, p_mode, greatest(p_wave, 0), greatest(p_duration, 0), p_won, nullif(p_place, 0), greatest(p_kills, 0), greatest(p_deaths, 0), v_xp, v_coins)
  on conflict (match_key, user_id) do nothing;
  get diagnostics v_inserted = row_count;
  if v_inserted = 0 then return jsonb_build_object('applied', false); end if;

  update public.player_stats set
    matches_played = matches_played + 1,
    wins = wins + (case when p_won then 1 else 0 end),
    kills = kills + greatest(p_kills, 0),
    deaths = deaths + greatest(p_deaths, 0),
    highest_wave = greatest(highest_wave, greatest(p_wave, 0)),
    buildings_built = buildings_built + greatest(p_built, 0),
    resources_gathered = resources_gathered + greatest(p_gathered, 0),
    revives = revives + greatest(p_revives, 0),
    boss_kills = boss_kills + greatest(p_boss_kills, 0),
    play_seconds = play_seconds + greatest(p_duration, 0)
  where user_id = p_user;

  select level into v_old_level from public.player_progression where user_id = p_user;
  update public.player_progression
    set xp = xp + v_xp, coins = coins + v_coins, level = public.level_for_xp(xp + v_xp)
    where user_id = p_user
    returning level into v_new_level;

  insert into public.player_cosmetics (user_id, cosmetic_id)
    select p_user, c.id from public.cosmetics c where c.unlock_level <= v_new_level
    on conflict do nothing;

  return jsonb_build_object('applied', true, 'xp', v_xp, 'coins', v_coins, 'level', v_new_level, 'leveled_up', v_new_level > v_old_level);
end $$;

-- ---- leaderboard (public aggregates only) ---------------------------------------------------------
create view public.leaderboard with (security_invoker = false) as
  select p.username, s.kills, s.wins, s.highest_wave, s.matches_played, g.level
  from public.player_stats s
  join public.profiles p on p.id = s.user_id
  join public.player_progression g on g.user_id = s.user_id;

-- ---- row level security ------------------------------------------------------------------------------
alter table public.profiles enable row level security;
alter table public.player_stats enable row level security;
alter table public.player_progression enable row level security;
alter table public.player_inventory enable row level security;
alter table public.cosmetics enable row level security;
alter table public.player_cosmetics enable row level security;
alter table public.friends enable row level security;
alter table public.match_history enable row level security;

-- profiles: usernames are public to signed-in users; you may rename yourself, nothing else
create policy profiles_read on public.profiles for select to authenticated using (true);
create policy profiles_update_own on public.profiles for update to authenticated using (id = auth.uid()) with check (id = auth.uid());

-- stats / progression / inventory / history: read your own, never write from a client
create policy stats_read_own on public.player_stats for select to authenticated using (user_id = auth.uid());
create policy prog_read_own on public.player_progression for select to authenticated using (user_id = auth.uid());
create policy inv_read_own on public.player_inventory for select to authenticated using (user_id = auth.uid());
create policy hist_read_own on public.match_history for select to authenticated using (user_id = auth.uid());

-- cosmetics: catalogue is public; owners read their unlocks and may only toggle `equipped`
create policy cosmetics_read on public.cosmetics for select to authenticated, anon using (true);
create policy pc_read_own on public.player_cosmetics for select to authenticated using (user_id = auth.uid());
create policy pc_equip_own on public.player_cosmetics for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());

-- friends: send requests as yourself, the receiver accepts, either side may remove
create policy friends_read on public.friends for select to authenticated using (user_id = auth.uid() or friend_id = auth.uid());
create policy friends_request on public.friends for insert to authenticated with check (user_id = auth.uid() and status = 'pending');
create policy friends_accept on public.friends for update to authenticated using (friend_id = auth.uid()) with check (friend_id = auth.uid() and status = 'accepted');
create policy friends_remove on public.friends for delete to authenticated using (user_id = auth.uid() or friend_id = auth.uid());

-- column-level lock: clients can change only these columns
revoke all on public.player_stats, public.player_progression, public.player_inventory, public.match_history from anon, authenticated;
grant select on public.player_stats, public.player_progression, public.player_inventory, public.match_history to authenticated;
revoke update on public.profiles from authenticated; grant update (username) on public.profiles to authenticated;
revoke update on public.player_cosmetics from authenticated; grant update (equipped) on public.player_cosmetics to authenticated;
revoke update on public.friends from authenticated; grant update (status) on public.friends to authenticated;
grant select on public.leaderboard to authenticated, anon;

revoke execute on function public.apply_match_result(uuid, text, text, integer, integer, boolean, integer, integer, integer, integer, integer, integer, integer, integer) from public, anon, authenticated;
grant execute on function public.apply_match_result(uuid, text, text, integer, integer, boolean, integer, integer, integer, integer, integer, integer, integer, integer) to service_role;
