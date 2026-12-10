-- Full profile rows are owner-only. The directory is a read-only projection for signed-in scholars.
drop policy "authenticated read directory profiles" on public.profiles;
revoke all on public.profiles from public, anon;
revoke insert on public.profiles from authenticated;
grant insert (id, display_name, avatar_url, cover_url, bio, university, major, interests,
  location_area, website_url, is_private, allow_messages_from, allow_mentions_from,
  show_online_status, updated_at) on public.profiles to authenticated;

create view public.scholar_directory with (security_barrier = true) as
select p.id, p.display_name, p.avatar_url, p.elo_rating, p.total_score, p.games_played
from public.profiles p
where (select auth.uid()) is not null
  and coalesce((select auth.jwt()->>'is_anonymous'), 'false') <> 'true'
  and not p.is_private
  and not p.is_suspended and p.account_status = 'active';
revoke all on public.scholar_directory from public, anon, authenticated;
grant select on public.scholar_directory to authenticated;

-- Published presence expires automatically. Evaluate privacy again on every read.
create table private.scholar_presence (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  seen_at timestamptz not null
);
create index scholar_presence_seen_idx on private.scholar_presence (seen_at desc);
revoke all on private.scholar_presence from public, anon, authenticated;

create function public.refresh_scholar_presence()
returns table (id uuid, display_name text, avatar_url text, elo_rating integer, total_score bigint)
language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid();
begin
  if uid is null or coalesce(auth.jwt()->>'is_anonymous', 'false') = 'true' then
    raise exception 'Sign in required' using errcode = '42501';
  end if;
  insert into private.scholar_presence (user_id, seen_at)
    select p.id, now() from public.profiles p where p.id = uid and p.show_online_status and not p.is_private
    on conflict (user_id) do update set seen_at = excluded.seen_at;
  return query select d.id, d.display_name, d.avatar_url, d.elo_rating::integer, d.total_score::bigint
    from private.scholar_presence s join public.scholar_directory d on d.id = s.user_id
    join public.profiles p on p.id = d.id
    where s.seen_at > now() - interval '90 seconds' and p.show_online_status
    order by s.seen_at desc limit 80;
end;
$$;
revoke all on function public.refresh_scholar_presence() from public, anon;
grant execute on function public.refresh_scholar_presence() to authenticated;

create or replace function public.search_players_for_friend(
  p_query text,
  p_limit integer default 15
)
returns table (
  user_id uuid,
  display_name text,
  avatar_url text,
  elo_rating integer,
  total_score integer
)
language plpgsql
security invoker
set search_path = ''
as $$
declare
  uid uuid := auth.uid();
  clean_q text := trim(coalesce(p_query, ''));
begin
  if uid is null then
    raise exception 'authentication_required' using errcode = '28000';
  end if;
  if length(clean_q) < 2 then
    return;
  end if;

  return query
  select
    p.id as user_id,
    coalesce(nullif(trim(p.display_name), ''), 'Học giả Papyrus') as display_name,
    p.avatar_url,
    coalesce(p.elo_rating, 1200)::integer as elo_rating,
    coalesce(p.total_score, 0)::integer as total_score
  from public.scholar_directory p
  where p.id <> uid
    and (
      lower(coalesce(p.display_name, '')) like '%' || lower(clean_q) || '%'
      or lower(p.id::text) like '%' || lower(clean_q) || '%'
    )
  order by coalesce(p.total_score, 0) desc, coalesce(p.elo_rating, 1200) desc
  limit greatest(1, least(coalesce(p_limit, 15), 30));
end;
$$;

create or replace function public.get_leaderboard_players(
  p_timeframe text default 'all',
  p_topic text default 'all',
  p_limit integer default 10,
  p_offset integer default 0
)
returns table (
  user_id uuid,
  display_name text,
  avatar_url text,
  total_score bigint,
  games_played bigint,
  rank bigint
)
language plpgsql
security definer
set search_path = ''
as $$
declare
  cutoff timestamptz;
