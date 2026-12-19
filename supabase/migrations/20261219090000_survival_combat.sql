-- Existing games retain their original scoring rules. Only new or waiting
-- Survival rooms use the settlement cursor (-1 means no round resolved).
alter table public.rooms
  add column survival_settled integer,
  add column survival_winner uuid;
alter table public.rooms alter column survival_settled set default -1;
update public.rooms set survival_settled = -1 where mode = 'survival' and status = 'waiting';

alter table public.room_players
  add column hp smallint not null default 100 check (hp between 0 and 100),
  add column last_damage smallint not null default 0 check (last_damage between 0 and 100),
  add column last_critical boolean not null default false,
  add column eliminated_at_position integer;

-- Same bands as takeHit in combatHealth.ts. Use basis points to avoid
-- floating-point errors and keep the boundaries independently testable.
create function private.survival_damage(roll integer) returns integer
language sql immutable strict set search_path = '' as $$
  select case
    when roll >= 9900 then 100
    when roll >= 8900 then 35 + (roll - 8900) * 26 / 1000
    when roll >= 4500 then 13 + (roll - 4500) * 13 / 4400
    else 5 + roll * 8 / 4500
  end
$$;
revoke all on function private.survival_damage(integer) from public, anon, authenticated;

-- Respect the configured capacity when starting a room.

