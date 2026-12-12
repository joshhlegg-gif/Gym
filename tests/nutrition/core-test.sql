\set ON_ERROR_STOP on
insert into auth.users values('10000000-0000-0000-0000-000000000001'),('10000000-0000-0000-0000-000000000002');
set role authenticated;
select set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000001',false);
insert into nutrition_foods(id,name,basis_amount,basis_unit,calories_kcal,protein_g,carbs_g,fat_g)
values('20000000-0000-0000-0000-000000000001','Synthetic food',100,'g',200,10,20,8);
select * from nutrition_log_items('[{"food_id":"20000000-0000-0000-0000-000000000001","date":"2026-01-01","meal":"dinner","amount":150,"unit":"g","request_id":"30000000-0000-0000-0000-000000000001"}]');
do $$ begin
 if not exists(select 1 from daily_logs where calories_kcal=300 and protein_g=15 and carbs_g=30 and fat_g=12 and sodium_mg is null and tracking_status='untracked' and logging_intent is null) then raise exception 'Scaling or daily semantics failed'; end if;
end $$;
select * from nutrition_log_items('[{"food_id":"20000000-0000-0000-0000-000000000001","date":"2026-01-01","meal":"dinner","amount":150,"unit":"g","request_id":"30000000-0000-0000-0000-000000000001"}]');
do $$ begin if (select count(*) from nutrition_entries)<>1 then raise exception 'Retry duplicated'; end if; end $$;
update nutrition_foods set calories_kcal=500;
do $$ begin if (select calories_kcal from nutrition_entries)<>300 then raise exception 'History changed'; end if; end $$;
update nutrition_entries set date='2026-01-02';
do $$ begin if (select calories_kcal from daily_logs where date='2026-01-01') is not null then raise exception 'Move left old totals'; end if; end $$;
select set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000002',false);
do $$ begin if exists(select 1 from nutrition_entries) or exists(select 1 from nutrition_foods) then raise exception 'Owner isolation failed'; end if; end $$;
select set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000001',false);
delete from nutrition_entries;
do $$ begin if exists(select 1 from daily_logs where calories_kcal is not null) then raise exception 'Delete totals failed'; end if; end $$;
reset role;
