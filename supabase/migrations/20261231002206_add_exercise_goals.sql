alter table public.template_exercises add column next_goal text;
alter table public.session_exercises add column goal text;
comment on column public.template_exercises.next_goal is 'Goal for this exercise the next time this template is started. Copied to session_exercises.goal at start.';
comment on column public.session_exercises.goal is 'Goal this session started with.';
