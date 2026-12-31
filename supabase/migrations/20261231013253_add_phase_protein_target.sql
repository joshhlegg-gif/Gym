alter table public.phases add column target_protein_g integer check (target_protein_g is null or target_protein_g > 0);
