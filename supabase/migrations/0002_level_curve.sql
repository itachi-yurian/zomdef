-- Slower profile levels: level = 1 + floor(sqrt(xp / 350)) (was xp / 100).
-- Must match levelForXp in shared/gameConfig/cosmetics.js. The game server also keeps the stored
-- level column in step after every match, so this migration only makes the database agree on its own.
create or replace function public.level_for_xp(p_xp integer) returns integer
language sql immutable as $$ select 1 + floor(sqrt(greatest(p_xp, 0) / 350.0))::integer $$;

update public.player_progression set level = public.level_for_xp(xp);