begin
  if p_timeframe = 'week' then
    cutoff := now() - interval '7 days';
  elsif p_timeframe = 'month' then
    cutoff := now() - interval '30 days';
  else
    cutoff := to_timestamp(0);
  end if;

  return query
  with room_scores as (
    select
      rp.user_id,
      sum(rp.score)::bigint as pts,
      count(distinct rp.room_id)::bigint as matches
    from public.room_players rp
    join public.rooms r on r.id = rp.room_id
    left join public.question_sets qs on qs.id = r.set_id
    where r.created_at >= cutoff
      and (p_topic = 'all' or lower(coalesce(qs.subject, '')) like '%' || lower(p_topic) || '%')
    group by rp.user_id
  ),
  attempt_scores as (
    select
      a.user_id,
      sum(a.score * 100)::bigint as pts,
      count(*)::bigint as matches
    from public.attempts a
    left join public.question_sets qs on qs.id = a.set_id
    where a.started_at >= cutoff
      and (p_topic = 'all' or lower(coalesce(qs.subject, '')) like '%' || lower(p_topic) || '%')
    group by a.user_id
  ),
  combined as (
    select
      p.id as user_id,
      p.display_name,
      p.avatar_url,
      (coalesce(rs.pts, 0) + coalesce(as2.pts, 0))::bigint as total_score,
      (coalesce(rs.matches, 0) + coalesce(as2.matches, 0))::bigint as games_played
    from public.scholar_directory p
    left join room_scores rs on rs.user_id = p.id
    left join attempt_scores as2 on as2.user_id = p.id
    where (coalesce(rs.pts, 0) + coalesce(as2.pts, 0)) > 0
  ),
  ranked as (
    select
      c.user_id,
      c.display_name,
      c.avatar_url,
      c.total_score,
      c.games_played,
      dense_rank() over (order by c.total_score desc, c.games_played desc) as rank
    from combined c
  )
  select r.user_id, r.display_name, r.avatar_url, r.total_score, r.games_played, r.rank
  from ranked r
  order by r.rank asc, r.display_name asc
  limit greatest(1, least(p_limit, 50))
  offset greatest(0, p_offset);
end;
$$;

create or replace function public.get_friends_leaderboard(
  p_timeframe text default 'all',
  p_limit integer default 20,
  p_offset integer default 0
)
returns table (
  user_id uuid,
  display_name text,
  avatar_url text,
  total_score bigint,
  games_played bigint,
  elo_rating integer,
  rank bigint
)
language plpgsql
security definer
set search_path = public
as $$
declare
  uid uuid := auth.uid();
  cutoff timestamptz;
begin
  if uid is null then
    raise exception 'authentication_required' using errcode = '28000';
  end if;

  if p_timeframe = 'week' then
    cutoff := now() - interval '7 days';
  elsif p_timeframe = 'month' then
    cutoff := now() - interval '30 days';
  else
    cutoff := to_timestamp(0);
  end if;

  return query
  with circle as (
    select uid as member_id
    union
    select uf.friend_id as member_id
    from public.user_friends uf
    where uf.user_id = uid and uf.status = 'accepted'
  ),
  room_scores as (
    select rp.user_id, sum(rp.score)::bigint as pts, count(distinct rp.room_id)::bigint as matches
    from public.room_players rp
    join public.rooms r on r.id = rp.room_id
    where r.created_at >= cutoff and rp.user_id in (select member_id from circle)
    group by rp.user_id
  ),
  duel_scores as (
    select dm.challenger_id as user_id, sum(dm.challenger_score)::bigint as pts, count(*)::bigint as matches
    from public.duel_matches dm
    where dm.created_at >= cutoff and dm.challenger_id in (select member_id from circle)
    group by dm.challenger_id
  ),
  combined as (
    select
      p.id as user_id,
      coalesce(p.display_name, 'Học giả Papyrus') as display_name,
      p.avatar_url,
      greatest(p.total_score, coalesce(rs.pts, 0) + coalesce(ds.pts, 0))::bigint as total_score,
      greatest(p.games_played::bigint, coalesce(rs.matches, 0) + coalesce(ds.matches, 0))::bigint as games_played,
      p.elo_rating
    from public.scholar_directory p
    join circle c on c.member_id = p.id
    left join room_scores rs on rs.user_id = p.id
    left join duel_scores ds on ds.user_id = p.id
  ),
  ranked as (
    select
      cb.*,
      dense_rank() over (order by cb.total_score desc, cb.elo_rating desc) as rank
    from combined cb
  )
  select r.user_id, r.display_name, r.avatar_url, r.total_score, r.games_played, r.elo_rating, r.rank
  from ranked r
  order by r.rank asc, r.display_name asc
  limit greatest(1, least(coalesce(p_limit, 20), 50))
  offset greatest(0, coalesce(p_offset, 0));
end;
$$;

