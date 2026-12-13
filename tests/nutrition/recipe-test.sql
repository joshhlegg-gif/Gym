\set ON_ERROR_STOP on
set role authenticated;
select set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000001',false);
update nutrition_foods set calories_kcal=1200,protein_g=100 where id='20000000-0000-0000-0000-000000000001';
select nutrition_save_recipe(null,'Synthetic batch',4,'[{"food_id":"20000000-0000-0000-0000-000000000001","amount":100,"unit":"g"}]') as recipe_id \gset
select count(*) from nutrition_log_items(jsonb_build_array(jsonb_build_object('recipe_id',:'recipe_id','date','2026-02-01','meal','dinner','amount',1.5,'unit','serving','request_id','30000000-0000-0000-0000-000000000002')));
do $$ begin if not exists(select 1 from nutrition_entries where calories_kcal=450 and protein_g=37.5) then raise exception 'Recipe calculation failed'; end if; end $$;
update nutrition_recipes set batch_servings=3;
do $$ begin if not exists(select 1 from nutrition_entries where calories_kcal=450 and protein_g=37.5) then raise exception 'Recipe history changed'; end if; end $$;
select nutrition_edit_entry(id,'2026-02-02','lunch',0.5) from nutrition_entries;
do $$ begin if not exists(select 1 from nutrition_entries where calories_kcal=150 and protein_g=12.5) then raise exception 'Snapshot correction failed'; end if; end $$;
insert into daily_logs(owner_id,date,calories_kcal,weight_kg,notes,logging_intent,tracking_status) values(auth.uid(),'2026-03-01',999,80,'Synthetic preserved note','excused','partial');
do $$ begin
 begin
  perform count(*) from nutrition_log_items('[{"name":"Estimate","date":"2026-03-01","meal":"dinner","amount":1,"unit":"serving","calories_kcal":100,"request_id":"30000000-0000-0000-0000-000000000003"}]');
  raise exception 'Legacy conversion did not block';
 exception when raise_exception then if sqlerrm='Legacy conversion did not block' then raise; end if;
 end;
 if not exists(select 1 from daily_logs where date='2026-03-01' and calories_kcal=999) then raise exception 'Legacy totals changed'; end if;
end $$;
select nutrition_convert_day('2026-03-01');
do $$ begin if not exists(select 1 from daily_logs where date='2026-03-01' and calories_kcal is null and weight_kg=80 and notes='Synthetic preserved note' and logging_intent='excused' and tracking_status='partial') then raise exception 'Conversion damaged unrelated data'; end if; end $$;
reset role;
