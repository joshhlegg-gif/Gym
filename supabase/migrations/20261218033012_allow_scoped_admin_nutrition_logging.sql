create or replace function public.nutrition_actor_id() returns uuid language plpgsql stable security invoker set search_path to '' as $$
begin
  if auth.uid() is not null then return auth.uid(); end if;
  if current_user='postgres' and session_user='postgres' then
    return nullif(current_setting('gym.nutrition_admin_owner',true),'')::uuid;
  end if;
  return null;
end $$;
revoke all on function public.nutrition_actor_id() from public,anon;
grant execute on function public.nutrition_actor_id() to authenticated,service_role,postgres;
CREATE OR REPLACE FUNCTION public.nutrition_food_portion(p_food uuid, p_amount numeric, p_unit text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare f public.nutrition_foods; quantity numeric; begin
  select * into f from public.nutrition_foods where owner_id=public.nutrition_actor_id() and id=p_food and not archived;
  if not found then raise exception using errcode='22023',message='Saved food unavailable'; end if;
  if p_amount is null or p_amount<=0 or p_amount >= 'Infinity'::numeric then raise exception 'Positive amount required'; end if;
  if p_unit=f.basis_unit then quantity=p_amount;
  elsif p_unit='serving' and f.serving_amount is not null then quantity=p_amount*f.serving_amount;
  else raise exception 'Unit incompatible with label basis'; end if;
  return jsonb_build_object('name',f.name,'calories_kcal',f.calories_kcal*quantity/f.basis_amount,'protein_g',f.protein_g*quantity/f.basis_amount,
    'carbs_g',f.carbs_g*quantity/f.basis_amount,'fat_g',f.fat_g*quantity/f.basis_amount,'sodium_mg',f.sodium_mg*quantity/f.basis_amount,
    'source',f.source,'food',to_jsonb(f),'amount',p_amount,'unit',p_unit);
end $function$
;
CREATE OR REPLACE FUNCTION public.nutrition_lock()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
begin
  if public.nutrition_actor_id() is null then raise exception 'Authentication required'; end if;
  perform pg_advisory_xact_lock(hashtextextended(public.nutrition_actor_id()::text,8202));
  return null;
end $function$
;
CREATE OR REPLACE FUNCTION public.nutrition_log_items(p_items jsonb)
 RETURNS SETOF nutrition_entries
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare item jsonb; original jsonb; nutrients jsonb; prior public.nutrition_entries; receipt public.nutrition_requests; begin
  if public.nutrition_actor_id() is null then raise exception 'Authentication required'; end if;
  if jsonb_typeof(p_items) is distinct from 'array' or jsonb_array_length(p_items)=0 or jsonb_array_length(p_items)>100 then raise exception 'Supply 1–100 items'; end if;
  if (select count(distinct value->>'request_id') from jsonb_array_elements(p_items)) <> jsonb_array_length(p_items) then
    raise exception 'Each item needs a distinct request UUID';
  end if;
  perform pg_advisory_xact_lock(hashtextextended(public.nutrition_actor_id()::text,8202));
  for item in select value from jsonb_array_elements(p_items) loop
    original=item;
    select * into receipt from public.nutrition_requests where owner_id=public.nutrition_actor_id() and request_id=(item->>'request_id')::uuid;
    if found then
      if receipt.payload is distinct from original then raise exception 'Request ID already used for a different item'; end if;
      select * into prior from public.nutrition_entries where owner_id=public.nutrition_actor_id() and id=receipt.entry_id;
      if not found then raise exception 'This request was already saved and its entry was deleted. Use a new request ID for new consumption.'; end if;
      return next prior; continue;
    end if;
    if item->>'alias' is not null then
      item=(item - 'food_id' - 'recipe_id' - 'amount' - 'unit') || public.nutrition_resolve_alias(item->>'alias',(item->>'amount')::numeric,item->>'unit',coalesce((item->>'multiplier')::numeric,1));
    end if;
    nutrients=public.nutrition_item_snapshot(item);
    insert into public.nutrition_entries(owner_id,date,meal,food_id,recipe_id,name,amount,unit,calories_kcal,protein_g,carbs_g,fat_g,sodium_mg,source,source_snapshot,estimated,request_id,request_payload)
    values(public.nutrition_actor_id(),(item->>'date')::date,item->>'meal',(item->>'food_id')::uuid,(item->>'recipe_id')::uuid,nutrients->>'name',(item->>'amount')::numeric,item->>'unit',
      (nutrients->>'calories_kcal')::numeric,(nutrients->>'protein_g')::numeric,(nutrients->>'carbs_g')::numeric,(nutrients->>'fat_g')::numeric,
      (nutrients->>'sodium_mg')::numeric,nutrients->>'source',nutrients,coalesce((item->>'estimated')::boolean,false) or num_nonnulls(item->>'food_id',item->>'recipe_id')=0,(item->>'request_id')::uuid,original)
    returning * into prior;
    return next prior;
  end loop;
end $function$
;
CREATE OR REPLACE FUNCTION public.nutrition_recipe_portion(p_recipe uuid, p_amount numeric)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare r public.nutrition_recipes; result jsonb; begin
  select * into r from public.nutrition_recipes where owner_id=public.nutrition_actor_id() and id=p_recipe and not archived;
  if not found then raise exception using errcode='22023',message='Saved recipe unavailable'; end if;
  if p_amount is null or p_amount<=0 or p_amount>='Infinity'::numeric then raise exception 'Positive servings required'; end if;
  select jsonb_build_object('name',r.name,'source','recipe','recipe_id',r.id,'batch_servings',r.batch_servings,
    'ingredients',jsonb_agg(n),
    'calories_kcal',case when count(*)=count(n->>'calories_kcal') then sum((n->>'calories_kcal')::numeric)*p_amount/r.batch_servings end,
    'protein_g',case when count(*)=count(n->>'protein_g') then sum((n->>'protein_g')::numeric)*p_amount/r.batch_servings end,
    'carbs_g',case when count(*)=count(n->>'carbs_g') then sum((n->>'carbs_g')::numeric)*p_amount/r.batch_servings end,
    'fat_g',case when count(*)=count(n->>'fat_g') then sum((n->>'fat_g')::numeric)*p_amount/r.batch_servings end,
    'sodium_mg',case when count(*)=count(n->>'sodium_mg') then sum((n->>'sodium_mg')::numeric)*p_amount/r.batch_servings end)
  into result from (select public.nutrition_food_portion(food_id,amount,unit) n from public.nutrition_recipe_ingredients where owner_id=public.nutrition_actor_id() and recipe_id=p_recipe) parts;
  if result->'ingredients'='null'::jsonb then raise exception 'Recipe needs ingredients'; end if;
  return result;
end $function$
;
CREATE OR REPLACE FUNCTION public.nutrition_resolve_alias(p_alias text, p_amount numeric DEFAULT NULL::numeric, p_unit text DEFAULT NULL::text, p_multiplier numeric DEFAULT 1)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare a public.nutrition_aliases; amount numeric; unit text; begin
  select * into a from public.nutrition_aliases where owner_id=public.nutrition_actor_id() and normalized_alias=lower(regexp_replace(trim(p_alias),'\s+',' ','g'));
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
end $function$
;
CREATE OR REPLACE FUNCTION public.nutrition_sync_day(p_date date)
 RETURNS void
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare d public.daily_logs; begin
  insert into public.daily_logs(owner_id,date) values(public.nutrition_actor_id(),p_date) on conflict(owner_id,date) do nothing;
  select * into d from public.daily_logs where owner_id=public.nutrition_actor_id() and date=p_date for update;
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
    from public.nutrition_entries where owner_id=public.nutrition_actor_id() and date=p_date) s
  where owner_id=public.nutrition_actor_id() and date=p_date;
end $function$
;
create or replace function public.nutrition_admin_log_items(p_owner uuid,p_items jsonb)
returns setof public.nutrition_entries language plpgsql security invoker set search_path to '' as $$
declare previous_scope text;
begin
  if current_user <> 'postgres' or session_user <> 'postgres' or auth.uid() is not null then
    raise exception 'Administrative database connection required';
  end if;
  if p_owner is null or not exists(select 1 from auth.users where id=p_owner) then
    raise exception 'Valid owner required';
  end if;
  previous_scope := current_setting('gym.nutrition_admin_owner',true);
  perform set_config('gym.nutrition_admin_owner',p_owner::text,true);
  return query select * from public.nutrition_log_items(p_items);
  perform set_config('gym.nutrition_admin_owner',coalesce(previous_scope,''),true);
end $$;
revoke all on function public.nutrition_admin_log_items(uuid,jsonb) from public,anon,authenticated,service_role;
grant execute on function public.nutrition_admin_log_items(uuid,jsonb) to postgres;
