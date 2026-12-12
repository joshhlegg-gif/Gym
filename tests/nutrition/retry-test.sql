set role authenticated;
select set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000001',false);
select count(*) from nutrition_log_items('[{"name":"Retry fixture","amount":1,"unit":"serving","date":"2026-07-01","meal":"snack","calories_kcal":50,"request_id":"50000000-0000-0000-0000-000000000001"}]');
do $$ begin
 begin
  perform count(*) from nutrition_log_items('[{"name":"Changed fixture","amount":1,"unit":"serving","date":"2026-07-01","meal":"snack","calories_kcal":500,"request_id":"50000000-0000-0000-0000-000000000001"}]');
  raise exception 'Changed request was accepted';
 exception when raise_exception then if sqlerrm='Changed request was accepted' then raise; end if; end;
end $$;
select nutrition_correct_estimate(id,'{"name":"Corrected fixture","calories_kcal":75,"protein_g":10}') from nutrition_entries where request_id='50000000-0000-0000-0000-000000000001';
do $$ begin if not exists(select 1 from daily_logs where date='2026-07-01' and calories_kcal=75 and protein_g=10 and fat_g is null) then raise exception 'Manual correction totals failed'; end if; end $$;
delete from nutrition_entries where request_id='50000000-0000-0000-0000-000000000001';
do $$ begin
 begin
  perform count(*) from nutrition_log_items('[{"name":"Retry fixture","amount":1,"unit":"serving","date":"2026-07-01","meal":"snack","calories_kcal":50,"request_id":"50000000-0000-0000-0000-000000000001"}]');
  raise exception 'Deleted entry was recreated';
 exception when raise_exception then if sqlerrm='Deleted entry was recreated' then raise; end if; end;
 if exists(select 1 from nutrition_entries where date='2026-07-01') then raise exception 'Deleted request restored data'; end if;
end $$;
-- Snapshot repeat remains distinct consumption, but a retry remains a single entry.
select nutrition_repeat_entry(id,'2026-07-02','dinner','50000000-0000-0000-0000-000000000002') from nutrition_entries where date='2026-02-02';
select nutrition_repeat_entry(id,'2026-07-02','dinner','50000000-0000-0000-0000-000000000002') from nutrition_entries where date='2026-02-02';
do $$ begin if (select count(*) from nutrition_entries where date='2026-07-02')<>1 then raise exception 'Repeat duplicated'; end if; end $$;
reset role;
