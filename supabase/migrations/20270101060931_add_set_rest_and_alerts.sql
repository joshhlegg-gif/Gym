alter table public.workout_sets add column rest_seconds integer check (rest_seconds is null or rest_seconds between 0 and 3600);
comment on column public.workout_sets.rest_seconds is 'Rest started after this set. Carried into the next session''s pre-filled set.';

-- The app creates this key pair itself the first time alerts are turned on.
create table public.push_keys (
  owner_id uuid primary key default auth.uid() references auth.users(id) on delete cascade,
  public_key text not null,
  private_key text not null
);
create table public.push_subscriptions (
  endpoint text primary key check (endpoint like 'https://%'),
  owner_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  p256dh text not null,
  auth text not null,
  created_at timestamptz not null default now()
);
create index push_subscriptions_owner on public.push_subscriptions(owner_id);
-- The one rest period currently running. A newer token replaces it, so an older alert is never sent.
create table public.rest_alerts (
  owner_id uuid primary key default auth.uid() references auth.users(id) on delete cascade,
  token uuid not null,
  ends_at timestamptz not null
);
do $$ declare t text; begin
  foreach t in array array['push_keys','push_subscriptions','rest_alerts'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('create policy owner_access on public.%I for all to authenticated using ((select auth.uid())=owner_id) with check ((select auth.uid())=owner_id)', t);
    execute format('revoke all on public.%I from public, anon, authenticated', t);
    execute format('grant select, insert, update, delete on public.%I to authenticated', t);
  end loop;
end $$;
