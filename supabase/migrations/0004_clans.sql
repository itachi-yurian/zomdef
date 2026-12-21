-- Clans: a name, a short tag shown next to members' names, up to 20 members, one clan per player.
-- Only the game server (service role) changes clans, through the functions below; players can read.
create table if not exists public.clans (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 3 and 20 and name ~ '^[A-Za-z0-9 _-]+$'),
  tag text not null unique check (tag ~ '^[A-Z0-9]{2,4}$'),
  owner_id uuid not null references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now()
);
create unique index if not exists clans_name_lower on public.clans (lower(name));

create table if not exists public.clan_members (
  user_id uuid primary key references public.profiles (id) on delete cascade, -- one clan per player
  clan_id uuid not null references public.clans (id) on delete cascade,
  role text not null default 'member' check (role in ('owner', 'member')),
  joined_at timestamptz not null default now()
);
create index if not exists clan_members_clan on public.clan_members (clan_id);

alter table public.clans enable row level security;
alter table public.clan_members enable row level security;
drop policy if exists clans_read on public.clans;
create policy clans_read on public.clans for select to authenticated, anon using (true);
drop policy if exists clan_members_read on public.clan_members;
create policy clan_members_read on public.clan_members for select to authenticated, anon using (true);
revoke insert, update, delete on public.clans, public.clan_members from anon, authenticated;

create or replace function public.create_clan(p_user uuid, p_name text, p_tag text) returns uuid
language plpgsql security definer set search_path = public as $$
declare v_id uuid;
begin
  if exists (select 1 from public.clan_members where user_id = p_user) then raise exception 'already_in_clan'; end if;
  if exists (select 1 from public.clans where tag = upper(p_tag)) then raise exception 'tag_taken'; end if;
  if exists (select 1 from public.clans where lower(name) = lower(p_name)) then raise exception 'name_taken'; end if;
  insert into public.clans (name, tag, owner_id) values (p_name, upper(p_tag), p_user) returning id into v_id;
  insert into public.clan_members (user_id, clan_id, role) values (p_user, v_id, 'owner');
  return v_id;
end $$;

create or replace function public.join_clan(p_user uuid, p_tag text) returns uuid
language plpgsql security definer set search_path = public as $$
declare v_id uuid;
begin
  if exists (select 1 from public.clan_members where user_id = p_user) then raise exception 'already_in_clan'; end if;
  select id into v_id from public.clans where tag = upper(p_tag) for update;
  if v_id is null then raise exception 'clan_not_found'; end if;
  if (select count(*) from public.clan_members where clan_id = v_id) >= 20 then raise exception 'clan_full'; end if;
  insert into public.clan_members (user_id, clan_id) values (p_user, v_id);
  return v_id;
end $$;

-- Leaving: the owner hands the clan to the longest-standing member; the last one out closes it.
create or replace function public.leave_clan(p_user uuid) returns boolean
language plpgsql security definer set search_path = public as $$
declare v_clan uuid; v_role text; v_next uuid;
begin
  delete from public.clan_members where user_id = p_user returning clan_id, role into v_clan, v_role;
  if v_clan is null then return false; end if;
  select user_id into v_next from public.clan_members where clan_id = v_clan order by joined_at, user_id limit 1;
  if v_next is null then delete from public.clans where id = v_clan;
  elsif v_role = 'owner' then
    update public.clan_members set role = 'owner' where user_id = v_next;
    update public.clans set owner_id = v_next where id = v_clan;
  end if;
  return true;
end $$;

revoke execute on function public.create_clan(uuid, text, text), public.join_clan(uuid, text), public.leave_clan(uuid) from public, anon, authenticated;
grant execute on function public.create_clan(uuid, text, text), public.join_clan(uuid, text), public.leave_clan(uuid) to service_role;

drop view if exists public.clan_leaderboard;
create view public.clan_leaderboard with (security_invoker = false) as
  select c.name, c.tag, count(m.user_id)::integer as members,
         coalesce(max(s.highest_wave), 0)::integer as highest_wave,
         coalesce(sum(s.kills), 0)::integer as kills,
         coalesce(sum(s.wins), 0)::integer as wins
  from public.clans c
  join public.clan_members m on m.clan_id = c.id
  left join public.player_stats s on s.user_id = m.user_id
  group by c.id, c.name, c.tag;
grant select on public.clan_leaderboard to authenticated, anon;
