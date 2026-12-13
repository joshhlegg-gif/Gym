-- Nutrition diary v1. No production data or source data is included.
alter table public.daily_logs alter column calories_kcal type numeric;
alter table public.daily_logs alter column sodium_mg type numeric;
alter table public.daily_logs add column nutrition_itemized boolean not null default false;
revoke truncate on public.daily_logs from anon,authenticated;

create table public.nutrition_foods (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  name text not null check (length(trim(name)) > 0),
  brand text,
  food_state text,
  barcode text check (barcode is null or barcode ~ '^[0-9]{8,14}$'),
  source text not null default 'custom', source_id text, source_version text,
  basis_amount numeric not null check (basis_amount > 0 and basis_amount < 'Infinity'),
  basis_unit text not null check (basis_unit in ('g','mL','serving')),
  serving_description text,
  serving_amount numeric check (serving_amount > 0 and serving_amount < 'Infinity'),
  calories_kcal numeric check (calories_kcal >= 0 and calories_kcal < 'Infinity'),
  protein_g numeric check (protein_g >= 0 and protein_g < 'Infinity'),
  carbs_g numeric check (carbs_g >= 0 and carbs_g < 'Infinity'),
  fat_g numeric check (fat_g >= 0 and fat_g < 'Infinity'),
  sodium_mg numeric check (sodium_mg >= 0 and sodium_mg < 'Infinity'),
  archived boolean not null default false,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  unique (owner_id,id), unique (owner_id,barcode)
);
create table public.nutrition_recipes (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  name text not null check (length(trim(name)) > 0),
  batch_servings numeric not null check (batch_servings > 0 and batch_servings < 'Infinity'),
  archived boolean not null default false,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  unique (owner_id,id)
);
create table public.nutrition_recipe_ingredients (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  recipe_id uuid not null, food_id uuid not null,
  amount numeric not null check (amount > 0 and amount < 'Infinity'),
  unit text not null check (unit in ('g','mL','serving')),
  foreign key (owner_id,recipe_id) references public.nutrition_recipes(owner_id,id) on delete cascade,
  foreign key (owner_id,food_id) references public.nutrition_foods(owner_id,id) on delete restrict
);
create table public.nutrition_aliases (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  alias text not null check (length(trim(alias)) > 0),
  normalized_alias text generated always as (lower(regexp_replace(trim(alias),'\s+',' ','g'))) stored,
  food_id uuid, recipe_id uuid,
  default_amount numeric check (default_amount > 0 and default_amount < 'Infinity'),
  default_unit text check (default_unit in ('g','mL','serving')),
  check (num_nonnulls(food_id,recipe_id)=1),
  check ((default_amount is null) = (default_unit is null)),
  check (recipe_id is null or default_unit is null or default_unit='serving'),
  foreign key (owner_id,food_id) references public.nutrition_foods(owner_id,id) on delete cascade,
  foreign key (owner_id,recipe_id) references public.nutrition_recipes(owner_id,id) on delete cascade,
  unique (owner_id,normalized_alias)
);
create table public.nutrition_entries (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  date date not null,
  meal text not null check (meal in ('breakfast','lunch','dinner','snack')),
  food_id uuid, recipe_id uuid,
  name text not null check (length(trim(name)) > 0),
  amount numeric not null check (amount > 0 and amount < 'Infinity'),
  unit text not null check (unit in ('g','mL','serving')),
  calories_kcal numeric check (calories_kcal >= 0 and calories_kcal < 'Infinity'),
  protein_g numeric check (protein_g >= 0 and protein_g < 'Infinity'),
  carbs_g numeric check (carbs_g >= 0 and carbs_g < 'Infinity'),
  fat_g numeric check (fat_g >= 0 and fat_g < 'Infinity'),
  sodium_mg numeric check (sodium_mg >= 0 and sodium_mg < 'Infinity'),
  source text not null, source_snapshot jsonb not null default '{}',
  estimated boolean not null default false,
  request_id uuid not null, request_payload jsonb not null default '{}',
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  check (num_nonnulls(food_id,recipe_id)<=1),
  foreign key (owner_id,food_id) references public.nutrition_foods(owner_id,id) on delete restrict,
  foreign key (owner_id,recipe_id) references public.nutrition_recipes(owner_id,id) on delete restrict,
  unique (owner_id,request_id)
);
-- Keep successful request IDs after deletion so a delayed retry cannot restore food.
create table public.nutrition_requests (
  owner_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  request_id uuid not null, entry_id uuid not null, payload jsonb not null,
  primary key(owner_id,request_id)
);
alter table public.nutrition_requests enable row level security;
create policy owner_requests on public.nutrition_requests for all to authenticated using ((select auth.uid())=owner_id) with check ((select auth.uid())=owner_id);
revoke all on public.nutrition_requests from public,anon,authenticated;
grant select,insert on public.nutrition_requests to authenticated;
create function public.nutrition_remember_request() returns trigger language plpgsql security invoker set search_path='' as $$
begin
  if tg_op='INSERT' then
    insert into public.nutrition_requests(owner_id,request_id,entry_id,payload) values(new.owner_id,new.request_id,new.id,new.request_payload);
  elsif new.id is distinct from old.id or new.owner_id is distinct from old.owner_id or new.request_id is distinct from old.request_id or new.request_payload is distinct from old.request_payload then
    raise exception 'Entry identity and original request are immutable';
  end if;
  return new;
