-- Server only. Do not publish this table to Realtime: it includes private hands.
create table public.family_game_rooms (
  code text primary key check (code ~ '^[0-9]{6}$'),
  revision bigint not null,
  state jsonb not null,
  expires bigint not null
);
alter table public.family_game_rooms enable row level security;
revoke all on public.family_game_rooms from public, anon, authenticated;
grant select, insert, update, delete on public.family_game_rooms to service_role;
create index family_game_expiry on public.family_game_rooms (expires);
