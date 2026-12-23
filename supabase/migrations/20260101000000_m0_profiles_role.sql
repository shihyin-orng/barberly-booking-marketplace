-- M0 Step 9: profiles stub carrying the account role (customer | shop | admin).
-- Course SQL (m0-landing-page.txt Step 9) plus one hardening tweak at the end:
-- users may update only their own non-role columns, so nobody can self-promote to admin.

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text,
  display_name text,
  role text not null default 'customer' check (role in ('customer','shop','admin')),
  bank_account_name   text,
  bank_account_number text,
  created_at timestamptz not null default now()
);

alter table public.profiles enable row level security;

create policy "profiles_select_own" on public.profiles
  for select using (auth.uid() = id);
create policy "profiles_update_own" on public.profiles
  for update using (auth.uid() = id);

create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, email, role)
  values (
    new.id,
    new.email,
    coalesce(nullif(new.raw_user_meta_data->>'role',''), 'customer')
  );
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- Backfill users who signed up before the trigger existed (fallback 'shop', per course).
insert into public.profiles (id, email, role)
select u.id, u.email, coalesce(nullif(u.raw_user_meta_data->>'role',''), 'shop')
from auth.users u
on conflict (id) do nothing;

-- Hardening: the browser can never write role / email; only these columns.
revoke insert, update, delete on public.profiles from anon, authenticated;
grant select on public.profiles to authenticated;
grant update (display_name, bank_account_name, bank_account_number) on public.profiles to authenticated;
revoke execute on function public.handle_new_user() from anon, authenticated, public;
revoke truncate, references, trigger on public.profiles from anon, authenticated;
revoke select on public.profiles from anon;
