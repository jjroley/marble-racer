-- Marble Racer shared leagues.
-- League state is append-only: seasons hold a schedule, results hold finished races, race_starts
-- hold the server time each race began. Everything else (standings, finals, champions) is derived
-- by the client from these rows, so concurrent players can never disagree or overwrite each other.
-- (create_league / join_league here were superseded by 20261207033848_full_marble_ids.sql)

create table public.leagues (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 1 and 40),
  code text not null unique,
  created_by uuid not null references auth.users on delete cascade,
  engine int not null default 3,
  created_at timestamptz not null default now()
);

create table public.members (
  league_id uuid not null references public.leagues on delete cascade,
  user_id uuid not null references auth.users on delete cascade,
  display_name text not null check (char_length(display_name) between 1 and 24),
  marble_id text not null,
  joined_at timestamptz not null default now(),
  primary key (league_id, user_id),
  unique (league_id, marble_id)
);

create table public.marbles (
  league_id uuid not null references public.leagues on delete cascade,
  marble_id text not null,
  owner uuid not null references auth.users on delete cascade,
  name text not null check (char_length(name) between 1 and 12),
  color text not null check (color ~ '^#[0-9a-fA-F]{6}$'),
  accent text not null check (accent ~ '^#[0-9a-fA-F]{6}$'),
  pattern text not null check (pattern in ('swirl','stripes','dots','glass')),
  stats int[] not null default '{3,3,3,3,3,3}' check (array_length(stats, 1) = 6 and 1 <= all(stats) and 5 >= all(stats)),
  updated_at timestamptz not null default now(),
  primary key (league_id, marble_id)
);

create table public.seasons (
  league_id uuid not null references public.leagues on delete cascade,
  n int not null check (n >= 1),
  seed bigint not null,
  track_order text[] not null,
  ids text[] not null,
  fixtures jsonb not null,
  created_at timestamptz not null default now(),
  primary key (league_id, n)
);

create table public.race_starts (
  league_id uuid not null references public.leagues on delete cascade,
  season int not null,
  fixture_id int not null,
  started_at timestamptz not null default now(),
  started_by uuid not null references auth.users on delete cascade,
  racers jsonb not null,
  primary key (league_id, season, fixture_id)
);

create table public.results (
  league_id uuid not null references public.leagues on delete cascade,
  season int not null,
  fixture_id int not null,
  phase text not null check (phase in ('regular','final')),
  round int not null, day int not null, slot int not null,
  track text not null,
  seed bigint not null,
  marbles text[] not null,
  entries jsonb not null,
  lc int not null,
  ph jsonb not null,
  eng int not null,
  submitted_by uuid not null references auth.users on delete cascade,
  at timestamptz not null default now(),
  primary key (league_id, season, fixture_id)
);

create or replace function public.is_member(l uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.members m where m.league_id = l and m.user_id = (select auth.uid()));
$$;

alter table public.leagues enable row level security;
alter table public.members enable row level security;
alter table public.marbles enable row level security;
alter table public.seasons enable row level security;
alter table public.race_starts enable row level security;
alter table public.results enable row level security;

create policy "members read league" on public.leagues for select to authenticated using (public.is_member(id));
create policy "members read members" on public.members for select to authenticated using (public.is_member(league_id));
create policy "members read marbles" on public.marbles for select to authenticated using (public.is_member(league_id));
create policy "owner updates own marble" on public.marbles for update to authenticated
  using (owner = (select auth.uid())) with check (owner = (select auth.uid()));
create policy "members read seasons" on public.seasons for select to authenticated using (public.is_member(league_id));
create policy "members add seasons" on public.seasons for insert to authenticated with check (public.is_member(league_id));
create policy "members read starts" on public.race_starts for select to authenticated using (public.is_member(league_id));
create policy "members read results" on public.results for select to authenticated using (public.is_member(league_id));
create policy "members add results" on public.results for insert to authenticated
  with check (public.is_member(league_id) and submitted_by = (select auth.uid())
    and exists (select 1 from public.race_starts s where s.league_id = results.league_id and s.season = results.season and s.fixture_id = results.fixture_id));

create index on public.members (user_id);
create index on public.results (league_id, season);

create or replace function public.server_time() returns double precision
language sql stable set search_path = '' as $$ select extract(epoch from clock_timestamp()) * 1000 $$;

-- create_league and join_league: see 20261207033848_full_marble_ids.sql

create or replace function public.start_race(l uuid, season_n int, fixture int, racers jsonb)
returns public.race_starts language plpgsql security definer set search_path = '' as $$
declare r public.race_starts;
begin
  if not public.is_member(l) then raise exception 'not a member'; end if;
  insert into public.race_starts (league_id, season, fixture_id, started_by, racers)
  values (l, season_n, fixture, (select auth.uid()), racers)
  on conflict do nothing;
  select * into r from public.race_starts where league_id = l and season = season_n and fixture_id = fixture;
  return r;
end $$;

alter publication supabase_realtime add table public.race_starts, public.results, public.seasons, public.marbles, public.members;
