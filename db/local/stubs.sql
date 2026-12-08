-- =====================================================================
-- LOCAL DEVELOPMENT ONLY — Supabase-compatible stubs
-- Not part of supabase/migrations. Applied before 0001_init.sql when
-- running a plain Postgres 16 locally so that the schema, the views and
-- the RLS policies can be exercised exactly as they run on Supabase.
-- =====================================================================

-- Supabase's roles. `authenticated` is the role PostgREST switches to for
-- a logged-in user; the app sets it explicitly (SET LOCAL ROLE authenticated)
-- plus the JWT claims below, so auth.uid() resolves like it does in Supabase.
do $$
begin
  if not exists (select 1 from pg_roles where rolname = 'anon') then create role anon nologin; end if;
  if not exists (select 1 from pg_roles where rolname = 'authenticated') then create role authenticated nologin; end if;
  if not exists (select 1 from pg_roles where rolname = 'service_role') then create role service_role nologin bypassrls; end if;
end $$;

create schema if not exists auth;

create table if not exists auth.users (
  id         uuid primary key,
  phone      text unique,
  email      text,
  created_at timestamptz not null default now()
);

-- auth.uid() reads the same claim PostgREST sets on every request.
create or replace function auth.uid() returns uuid
language sql stable as $$
  select nullif(coalesce(
    (nullif(current_setting('request.jwt.claims', true), '')::jsonb) ->> 'sub',
    nullif(current_setting('request.jwt.claim.sub', true), '')
  ), '')::uuid
$$;

create or replace function auth.role() returns text
language sql stable as $$
  select coalesce(
    (nullif(current_setting('request.jwt.claims', true), '')::jsonb) ->> 'role',
    nullif(current_setting('request.jwt.claim.role', true), ''),
    'anon')
$$;

grant usage on schema auth to anon, authenticated, service_role;
grant select on auth.users to service_role;

-- Supabase's default privileges on the public schema.
grant usage on schema public to anon, authenticated, service_role;
alter default privileges in schema public grant all on tables    to anon, authenticated, service_role;
alter default privileges in schema public grant all on sequences to anon, authenticated, service_role;
alter default privileges in schema public grant all on functions to anon, authenticated, service_role;

-- Local-only password table for the dev auth adapter (never created on Supabase:
-- it lives outside supabase/migrations). Passwords are bcrypt hashes.
create table if not exists public.local_users (
  id            uuid primary key references auth.users(id) on delete cascade,
  password_hash text not null,
  created_at    timestamptz not null default now()
);
revoke all on public.local_users from anon, authenticated;
