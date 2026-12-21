-- Lets Josh's connected agents log bodyweight through the owner's private database connection.
create function public.admin_log_bodyweight(p_owner uuid, p_date date, p_weight_kg numeric)
returns public.daily_logs language plpgsql security invoker set search_path='' as $$
declare previous_scope text; saved public.daily_logs;
begin
  if current_user <> 'postgres' or session_user <> 'postgres' or auth.uid() is not null then
    raise exception 'Administrative database connection required';
  end if;
  if p_owner is null or not exists(select 1 from auth.users where id=p_owner) then
    raise exception 'Valid owner required';
  end if;
  if p_date is null or p_weight_kg is null or p_weight_kg<=0 or p_weight_kg>='Infinity'::numeric then
    raise exception 'Date and positive weight required';
  end if;
  previous_scope := current_setting('gym.nutrition_admin_owner',true);
  perform set_config('gym.nutrition_admin_owner',p_owner::text,true);
  insert into public.daily_logs(owner_id,date,weight_kg,weight_source) values(p_owner,p_date,p_weight_kg,'manual')
  on conflict(owner_id,date) do update set weight_kg=excluded.weight_kg,weight_source=excluded.weight_source,updated_at=now()
  returning * into saved;
  perform set_config('gym.nutrition_admin_owner',coalesce(previous_scope,''),true);
  return saved;
end $$;
revoke all on function public.admin_log_bodyweight(uuid,date,numeric) from public,anon,authenticated,service_role;
grant execute on function public.admin_log_bodyweight(uuid,date,numeric) to postgres;
comment on function public.admin_log_bodyweight(uuid,date,numeric) is 'Agents: log bodyweight for Josh here when he asks. No app sign-in needed. See docs/agent-logging.md in the Gym repo.';
comment on function public.nutrition_admin_log_items(uuid,jsonb) is 'Agents: log food for Josh here when he asks. No app sign-in needed. See docs/agent-logging.md in the Gym repo.';
