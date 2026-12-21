-- Weekly clan race: xp earned by each clan's members this week and last week (weeks start Monday UTC).
-- Only matches played after a member joined count. Last week's winner is the "champion clan".
drop view if exists public.clan_weekly;
create view public.clan_weekly with (security_invoker = false) as
  select c.name, c.tag,
         (date_trunc('week', h.finished_at at time zone 'utc'))::date as week_start,
         coalesce(sum(h.xp_earned), 0)::integer as xp
  from public.clans c
  join public.clan_members m on m.clan_id = c.id
  join public.match_history h on h.user_id = m.user_id and h.finished_at >= m.joined_at
  where h.finished_at >= date_trunc('week', now() at time zone 'utc') - interval '7 days'
  group by c.id, c.name, c.tag, week_start;
grant select on public.clan_weekly to authenticated, anon;

-- Coin shop: looks bought with coins are kept in player_inventory (qty 1). Prices come from the
-- game server's catalogue; only the server (service role) can call this.
create or replace function public.buy_item(p_user uuid, p_item text, p_price integer) returns integer
language plpgsql security definer set search_path = public as $$
declare v_left integer;
begin
  if p_price < 0 then raise exception 'bad_price'; end if;
  if exists (select 1 from public.player_inventory where user_id = p_user and item_id = p_item and qty > 0) then raise exception 'already_owned'; end if;
  update public.player_progression set coins = coins - p_price where user_id = p_user and coins >= p_price returning coins into v_left;
  if v_left is null then raise exception 'not_enough_coins'; end if;
  insert into public.player_inventory (user_id, item_id, qty) values (p_user, p_item, 1)
    on conflict (user_id, item_id) do update set qty = 1;
  return v_left;
end $$;
revoke execute on function public.buy_item(uuid, text, integer) from public, anon, authenticated;
grant execute on function public.buy_item(uuid, text, integer) to service_role;
