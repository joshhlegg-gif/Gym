-- Test-only approximation of the pre-existing tables, never a production migration.
create type public.tracking_status as enum ('tracked','partial','untracked');
create type public.weight_source as enum ('manual','shortcut');
create table public.profiles (
 id uuid primary key references auth.users(id) on delete cascade,
 email text not null, height_cm numeric, week_starts_on smallint not null default 0,
 time_zone text not null default 'Australia/Melbourne', created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create table public.daily_logs (
 id uuid primary key default gen_random_uuid(), owner_id uuid not null references public.profiles(id), date date not null,
 weight_kg numeric,weight_time timestamptz,weight_source public.weight_source,
 calories_kcal integer, protein_g numeric, carbs_g numeric, fat_g numeric, sodium_mg integer,
 steps integer, notes text, tags text[] not null default '{}', tracking_status public.tracking_status not null default 'untracked',
 created_at timestamptz not null default now(),updated_at timestamptz not null default now()
);
alter table public.profiles enable row level security;
alter table public.daily_logs enable row level security;
create policy owner_access on public.profiles for all to authenticated using (id=auth.uid()) with check(id=auth.uid());
create policy owner_access on public.daily_logs for all to authenticated using (owner_id=auth.uid()) with check(owner_id=auth.uid());
grant select,insert,update,delete on public.profiles,public.daily_logs to authenticated;
