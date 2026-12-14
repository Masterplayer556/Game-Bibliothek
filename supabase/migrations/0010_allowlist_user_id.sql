-- Game Bibliothek – allow list bound to the account, not only to the e-mail address
--
-- The shared Supabase project confirms e-mail addresses automatically (mailer_autoconfirm), so an address
-- proves nothing: whoever registers an address first gets an account with it. As long as the allow list
-- only compared the e-mail, an address put on the list before its account existed (or after the old
-- account was deleted) could be taken by a stranger, who then had full access.
-- Now every entry names the account (user_id). Entries without one allow nobody.
--
-- Adding a user from now on (the account must exist first):
--   insert into game_bibliothek_private.allowed_emails (email, user_id)
--   select email, id from auth.users where lower(email) = lower('you@example.com');

alter table game_bibliothek_private.allowed_emails
  add column if not exists user_id uuid unique references auth.users (id) on delete cascade;

-- Bind the existing entries to the account that already has the address.
update game_bibliothek_private.allowed_emails e
   set user_id = u.id
  from auth.users u
 where e.user_id is null
   and lower(u.email) = lower(e.email);

create or replace function game_bibliothek_private.is_allowed_user()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from game_bibliothek_private.allowed_emails e
    where e.user_id = (select auth.uid())
  );
$$;

-- For the Edge Functions: is this account allowed? Only the service role may ask.
create or replace function game_bibliothek.is_allowed_user_id(candidate uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from game_bibliothek_private.allowed_emails e where e.user_id = candidate);
$$;
revoke all on function game_bibliothek.is_allowed_user_id(uuid) from public, anon, authenticated;
grant execute on function game_bibliothek.is_allowed_user_id(uuid) to service_role;

-- For the sync script: the accounts on the list. Replaces guessing the user from the project's user list,
-- which broke as soon as another app's user registered in the shared project.
create or replace function game_bibliothek.allowed_user_ids()
returns setof uuid
language sql
stable
security definer
set search_path = ''
as $$
  select e.user_id from game_bibliothek_private.allowed_emails e where e.user_id is not null order by e.user_id;
$$;
revoke all on function game_bibliothek.allowed_user_ids() from public, anon, authenticated;
grant execute on function game_bibliothek.allowed_user_ids() to service_role;
