set role authenticated;
select set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000001',false);
update daily_logs set calories_kcal=999999,weight_kg=81,nutrition_itemized=false where date='2026-02-02';
do $$ begin if not exists(select 1 from daily_logs where date='2026-02-02' and calories_kcal=150 and nutrition_itemized and weight_kg=81) then raise exception 'Aggregate guard failed'; end if; end $$;
insert into nutrition_aliases(alias,recipe_id,default_amount,default_unit) select ' Usual   coffee ',id,1,'serving' from nutrition_recipes;
select count(*) from nutrition_log_items('[{"alias":"usual coffee","multiplier":3,"date":"2026-04-01","meal":"breakfast","request_id":"30000000-0000-0000-0000-000000000004"}]');
do $$ begin if not exists(select 1 from nutrition_entries where date='2026-04-01' and calories_kcal=1200 and amount=3) then raise exception 'Alias multiplier failed'; end if; end $$;
insert into nutrition_foods(name,basis_amount,basis_unit,calories_kcal,protein_g,carbs_g,fat_g,sodium_mg,barcode) values('Synthetic milk',100,'mL',60,3,5,3,40,'0012345678905');
insert into nutrition_aliases(alias,food_id,default_amount,default_unit) select 'milk',id,250,'mL' from nutrition_foods where name='Synthetic milk';
select count(*) from nutrition_log_items('[{"alias":"milk","amount":750,"unit":"mL","date":"2026-04-01","meal":"breakfast","request_id":"30000000-0000-0000-0000-000000000005"}]');
do $$ begin
 if not exists(select 1 from nutrition_entries where name='Synthetic milk' and amount=750 and calories_kcal=450 and protein_g=22.5) then raise exception 'Volume override failed'; end if;
 begin
  perform count(*) from nutrition_log_items('[{"alias":"milk","amount":750,"unit":"g","date":"2026-04-01","meal":"breakfast","request_id":"30000000-0000-0000-0000-000000000006"}]');
  raise exception 'Incompatible units accepted';
 exception when raise_exception then if sqlerrm='Incompatible units accepted' then raise; end if; end;
end $$;
update nutrition_aliases set default_amount=500 where normalized_alias='milk';
do $$ begin if not exists(select 1 from nutrition_entries where name='Synthetic milk' and amount=750) then raise exception 'Alias changed history'; end if; end $$;
-- A second item failure rolls back the first item as well.
do $$ begin
 begin
  perform count(*) from nutrition_log_items('[{"name":"Atomic estimate","amount":1,"unit":"serving","date":"2026-05-01","meal":"dinner","calories_kcal":50,"request_id":"30000000-0000-0000-0000-000000000007"},{"name":"Invalid","amount":-1,"unit":"serving","date":"2026-05-01","meal":"dinner","request_id":"30000000-0000-0000-0000-000000000008"}]');
 exception when check_violation then null; end;
 if exists(select 1 from nutrition_entries where date='2026-05-01') then raise exception 'Atomic request partially saved'; end if;
end $$;
select set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000002',false);
do $$ begin
 begin
  insert into nutrition_recipe_ingredients(recipe_id,food_id,amount,unit) values('20000000-0000-0000-0000-000000000001','20000000-0000-0000-0000-000000000001',100,'g');
  raise exception 'Cross-owner ingredient accepted';
 exception when no_data_found or invalid_parameter_value or foreign_key_violation then null; end;
end $$;
reset role;
set role anon;
do $$ begin
 begin perform count(*) from nutrition_foods; raise exception 'Anonymous read accepted'; exception when insufficient_privilege then null; end;
 begin perform count(*) from nutrition_log_items('[]'); raise exception 'Anonymous RPC accepted'; exception when insufficient_privilege then null; end;
end $$;
reset role;

set role authenticated;
do $$ begin
 if has_table_privilege(current_user,'public.nutrition_requests','DELETE') then raise exception 'Request receipts are deletable'; end if;
 begin truncate public.nutrition_entries; raise exception 'Truncate privilege bypasses RLS'; exception when insufficient_privilege then null; end;
end $$;
reset role;
