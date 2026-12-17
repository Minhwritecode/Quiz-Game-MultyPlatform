-- Keep the signature for installed clients. Tier can only come from billing or administration.
create or replace function public.sync_user_progress(
  p_current_streak integer,
  p_longest_streak integer,
  p_streak_freeze_count integer,
  p_last_active_date date default null,
  p_membership_tier text default null,
  p_games_played integer default null,
  p_total_score bigint default null,
  p_best_score integer default null,
  p_wins integer default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := auth.uid();
  updated_profile public.profiles%rowtype;
begin
  if uid is null then
    raise exception 'authentication_required' using errcode = '28000';
  end if;

  insert into public.profiles (id)
  values (uid)
  on conflict (id) do nothing;

  update public.profiles
  set
    current_streak = greatest(0, coalesce(p_current_streak, current_streak)),
    longest_streak = greatest(longest_streak, greatest(0, coalesce(p_longest_streak, longest_streak))),
    streak_freeze_count = greatest(0, least(10, coalesce(p_streak_freeze_count, streak_freeze_count))),
    last_active_date = coalesce(p_last_active_date, last_active_date),
    games_played = greatest(games_played, greatest(0, coalesce(p_games_played, games_played))),
    total_score = greatest(total_score, greatest(0, coalesce(p_total_score, total_score))),
    best_score = greatest(best_score, greatest(0, coalesce(p_best_score, best_score))),
    wins = greatest(wins, greatest(0, coalesce(p_wins, wins)))
  where id = uid
  returning * into updated_profile;

  return jsonb_build_object(
    'eloRating', updated_profile.elo_rating,
    'eloPeak', updated_profile.elo_peak,
    'currentStreak', updated_profile.current_streak,
    'longestStreak', updated_profile.longest_streak,
    'streakFreezeCount', updated_profile.streak_freeze_count,
    'membershipTier', updated_profile.membership_tier
  );
end;
$$;
revoke all on function public.sync_user_progress(integer,integer,integer,date,text,integer,bigint,integer,integer) from public,anon;
grant execute on function public.sync_user_progress(integer,integer,integer,date,text,integer,bigint,integer,integer) to authenticated;
