-- The player's IANA timezone (e.g. 'America/Toronto'), saved by the app from the browser on each
-- load. The submit-score function uses it to work out "today" for Shortcut posts.
alter table public.profiles add column if not exists timezone text check (char_length(timezone) <= 64);
