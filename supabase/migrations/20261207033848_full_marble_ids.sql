-- Marble ids use the whole user id, so two members can never collide.
create or replace function public.create_league(league_name text, display_name text, marble jsonb)
returns public.leagues language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := (select auth.uid());
  lg public.leagues;
  mid text;
begin
  if uid is null then raise exception 'not signed in'; end if;
  insert into public.leagues (name, code, created_by)
  values (trim(league_name), upper(substr(md5(gen_random_uuid()::text), 1, 6)), uid)
  returning * into lg;
  mid := 'm_' || replace(uid::text, '-', '');
  insert into public.members (league_id, user_id, display_name, marble_id) values (lg.id, uid, trim(display_name), mid);
  insert into public.marbles (league_id, marble_id, owner, name, color, accent, pattern, stats)
  values (lg.id, mid, uid, marble->>'name', marble->>'color', marble->>'accent', marble->>'pattern',
          array(select jsonb_array_elements_text(marble->'stats')::int));
  return lg;
end $$;

create or replace function public.join_league(league_code text, display_name text, marble jsonb)
returns public.leagues language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := (select auth.uid());
  lg public.leagues;
  mid text;
begin
  if uid is null then raise exception 'not signed in'; end if;
  select * into lg from public.leagues where code = upper(trim(league_code));
  if lg.id is null then raise exception 'No league with that code'; end if;
  if exists (select 1 from public.members where league_id = lg.id and user_id = uid) then return lg; end if;
  if (select count(*) from public.members where league_id = lg.id) >= 25 then raise exception 'That league is full'; end if;
  mid := 'm_' || replace(uid::text, '-', '');
  insert into public.members (league_id, user_id, display_name, marble_id) values (lg.id, uid, trim(display_name), mid);
  insert into public.marbles (league_id, marble_id, owner, name, color, accent, pattern, stats)
  values (lg.id, mid, uid, marble->>'name', marble->>'color', marble->>'accent', marble->>'pattern',
          array(select jsonb_array_elements_text(marble->'stats')::int));
  return lg;
end $$;

revoke execute on function public.create_league, public.join_league, public.start_race, public.is_member from anon, public;
grant execute on function public.create_league, public.join_league, public.start_race, public.is_member, public.server_time to authenticated;