create or replace function public.battle_leaderboard(p_offset integer default 0)
returns table(rank bigint,display_name text,points bigint,matches bigint,is_me boolean)
language plpgsql stable security definer set search_path='' as $$
begin
 if auth.uid() is null then raise exception 'Sign in required';end if;
 if p_offset<0 or p_offset>10000 then raise exception 'Invalid offset';end if;
 return query
 with totals as (
   select rp.user_id, sum(rp.score)::bigint as points, count(*) as matches
   from public.room_players rp join public.rooms r on r.id = rp.room_id
   where r.status = 'finished' group by rp.user_id
 ), ranked as (
   select row_number() over (order by t.points desc, t.matches desc, t.user_id) as ranking,
     t.*, p.display_name
   from totals t join public.scholar_directory p on p.id = t.user_id
 )
 select r.ranking, coalesce(r.display_name, 'Learner'), r.points, r.matches, r.user_id = auth.uid()
 from ranked r order by r.ranking limit 25 offset p_offset;
end;
$$;

revoke execute on function public.get_leaderboard_players(text, text, integer, integer) from anon, public;

create or replace function public.get_superadmin_overview()
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  uid uuid := auth.uid();
  users_json jsonb;
  sets_json jsonb;
begin
  if uid is null then
    raise exception 'authentication_required' using errcode = '28000';
  end if;

  if not exists (select 1 from public.profiles where id = uid and role = 'superadmin') then
    raise exception 'superadmin_required' using errcode = '42501';
  end if;
  select coalesce(jsonb_agg(
    jsonb_build_object(
      'id', p.id,
      'displayName', p.display_name,
      'role', p.role,
      'membershipTier', p.membership_tier,
      'eloRating', p.elo_rating,
      'gamesPlayed', p.games_played,
      'isSuspended', p.is_suspended
    )
    order by p.elo_rating desc, p.created_at desc
  ), '[]'::jsonb)
  into users_json
  from (select * from public.profiles order by elo_rating desc limit 30) p;

  select coalesce(jsonb_agg(
    jsonb_build_object(
      'id', qs.id,
      'title', qs.title,
      'subject', qs.subject,
      'visibility', qs.visibility,
      'moderationStatus', qs.moderation_status,
      'moderationScore', qs.moderation_score,
      'updatedAt', qs.updated_at
    )
    order by qs.updated_at desc
  ), '[]'::jsonb)
  into sets_json
  from (select * from public.question_sets where not is_deleted order by updated_at desc limit 30) qs;

  return jsonb_build_object(
    'metrics', jsonb_build_object(
      'totalUsers', (select count(*) from public.profiles),
      'vipUsers', (select count(*) from public.profiles where membership_tier = 'archmage'),
      'totalSets', (select count(*) from public.question_sets where not is_deleted),
      'sharedSets', (select count(*) from public.question_sets where visibility = 'shared' and not is_deleted),
      'openReports', (select count(*) from public.question_reports where status = 'open'),
      'totalMatches', (select count(*) from public.duel_matches),
      'totalKnowledgeChunks', (select count(*) from public.knowledge_chunks)
    ),
    'users', users_json,
    'questionSets', sets_json
  );
end;
$$;

create or replace function public.superadmin_update_user(
  p_target_user_id uuid,
  p_role text default null,
  p_membership_tier text default null,
  p_is_suspended boolean default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  uid uuid := auth.uid();
  caller_role text;
  updated_profile public.profiles%rowtype;
begin
  if uid is null then
    raise exception 'authentication_required' using errcode = '28000';
  end if;

  select role into caller_role from public.profiles where id = uid;
  if coalesce(caller_role, 'user') <> 'superadmin' then
    raise exception 'superadmin_required' using errcode = '42501';
  end if;

  update public.profiles
  set
    role = case when p_role in ('user', 'moderator', 'superadmin') then p_role else role end,
    membership_tier = case when p_membership_tier in ('apprentice', 'archmage') then p_membership_tier else membership_tier end,
    is_suspended = coalesce(p_is_suspended, is_suspended)
  where id = p_target_user_id
  returning * into updated_profile;

  if updated_profile.id is null then
    raise exception 'profile_not_found' using errcode = 'P0002';
  end if;

  return jsonb_build_object(
    'id', updated_profile.id,
    'role', updated_profile.role,
    'membershipTier', updated_profile.membership_tier,
    'isSuspended', updated_profile.is_suspended
  );
end;
$$;