end $$;
create trigger nutrition_remember_request before insert or update on public.nutrition_entries for each row execute function public.nutrition_remember_request();
revoke all on function public.nutrition_remember_request() from public,anon;
grant execute on function public.nutrition_remember_request() to authenticated;

create index nutrition_entries_owner_date on public.nutrition_entries(owner_id,date);
create index nutrition_ingredients_recipe on public.nutrition_recipe_ingredients(owner_id,recipe_id);

do $$ declare t text; begin
  foreach t in array array['nutrition_foods','nutrition_recipes','nutrition_recipe_ingredients','nutrition_aliases','nutrition_entries'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('create policy owner_access on public.%I for all to authenticated using ((select auth.uid())=owner_id) with check ((select auth.uid())=owner_id)',t);
    execute format('revoke all on public.%I from anon, public, authenticated',t);
    execute format('grant select,insert,update,delete on public.%I to authenticated',t);
  end loop;
end $$;

-- All diary mutations serialize per owner, including direct external writes.
-- A separate BEFORE trigger locks before the modifying statement's row trigger.
create function public.nutrition_lock() returns trigger language plpgsql security invoker set search_path='' as $$
begin
  if auth.uid() is null then raise exception 'Authentication required'; end if;
  perform pg_advisory_xact_lock(hashtextextended(auth.uid()::text,8202));
  return null;
end $$;
create trigger nutrition_entry_lock before insert or update or delete on public.nutrition_entries
for each statement execute function public.nutrition_lock();

create function public.nutrition_sync_day(p_date date) returns void language plpgsql security invoker set search_path='' as $$
declare d public.daily_logs; begin
  insert into public.daily_logs(owner_id,date) values(auth.uid(),p_date) on conflict(owner_id,date) do nothing;
  select * into d from public.daily_logs where owner_id=auth.uid() and date=p_date for update;
  if not d.nutrition_itemized and num_nonnulls(d.calories_kcal,d.protein_g,d.carbs_g,d.fat_g,d.sodium_mg)>0 then
    raise exception 'This date has existing totals. Explicitly switch it to itemized logging first.';
  end if;
  update public.daily_logs set nutrition_itemized=true,
    calories_kcal=s.kcal, protein_g=s.protein, carbs_g=s.carbs, fat_g=s.fat, sodium_mg=s.sodium,
    updated_at=now()
  from (select
    case when count(*)=count(calories_kcal) then sum(calories_kcal) end kcal,
    case when count(*)=count(protein_g) then sum(protein_g) end protein,
    case when count(*)=count(carbs_g) then sum(carbs_g) end carbs,
    case when count(*)=count(fat_g) then sum(fat_g) end fat,
    case when count(*)=count(sodium_mg) then sum(sodium_mg) end sodium
    from public.nutrition_entries where owner_id=auth.uid() and date=p_date) s
  where owner_id=auth.uid() and date=p_date;
end $$;
create function public.nutrition_entry_sync() returns trigger language plpgsql security invoker set search_path='' as $$
begin
  if tg_op <> 'INSERT' then perform public.nutrition_sync_day(old.date); end if;
  if tg_op <> 'DELETE' then perform public.nutrition_sync_day(new.date); end if;
  return null;
end $$;
create trigger nutrition_entry_totals after insert or update or delete on public.nutrition_entries
for each row execute function public.nutrition_entry_sync();

-- Explicit conversion preserves all unrelated daily fields and status/intent.
create function public.nutrition_convert_day(p_date date) returns void language plpgsql security invoker set search_path='' as $$
begin
  if auth.uid() is null then raise exception 'Authentication required'; end if;
  perform pg_advisory_xact_lock(hashtextextended(auth.uid()::text,8202));
  update public.daily_logs set nutrition_itemized=true where owner_id=auth.uid() and date=p_date;
  perform public.nutrition_sync_day(p_date);
end $$;

-- Deterministic, dimension-safe food scaling used by recipes and diary writes.
create function public.nutrition_food_portion(p_food uuid,p_amount numeric,p_unit text)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare f public.nutrition_foods; quantity numeric; begin
  select * into f from public.nutrition_foods where owner_id=auth.uid() and id=p_food and not archived;
  if not found then raise exception using errcode='22023',message='Saved food unavailable'; end if;
  if p_amount is null or p_amount<=0 or p_amount >= 'Infinity'::numeric then raise exception 'Positive amount required'; end if;
  if p_unit=f.basis_unit then quantity=p_amount;
  elsif p_unit='serving' and f.serving_amount is not null then quantity=p_amount*f.serving_amount;
  else raise exception 'Unit incompatible with label basis'; end if;
  return jsonb_build_object('name',f.name,'calories_kcal',f.calories_kcal*quantity/f.basis_amount,'protein_g',f.protein_g*quantity/f.basis_amount,
    'carbs_g',f.carbs_g*quantity/f.basis_amount,'fat_g',f.fat_g*quantity/f.basis_amount,'sodium_mg',f.sodium_mg*quantity/f.basis_amount,
    'source',f.source,'food',to_jsonb(f),'amount',p_amount,'unit',p_unit);
end $$;

revoke all on function public.nutrition_lock(), public.nutrition_entry_sync(), public.nutrition_sync_day(date), public.nutrition_convert_day(date), public.nutrition_food_portion(uuid,numeric,text) from public,anon;
grant execute on function public.nutrition_lock(), public.nutrition_entry_sync(), public.nutrition_sync_day(date), public.nutrition_convert_day(date), public.nutrition_food_portion(uuid,numeric,text) to authenticated;
create function public.nutrition_recipe_portion(p_recipe uuid,p_amount numeric)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare r public.nutrition_recipes; result jsonb; begin
  select * into r from public.nutrition_recipes where owner_id=auth.uid() and id=p_recipe and not archived;
  if not found then raise exception using errcode='22023',message='Saved recipe unavailable'; end if;
  if p_amount is null or p_amount<=0 or p_amount>='Infinity'::numeric then raise exception 'Positive servings required'; end if;
  select jsonb_build_object('name',r.name,'source','recipe','recipe_id',r.id,'batch_servings',r.batch_servings,
    'ingredients',jsonb_agg(n),
    'calories_kcal',case when count(*)=count(n->>'calories_kcal') then sum((n->>'calories_kcal')::numeric)*p_amount/r.batch_servings end,
    'protein_g',case when count(*)=count(n->>'protein_g') then sum((n->>'protein_g')::numeric)*p_amount/r.batch_servings end,
    'carbs_g',case when count(*)=count(n->>'carbs_g') then sum((n->>'carbs_g')::numeric)*p_amount/r.batch_servings end,
    'fat_g',case when count(*)=count(n->>'fat_g') then sum((n->>'fat_g')::numeric)*p_amount/r.batch_servings end,
    'sodium_mg',case when count(*)=count(n->>'sodium_mg') then sum((n->>'sodium_mg')::numeric)*p_amount/r.batch_servings end)
  into result from (select public.nutrition_food_portion(food_id,amount,unit) n from public.nutrition_recipe_ingredients where owner_id=auth.uid() and recipe_id=p_recipe) parts;
  if result->'ingredients'='null'::jsonb then raise exception 'Recipe needs ingredients'; end if;
  return result;
end $$;

create function public.nutrition_save_recipe(p_id uuid,p_name text,p_servings numeric,p_ingredients jsonb)
returns uuid language plpgsql security invoker set search_path='' as $$
declare rid uuid; ingredient jsonb; begin
  if auth.uid() is null then raise exception 'Authentication required'; end if;
  perform pg_advisory_xact_lock(hashtextextended(auth.uid()::text,8202));
  if jsonb_typeof(p_ingredients) is distinct from 'array' or jsonb_array_length(p_ingredients)=0 then raise exception 'Recipe needs ingredients'; end if;
  if p_id is null then
    insert into public.nutrition_recipes(name,batch_servings) values(p_name,p_servings) returning id into rid;
  else
    update public.nutrition_recipes set name=p_name,batch_servings=p_servings,updated_at=now() where id=p_id and owner_id=auth.uid() returning id into rid;
    if rid is null then raise exception 'Recipe unavailable'; end if;
    delete from public.nutrition_recipe_ingredients where recipe_id=rid and owner_id=auth.uid();
  end if;
  for ingredient in select value from jsonb_array_elements(p_ingredients) loop
    perform public.nutrition_food_portion((ingredient->>'food_id')::uuid,(ingredient->>'amount')::numeric,ingredient->>'unit');
    insert into public.nutrition_recipe_ingredients(recipe_id,food_id,amount,unit)
    values(rid,(ingredient->>'food_id')::uuid,(ingredient->>'amount')::numeric,ingredient->>'unit');
  end loop;
  return rid;
end $$;

create function public.nutrition_item_snapshot(item jsonb) returns jsonb language plpgsql security invoker set search_path='' as $$
begin
  if num_nonnulls(item->>'food_id',item->>'recipe_id')>1 then raise exception 'Choose food or recipe'; end if;
  if item->>'food_id' is not null then
    return public.nutrition_food_portion((item->>'food_id')::uuid,(item->>'amount')::numeric,item->>'unit');
  elsif item->>'recipe_id' is not null then
    if item->>'unit' is distinct from 'serving' then raise exception 'Recipe uses servings'; end if;
    return public.nutrition_recipe_portion((item->>'recipe_id')::uuid,(item->>'amount')::numeric);
  end if;
  if item->>'name' is null then raise exception 'Manual entry needs a name'; end if;
  return item || jsonb_build_object('source','manual estimate');
end $$;

create function public.nutrition_log_items(p_items jsonb) returns setof public.nutrition_entries
language plpgsql security invoker set search_path='' as $$
declare item jsonb; original jsonb; nutrients jsonb; prior public.nutrition_entries; receipt public.nutrition_requests; begin
  if auth.uid() is null then raise exception 'Authentication required'; end if;
  if jsonb_typeof(p_items) is distinct from 'array' or jsonb_array_length(p_items)=0 or jsonb_array_length(p_items)>100 then raise exception 'Supply 1–100 items'; end if;
  if (select count(distinct value->>'request_id') from jsonb_array_elements(p_items)) <> jsonb_array_length(p_items) then
    raise exception 'Each item needs a distinct request UUID';
  end if;
  perform pg_advisory_xact_lock(hashtextextended(auth.uid()::text,8202));
  for item in select value from jsonb_array_elements(p_items) loop
    original=item;
    select * into receipt from public.nutrition_requests where owner_id=auth.uid() and request_id=(item->>'request_id')::uuid;
    if found then
      if receipt.payload is distinct from original then raise exception 'Request ID already used for a different item'; end if;
      select * into prior from public.nutrition_entries where owner_id=auth.uid() and id=receipt.entry_id;
      if not found then raise exception 'This request was already saved and its entry was deleted. Use a new request ID for new consumption.'; end if;
      return next prior; continue;
    end if;
    if item->>'alias' is not null then
      item=(item - 'food_id' - 'recipe_id' - 'amount' - 'unit') || public.nutrition_resolve_alias(item->>'alias',(item->>'amount')::numeric,item->>'unit',coalesce((item->>'multiplier')::numeric,1));
    end if;
    nutrients=public.nutrition_item_snapshot(item);
    insert into public.nutrition_entries(owner_id,date,meal,food_id,recipe_id,name,amount,unit,calories_kcal,protein_g,carbs_g,fat_g,sodium_mg,source,source_snapshot,estimated,request_id,request_payload)
    values(auth.uid(),(item->>'date')::date,item->>'meal',(item->>'food_id')::uuid,(item->>'recipe_id')::uuid,nutrients->>'name',(item->>'amount')::numeric,item->>'unit',
      (nutrients->>'calories_kcal')::numeric,(nutrients->>'protein_g')::numeric,(nutrients->>'carbs_g')::numeric,(nutrients->>'fat_g')::numeric,
      (nutrients->>'sodium_mg')::numeric,nutrients->>'source',nutrients,coalesce((item->>'estimated')::boolean,false) or num_nonnulls(item->>'food_id',item->>'recipe_id')=0,(item->>'request_id')::uuid,original)
    returning * into prior;
    return next prior;
  end loop;
end $$;

-- Corrections scale the recorded snapshot, even after the saved source changes.
create function public.nutrition_edit_entry(p_id uuid,p_date date,p_meal text,p_amount numeric)
returns void language plpgsql security invoker set search_path='' as $$
declare e public.nutrition_entries; begin
  if auth.uid() is null then raise exception 'Authentication required'; end if;
  perform pg_advisory_xact_lock(hashtextextended(auth.uid()::text,8202));
  select * into e from public.nutrition_entries where owner_id=auth.uid() and id=p_id for update;
  if not found then raise exception using errcode='22023',message='Diary entry unavailable'; end if;
  if p_amount is null or p_amount<=0 or p_amount>='Infinity'::numeric then raise exception 'Positive amount required'; end if;
  update public.nutrition_entries set date=p_date,meal=p_meal,amount=p_amount,
    calories_kcal=e.calories_kcal*p_amount/e.amount,protein_g=e.protein_g*p_amount/e.amount,carbs_g=e.carbs_g*p_amount/e.amount,
    fat_g=e.fat_g*p_amount/e.amount,sodium_mg=e.sodium_mg*p_amount/e.amount,updated_at=now() where id=p_id and owner_id=auth.uid();
end $$;
revoke all on function public.nutrition_recipe_portion(uuid,numeric),public.nutrition_save_recipe(uuid,text,numeric,jsonb),public.nutrition_item_snapshot(jsonb),public.nutrition_edit_entry(uuid,date,text,numeric) from public,anon;
grant execute on function public.nutrition_recipe_portion(uuid,numeric),public.nutrition_save_recipe(uuid,text,numeric,jsonb),public.nutrition_item_snapshot(jsonb),public.nutrition_edit_entry(uuid,date,text,numeric) to authenticated;

-- Daily aggregates stay authoritative even when existing weight/import code writes a day.
create function public.nutrition_guard_daily() returns trigger language plpgsql security invoker set search_path='' as $$
begin
  if tg_op='UPDATE' and old.nutrition_itemized then
    if new.owner_id is distinct from old.owner_id or new.date is distinct from old.date then
      raise exception 'Move diary entries instead of moving an itemized daily log';
    end if;
    new.nutrition_itemized=true;
  end if;
  if new.nutrition_itemized then
    select
      case when count(*)=count(calories_kcal) then sum(calories_kcal) end,
      case when count(*)=count(protein_g) then sum(protein_g) end,
      case when count(*)=count(carbs_g) then sum(carbs_g) end,
      case when count(*)=count(fat_g) then sum(fat_g) end,
      case when count(*)=count(sodium_mg) then sum(sodium_mg) end
    into new.calories_kcal,new.protein_g,new.carbs_g,new.fat_g,new.sodium_mg
    from public.nutrition_entries where owner_id=new.owner_id and date=new.date;
  end if;
  return new;
end $$;
create trigger nutrition_daily_lock before insert or update or delete on public.daily_logs
for each statement execute function public.nutrition_lock();
create trigger nutrition_daily_guard before insert or update on public.daily_logs
for each row execute function public.nutrition_guard_daily();
-- A day with entries cannot disappear while its diary remains.
create function public.nutrition_guard_daily_delete() returns trigger language plpgsql security invoker set search_path='' as $$
begin
  if exists(select 1 from public.nutrition_entries where owner_id=old.owner_id and date=old.date) then
    raise exception 'Delete diary entries before deleting this day';
  end if;
  return old;
end $$;
create trigger nutrition_daily_delete before delete on public.daily_logs for each row execute function public.nutrition_guard_daily_delete();

do $$ declare t text; begin
  foreach t in array array['nutrition_foods','nutrition_recipes','nutrition_recipe_ingredients','nutrition_aliases'] loop
    execute format('create trigger nutrition_owner_lock before insert or update or delete on public.%I for each statement execute function public.nutrition_lock()',t);
  end loop;
end $$;
create function public.nutrition_validate_ingredient() returns trigger language plpgsql security invoker set search_path='' as $$
begin
  perform public.nutrition_food_portion(new.food_id,new.amount,new.unit);
  return new;
end $$;
create trigger nutrition_ingredient_units before insert or update on public.nutrition_recipe_ingredients for each row execute function public.nutrition_validate_ingredient();

create function public.nutrition_resolve_alias(p_alias text,p_amount numeric default null,p_unit text default null,p_multiplier numeric default 1)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare a public.nutrition_aliases; amount numeric; unit text; begin
  select * into a from public.nutrition_aliases where owner_id=auth.uid() and normalized_alias=lower(regexp_replace(trim(p_alias),'\s+',' ','g'));
  if not found then raise exception using errcode='22023',message='Personal alias unavailable'; end if;
  if (p_amount is null) <> (p_unit is null) then raise exception 'Supply both amount and unit'; end if;
  if p_multiplier is null or p_multiplier<=0 or p_multiplier>='Infinity'::numeric then raise exception 'Positive portion count required'; end if;
  amount=coalesce(p_amount,a.default_amount)*p_multiplier;
  unit=coalesce(p_unit,a.default_unit);
  if amount is null then raise exception 'Alias needs an explicit portion'; end if;
  if a.food_id is not null then perform public.nutrition_food_portion(a.food_id,amount,unit);
  elsif unit is distinct from 'serving' then raise exception 'Recipe uses servings';
  else perform public.nutrition_recipe_portion(a.recipe_id,amount); end if;
  return jsonb_strip_nulls(jsonb_build_object('food_id',a.food_id,'recipe_id',a.recipe_id,'amount',amount,'unit',unit));
end $$;
create function public.nutrition_validate_alias() returns trigger language plpgsql security invoker set search_path='' as $$
begin
  if new.default_amount is not null then
    if new.food_id is not null then perform public.nutrition_food_portion(new.food_id,new.default_amount,new.default_unit);
    else perform public.nutrition_recipe_portion(new.recipe_id,new.default_amount); end if;
  end if;
  return new;
end $$;
create trigger nutrition_alias_units before insert or update on public.nutrition_aliases for each row execute function public.nutrition_validate_alias();

-- Repeating uses the recorded snapshot, including a recipe's historical ingredients.
create function public.nutrition_repeat_entry(p_id uuid,p_date date,p_meal text,p_request_id uuid)
returns public.nutrition_entries language plpgsql security invoker set search_path='' as $$
declare e public.nutrition_entries; result public.nutrition_entries; receipt public.nutrition_requests; payload jsonb; begin
  if auth.uid() is null then raise exception 'Authentication required'; end if;
  perform pg_advisory_xact_lock(hashtextextended(auth.uid()::text,8202));
  payload=jsonb_build_object('repeat_entry_id',p_id,'date',p_date,'meal',p_meal);
  select * into receipt from public.nutrition_requests where owner_id=auth.uid() and request_id=p_request_id;
  if found then
    if receipt.payload is distinct from payload then raise exception 'Request ID already used for a different item'; end if;
    select * into result from public.nutrition_entries where owner_id=auth.uid() and id=receipt.entry_id;
  if not found then raise exception using errcode='22023',message='This request was saved and its entry was deleted'; end if;
    return result;
  end if;
  select * into e from public.nutrition_entries where owner_id=auth.uid() and id=p_id;
  if not found then raise exception using errcode='22023',message='Diary entry unavailable'; end if;
  insert into public.nutrition_entries(owner_id,date,meal,food_id,recipe_id,name,amount,unit,calories_kcal,protein_g,carbs_g,fat_g,sodium_mg,source,source_snapshot,estimated,request_id,request_payload)
  values(auth.uid(),p_date,p_meal,e.food_id,e.recipe_id,e.name,e.amount,e.unit,e.calories_kcal,e.protein_g,e.carbs_g,e.fat_g,e.sodium_mg,e.source,e.source_snapshot,e.estimated,p_request_id,payload)
  returning * into result;
  return result;
end $$;
revoke all on function public.nutrition_log_items(jsonb), public.nutrition_guard_daily(),public.nutrition_guard_daily_delete(), public.nutrition_validate_ingredient(),public.nutrition_resolve_alias(text,numeric,text,numeric),public.nutrition_validate_alias(),public.nutrition_repeat_entry(uuid,date,text,uuid) from public,anon;
grant execute on function public.nutrition_log_items(jsonb), public.nutrition_guard_daily(),public.nutrition_guard_daily_delete(), public.nutrition_validate_ingredient(),public.nutrition_resolve_alias(text,numeric,text,numeric),public.nutrition_validate_alias(),public.nutrition_repeat_entry(uuid,date,text,uuid) to authenticated;
-- One private owner. Serialize request budgets across server instances.
create table public.nutrition_lookup_limits (
  owner_id uuid primary key default auth.uid() references auth.users(id) on delete cascade,
  product_after timestamptz not null default '-infinity',
  search_after timestamptz not null default '-infinity'
);
alter table public.nutrition_lookup_limits enable row level security;
create policy owner_access on public.nutrition_lookup_limits for all to authenticated using ((select auth.uid())=owner_id) with check ((select auth.uid())=owner_id);
revoke all on public.nutrition_lookup_limits from public,anon,authenticated;
grant select,insert,update on public.nutrition_lookup_limits to authenticated;
create function public.nutrition_lookup_allowed(p_kind text) returns boolean language plpgsql security invoker set search_path='' as $$
declare limits public.nutrition_lookup_limits; begin
  if auth.uid() is null then raise exception 'Authentication required'; end if;
  if p_kind not in ('product','search') or p_kind is null then raise exception 'Invalid lookup kind'; end if;
  insert into public.nutrition_lookup_limits(owner_id) values(auth.uid()) on conflict do nothing;
  select * into strict limits from public.nutrition_lookup_limits where owner_id=auth.uid() for update;
  if p_kind='product' then
    if limits.product_after>clock_timestamp() then return false; end if;
    update public.nutrition_lookup_limits set product_after=clock_timestamp()+interval '5 seconds' where owner_id=auth.uid();
  else
    if limits.search_after>clock_timestamp() then return false; end if;
    update public.nutrition_lookup_limits set search_after=clock_timestamp()+interval '7 seconds' where owner_id=auth.uid();
  end if;
  return true;
end $$;
revoke all on function public.nutrition_lookup_allowed(text) from public,anon;
grant execute on function public.nutrition_lookup_allowed(text) to authenticated;

-- Manual estimates can be explicitly corrected without changing a saved food.
create function public.nutrition_correct_estimate(p_id uuid,p_values jsonb) returns void language plpgsql security invoker set search_path='' as $$
declare e public.nutrition_entries; begin
  if auth.uid() is null then raise exception 'Authentication required'; end if;
  perform pg_advisory_xact_lock(hashtextextended(auth.uid()::text,8202));
  select * into e from public.nutrition_entries where owner_id=auth.uid() and id=p_id for update;
  if not found then raise exception using errcode='22023',message='Diary entry unavailable'; end if;
  if e.food_id is not null or e.recipe_id is not null then raise exception 'Use a portion correction for saved foods and recipes'; end if;
  update public.nutrition_entries set name=p_values->>'name',
    calories_kcal=(p_values->>'calories_kcal')::numeric,protein_g=(p_values->>'protein_g')::numeric,
    carbs_g=(p_values->>'carbs_g')::numeric,fat_g=(p_values->>'fat_g')::numeric,sodium_mg=(p_values->>'sodium_mg')::numeric,
    source_snapshot=p_values || jsonb_build_object('amount',amount,'unit',unit,'source','manual estimate'),updated_at=now()
  where owner_id=auth.uid() and id=p_id;
end $$;
revoke all on function public.nutrition_correct_estimate(uuid,jsonb) from public,anon;
grant execute on function public.nutrition_correct_estimate(uuid,jsonb) to authenticated;
