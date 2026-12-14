-- Game Bibliothek – «Spieltagebuch»: short notes with a date per game, shown in the Chronik
--
-- One row per entry. Own rows only, for the allowed account (as every table the app writes).
-- Deleting a game deletes its entries; merging two games moves them first (app and sync).

create table game_bibliothek.game_journal (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  game_id uuid not null references game_bibliothek.games (id) on delete cascade,
  -- a calendar day (Europe/Zurich)
  entry_date date not null,
  body text not null check (char_length(btrim(body)) between 1 and 2000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index game_journal_game_idx on game_bibliothek.game_journal (game_id);
create index game_journal_user_date_idx on game_bibliothek.game_journal (user_id, entry_date);

create trigger set_updated_at before update on game_bibliothek.game_journal
  for each row execute function game_bibliothek_private.set_updated_at();

alter table game_bibliothek.game_journal enable row level security;

create policy own_rows on game_bibliothek.game_journal for all to authenticated
  using (user_id = (select auth.uid()) and (select game_bibliothek_private.is_allowed_user()))
  with check (user_id = (select auth.uid()) and (select game_bibliothek_private.is_allowed_user()));

revoke all on game_bibliothek.game_journal from public, anon;
grant select, insert, update, delete on game_bibliothek.game_journal to authenticated;
grant all on game_bibliothek.game_journal to service_role;