create or replace function public.battle_start(target uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare r public.rooms%rowtype; n integer; t timestamptz := clock_timestamp()+interval '3 seconds';
begin
 select * into r from public.rooms where id=target for update;
 if auth.uid() is null or r.host_id is distinct from auth.uid() then raise exception 'host_required' using errcode='42501'; end if;
 if r.status <> 'waiting' then raise exception 'already_started'; end if;
 select count(*) into n from public.room_players where room_id=target;
 if n not between 2 and r.max_players or exists(select 1 from public.room_players where room_id=target and (not ready or last_seen_at < clock_timestamp()-interval '30 seconds')) then raise exception 'players_not_ready'; end if;
 insert into public.room_questions(room_id,position,question_snapshot,opens_at,closes_at)
 select target, (row_number() over(order by q.position,q.id)-1)::integer,
 jsonb_build_object('content',q.content,'options',q.options,'correct_index',q.correct_index,'explanation',q.explanation),
 t+(row_number() over(order by q.position,q.id)-1)*(r.seconds_per_question+3)*interval '1 second',
 t+((row_number() over(order by q.position,q.id)-1)*(r.seconds_per_question+3)+r.seconds_per_question)*interval '1 second'
 from public.questions q where q.set_id=r.set_id and not q.is_deleted order by q.position,q.id limit r.question_count;
 get diagnostics n = row_count;
 if n=0 then raise exception 'empty_question_set'; end if;
 update public.rooms set status='countdown',started_at=t,question_count=n where id=target;
end $$;

create or replace function public.submit_answer(p_room_id uuid, p_position integer, p_chosen_index smallint)
returns integer language plpgsql security definer set search_path = '' as $$
declare
  q public.room_questions%rowtype;
  t timestamptz;
  awarded integer := 0;
  existing_points integer;
  inserted integer;
  survival public.rooms%rowtype;
  player public.room_players%rowtype;
begin
  if not private.is_room_member(p_room_id) then
    raise exception 'room_membership_required' using errcode = '42501';
  end if;
  if p_chosen_index is null or p_chosen_index not between 0 and 3 then
    raise exception 'invalid_answer_index' using errcode = '22023';
  end if;
  -- Same lock order as battle_snapshot. A late answer cannot race a timeout.
  select * into survival from public.rooms
    where id = p_room_id and mode = 'survival' and survival_settled is not null for update;
  select * into player from public.room_players p
    where p.room_id = p_room_id and p.user_id = auth.uid() for update;
  select a.points into existing_points from public.room_answers a
    where a.room_id = p_room_id and a.user_id = auth.uid() and a.position = p_position;
  if found then return existing_points; end if;
  if survival.id is not null then
    if player.hp = 0 or player.forfeited then
      raise exception 'player_eliminated' using errcode = '55000';
    end if;
    if survival.status = 'finished' or p_position <> survival.survival_settled + 1 then
      raise exception 'question_not_open' using errcode = '55000';
    end if;
  end if;
  select * into q from public.room_questions rq
    where rq.room_id = p_room_id and rq.position = p_position;
  t := clock_timestamp();
  if q.room_id is null or t < q.opens_at or t >= q.closes_at then
    raise exception 'question_not_open' using errcode = '55000';
  end if;
  if (q.question_snapshot->>'correct_index')::integer = p_chosen_index then
    awarded := 1000 + least(500, floor(extract(epoch from (q.closes_at - t)) * 10)::integer);
  end if;
  insert into public.room_answers(room_id, user_id, position, chosen_index, points)
    values(p_room_id, auth.uid(), p_position, p_chosen_index, awarded)
    on conflict do nothing;
  get diagnostics inserted = row_count;
  if inserted = 1 then
    update public.room_players p set score = p.score + awarded
      where p.room_id = p_room_id and p.user_id = auth.uid();
  end if;
  return awarded;
end $$;

create or replace function public.battle_snapshot(target uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  r public.rooms%rowtype;
  q public.room_questions%rowtype;
  phase text;
  roster jsonb;
  t timestamptz;
  survival boolean;
  round_position integer;
  fighter record;
  roll integer;
  damage integer;
  survivors integer;
  next_host uuid;
  question jsonb;
  active_count integer := 0;
  answered_count integer := 0;
begin
  if not private.is_room_member(target) then
    raise exception 'membership_required' using errcode = '42501';
  end if;

  select * into r from public.rooms where id = target for update;
  t := clock_timestamp();
  survival := r.mode = 'survival' and r.survival_settled is not null;

  -- Expire idle waiting rooms after 30 minutes
  if r.status = 'waiting' and r.created_at < t - interval '30 minutes' then
    update public.rooms set status = 'finished' where id = target;
    r.status := 'finished';
  end if;

  -- Enforce 30-second disconnect seat-hold -> auto-forfeit during active matches
  if r.started_at is not null and r.status <> 'finished' then
    update public.room_players
    set
      connected = false,
      forfeited = true,
      disconnected_at = coalesce(disconnected_at, last_seen_at)
    where room_id = target
      and not forfeited
      and last_seen_at < t - interval '30 seconds';
  end if;

  -- Host failover or terminate room when no active eligible host remains
  if r.status <> 'finished' and not exists (
    select 1 from public.room_players
    where room_id = target
      and user_id = r.host_id
      and not forfeited
      and last_seen_at >= t - interval '30 seconds'
  ) then
    select user_id into next_host
    from public.room_players
    where room_id = target
      and not forfeited
      and last_seen_at >= t - interval '30 seconds'
    order by joined_at, user_id
    limit 1;

    if next_host is not null then
      update public.rooms set host_id = next_host where id = target;
      r.host_id := next_host;
    elsif r.started_at is not null then
      update public.rooms set status = 'finished' where id = target;
      r.status := 'finished';
    end if;
  end if;

  phase := r.status;

  if r.started_at is not null and phase <> 'finished' then
    select * into q from public.room_questions
    where room_id = target and opens_at <= t
    order by position desc
    limit 1;

    -- Early reveal/advance when every active non-forfeited player has already answered
    if q.room_id is not null and t < q.closes_at then
      select count(*)::integer into active_count
      from public.room_players
      where room_id = target
        and not forfeited
        and (not survival or hp > 0)
        and last_seen_at >= t - interval '30 seconds';

      if active_count > 0 then
        select count(distinct ra.user_id)::integer into answered_count
        from public.room_answers ra
        join public.room_players rp
          on rp.room_id = ra.room_id and rp.user_id = ra.user_id
        where ra.room_id = target
          and ra.position = q.position
          and not rp.forfeited
          and (not survival or rp.hp > 0)
          and rp.last_seen_at >= t - interval '30 seconds';

        if answered_count >= active_count then
          -- Keep the reveal at three seconds even if everyone answers early.
          if survival then
            update public.room_questions
            set opens_at = opens_at - (q.closes_at - t),
                closes_at = closes_at - (q.closes_at - t)
            where room_id = target and position > q.position;
          end if;
          update public.room_questions
          set closes_at = least(closes_at, t)
          where room_id = target and position = q.position
          returning * into q;
        end if;
      end if;
    end if;

    if survival then
      select count(*) into survivors from public.room_players
        where room_id = target and hp > 0 and not forfeited;

      -- Resolve missed deadlines in order under the room lock. Each fighter
      -- rolls once per mistake, including unanswered questions. Never reroll
      -- on refresh, even when several clients arrive at the same deadline.
      for round_position in
        select position from public.room_questions
        where room_id = target and position > r.survival_settled and closes_at <= t
        order by position
      loop
        exit when survivors <= 1;
        for fighter in
          select p.user_id, p.hp, coalesce(a.points, 0) as points
          from public.room_players p
          left join public.room_answers a on a.room_id = p.room_id and a.user_id = p.user_id
            and a.position = round_position
          where p.room_id = target and not p.forfeited and p.hp > 0
          order by p.user_id
        loop
          roll := case when fighter.points = 0 then floor(random() * 10000)::integer else -1 end;
          damage := case when roll < 0 then 0 else least(fighter.hp, private.survival_damage(roll)) end;
          if damage = fighter.hp then survivors := survivors - 1; end if;
          update public.room_players set hp = fighter.hp - damage,
            last_damage = damage, last_critical = roll >= 8900,
            eliminated_at_position = case when damage = fighter.hp then round_position end
          where room_id = target and user_id = fighter.user_id;
        end loop;
        r.survival_settled := round_position;
      end loop;
    end if;

    phase := case
      when survival and survivors <= 1 then 'finished'
      when t < r.started_at then 'countdown'
      when q.position = r.question_count - 1 and t >= q.closes_at + interval '3 seconds' then 'finished'
      when t < q.closes_at then 'question_open'
      else 'question_result'
    end;

    if survival and phase = 'finished' then
      select p.user_id into r.survival_winner from public.room_players p
      where p.room_id = target and p.hp > 0 and not p.forfeited
      order by p.score desc, p.hp desc, p.joined_at, p.user_id limit 1;
    end if;

    update public.rooms set status = phase, survival_settled = r.survival_settled,
      survival_winner = r.survival_winner
    where id = target and (status <> phase or survival_settled is distinct from r.survival_settled);

    if q.room_id is not null then
      question := jsonb_build_object(
        'position', q.position,
        'closesAt', q.closes_at,
        'content', q.question_snapshot->'content',
        'options', q.question_snapshot->'options'
      );
      if t >= q.closes_at then
        question := question || jsonb_build_object(
          'correctIndex', q.question_snapshot->'correct_index',
          'explanation', q.question_snapshot->'explanation'
        );
      end if;
    end if;
  end if;

  select jsonb_agg(
    jsonb_build_object(
      'userId', p.user_id,
      'name', coalesce(pr.display_name, 'Learner'),
      'score', p.score,
      'hp', p.hp,
      'damage', case when (p.eliminated_at_position is null or p.eliminated_at_position = r.survival_settled)
        and phase in ('question_result', 'finished') then p.last_damage else 0 end,
      'critical', p.last_critical and phase in ('question_result', 'finished')
        and (p.eliminated_at_position is null or p.eliminated_at_position = r.survival_settled),
      'ready', p.ready,
      'connected', (not p.forfeited and p.last_seen_at >= t - interval '30 seconds'),
      'forfeited', p.forfeited,
      'connectionState', case
        when p.forfeited then 'forfeited'
        when p.last_seen_at < t - interval '15 seconds' then 'reconnecting'
        else 'connected'
      end
    )
    order by (survival and p.forfeited), (survival and p.hp = 0),
      case when survival then p.eliminated_at_position end desc nulls first,
      p.score desc, case when survival then p.hp end desc, p.joined_at, p.user_id
  )
  into roster
  from public.room_players p
  left join public.profiles pr on pr.id = p.user_id
  where p.room_id = target;

  return jsonb_build_object(
    'id', r.id,
    'code', r.code,
    'hostId', r.host_id,
    'mode', case when survival then 'survival' else 'speed' end,
    'maxPlayers', r.max_players,
    'winnerId', r.survival_winner,
    'phase', phase,
    'serverTime', t,
    'players', roster,
    'question', question,
    'answered', exists(
      select 1 from public.room_answers
      where room_id = target and user_id = auth.uid() and position = q.position
    )
  );
end;
$$;

create or replace function public.get_my_battle_history(
  p_limit integer default 20,
  p_offset integer default 0
)
returns table (
  match_id text,
  kind text,
  label text,
  my_score integer,
  opponent_or_players text,
  outcome text,
  elo_delta integer,
  played_at timestamptz
)
language plpgsql
security definer
set search_path = public
as $$
declare
  uid uuid := auth.uid();
  lim integer := greatest(1, least(coalesce(p_limit, 20), 50));
  off integer := greatest(0, coalesce(p_offset, 0));
begin
  if uid is null then
    raise exception 'authentication_required' using errcode = '28000';
  end if;

  return query
  with combined as (
    select
      'room-' || r.id::text as match_id,
      'room'::text as kind,
      'Phòng #' || r.code as label,
      rp.score::integer as my_score,
      ((select count(*) from public.room_players p2 where p2.room_id = r.id)::text || ' người chơi') as opponent_or_players,
      case
        when rp.forfeited then 'forfeit'
        when r.mode = 'survival' and r.survival_settled is not null then
          case when rp.user_id = r.survival_winner then 'win'
            when r.survival_winner is null and rp.eliminated_at_position = r.survival_settled then 'draw'
            else 'loss' end
        when rp.score >= coalesce((select max(p3.score) from public.room_players p3 where p3.room_id = r.id), 0) and rp.score > 0 then 'win'
        else 'loss'
      end as outcome,
      0::integer as elo_delta,
      coalesce(r.started_at, r.created_at) as played_at
    from public.room_players rp
    join public.rooms r on r.id = rp.room_id
    where rp.user_id = uid and r.status = 'finished'

    union all

    select
      'duel-' || dm.id::text as match_id,
      case when dm.rated then 'ranked_1v1' else 'friendly_1v1' end as kind,
      '1v1 · ' || upper(dm.category_id) as label,
      dm.challenger_score::integer as my_score,
      dm.opponent_name as opponent_or_players,
      case when dm.outcome = 1 then 'win' when dm.outcome = 0.5 then 'draw' else 'loss' end as outcome,
      dm.elo_delta::integer as elo_delta,
      dm.created_at as played_at
    from public.duel_matches dm
    where dm.challenger_id = uid
  )
  select c.match_id, c.kind, c.label, c.my_score, c.opponent_or_players, c.outcome, c.elo_delta, c.played_at
  from combined c
  order by c.played_at desc
  limit lim offset off;
end;
$$;
