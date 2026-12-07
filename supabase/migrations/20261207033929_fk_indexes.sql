create index if not exists leagues_created_by_idx on public.leagues (created_by);
create index if not exists marbles_owner_idx on public.marbles (owner);
create index if not exists race_starts_started_by_idx on public.race_starts (started_by);
create index if not exists results_submitted_by_idx on public.results (submitted_by);
