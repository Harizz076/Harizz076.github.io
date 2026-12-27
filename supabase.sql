-- Guestbook for harizz076.github.io.
-- Paste all of this into the Supabase SQL Editor and press Run. Safe to re-run.

create table if not exists public.guestbook (
  id         bigint generated always as identity primary key,
  message    text not null
             check (char_length(message) <= 500 and message ~ '\S'),
  name       text
             check (char_length(name) between 1 and 60),
  approved   boolean not null default false,
  created_at timestamptz not null default now()
);

-- Optional and private: visitors can send an email address but never read one.
alter table public.guestbook add column if not exists email text
  check (char_length(email) between 3 and 254 and email ~ '^[^@\s]+@[^@\s]+$');

create index if not exists guestbook_created_at on public.guestbook (created_at desc);

-- Column permissions. Start from nothing, then allow only what the site needs.
-- Visitors use the "anon" role. "authenticated" gets nothing at all.
revoke all on public.guestbook from public, anon, authenticated;
grant usage on schema public to anon;
-- "email" and "approved" are left out of select on purpose.
grant select (message, name, created_at) on public.guestbook to anon;
grant insert (message, name, email) on public.guestbook to anon;

-- Row level security. No update or delete policy exists, so neither is possible.
alter table public.guestbook enable row level security;

drop policy if exists "Visitors read approved messages" on public.guestbook;
create policy "Visitors read approved messages" on public.guestbook
  for select to anon using (approved);

drop policy if exists "Visitors add unapproved messages" on public.guestbook;
create policy "Visitors add unapproved messages" on public.guestbook
  for insert to anon with check (not approved);

-- Spam limit: at most 5 new messages a minute, counted across all visitors.
-- "security definer" lets the count include messages that visitors can't see.
create or replace function public.guestbook_rate_limit()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  -- One insert at a time, so simultaneous requests can't slip past the count.
  perform pg_advisory_xact_lock(hashtext('guestbook_rate_limit'));
  if (select count(*) from public.guestbook
      where created_at > now() - interval '1 minute') >= 5 then
    raise exception 'Too many messages, try again in a minute'
      using errcode = 'PT429'; -- the API returns this as HTTP 429
  end if;
  return new;
end;
$$;

revoke all on function public.guestbook_rate_limit() from public, anon, authenticated;

drop trigger if exists guestbook_rate_limit on public.guestbook;
create trigger guestbook_rate_limit
  before insert on public.guestbook
  for each row execute function public.guestbook_rate_limit();
