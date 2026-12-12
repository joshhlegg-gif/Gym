create role anon;
create role authenticated;
create schema auth;
create table auth.users(id uuid primary key);
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
grant usage on schema auth to authenticated,anon;
grant execute on function auth.uid() to authenticated,anon;
create type public.tracking_status as enum ('tracked','partial','untracked');
create type public.logging_intent as enum ('attempted','not_attempted','excused');
create table public.daily_logs (
 id uuid primary key default gen_random_uuid(), owner_id uuid not null references auth.users(id), date date not null,
 weight_kg numeric, calories_kcal integer, protein_g numeric, carbs_g numeric, fat_g numeric, sodium_mg integer,
 steps integer, notes text, tags text[] default '{}', tracking_status public.tracking_status not null default 'untracked',
 logging_intent public.logging_intent, updated_at timestamptz default now(), unique(owner_id,date)
);
alter table public.daily_logs enable row level security;
create policy owner_access on public.daily_logs for all to authenticated using (owner_id=auth.uid()) with check(owner_id=auth.uid());
grant select,insert,update,delete on public.daily_logs to authenticated;

-- Emulate Supabase default table grants so least-privilege regressions are caught.
alter default privileges in schema public grant all on tables to authenticated,anon;
