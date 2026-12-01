-- Today's card on Home: your leagues' games, plus any you add, minus any you hide.
-- Stored as changes rather than a full list so games from a league you join later still show up.
alter table public.profiles
  add column if not exists card_add text[] not null default '{}' check (cardinality(card_add) <= 32),
  add column if not exists card_hide text[] not null default '{}' check (cardinality(card_hide) <= 32);
