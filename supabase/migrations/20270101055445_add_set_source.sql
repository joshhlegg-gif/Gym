alter table public.workout_sets add column source_set_id uuid;
comment on column public.workout_sets.source_set_id is 'The set from the previous session this one was pre-filled from, if any.';
