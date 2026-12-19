begin;
create function pg_temp.assert_true(ok boolean, label text) returns void language plpgsql as $$
begin if ok is distinct from true then raise exception 'ASSERTION FAILED: %',label; end if; end $$;
insert into auth.users(id) values ('11111111-1111-4111-8111-111111111111'),('22222222-2222-4222-8222-222222222222');
insert into public.question_sets(id,owner_id,title) values ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','11111111-1111-4111-8111-111111111111','Lifecycle');
insert into public.questions(id,set_id,content,options,correct_index,explanation,position) values
 ('cccccccc-cccc-4ccc-8ccc-cccccccccccc','aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','Q','["A","B","C","D"]',0,'A',0);
set local role authenticated;
select set_config('request.jwt.claim.sub','11111111-1111-4111-8111-111111111111',true);
select id as room_id,code as room_code from public.create_room('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',1,5,'speed') \gset
select public.battle_heartbeat(:'room_id',true);
select set_config('request.jwt.claim.sub','22222222-2222-4222-8222-222222222222',true);
select * from public.join_room(:'room_code');
select public.battle_heartbeat(:'room_id',true);
select set_config('request.jwt.claim.sub','11111111-1111-4111-8111-111111111111',true);
select public.battle_start(:'room_id');
select pg_temp.assert_true(public.battle_snapshot(:'room_id')->>'phase'='countdown','countdown starts');
reset role;
update public.rooms set started_at=now()-interval '2 seconds' where id=:'room_id';
update public.room_questions set opens_at=now()-interval '2 seconds',closes_at=now()+interval '3 seconds' where room_id=:'room_id';
update public.room_players set last_seen_at=now()-interval '31 seconds' where room_id=:'room_id' and user_id='11111111-1111-4111-8111-111111111111';
set local role authenticated;
select set_config('request.jwt.claim.sub','22222222-2222-4222-8222-222222222222',true);
select pg_temp.assert_true(public.battle_snapshot(:'room_id')->>'phase'='question_open','server opens question');
select pg_temp.assert_true(public.battle_snapshot(:'room_id')->>'hostId'='22222222-2222-4222-8222-222222222222','host transfers after lease expiry');
select public.submit_answer(:'room_id',0,0::smallint);
reset role;
update public.room_questions set closes_at=now()-interval '4 seconds' where room_id=:'room_id';
set local role authenticated;
select pg_temp.assert_true(public.battle_snapshot(:'room_id')->>'phase'='finished','server finishes without host timer');
rollback;

-- Online Survival: independent callers must observe one committed outcome.
begin;
create function pg_temp.assert_true(ok boolean, label text) returns void language plpgsql as $$
begin if ok is distinct from true then raise exception 'ASSERTION FAILED: %',label; end if; end $$;
select pg_temp.assert_true(
  (select array_agg(private.survival_damage(x) order by x)
   from unnest(array[0,4499,4500,8899,8900,9899,9900,9999]) x)
  = array[5,12,13,25,35,60,100,100], 'damage bands including lethal critical');
\set a '11111111-1111-4111-8111-111111111111'
\set b '22222222-2222-4222-8222-222222222222'
\set c '33333333-3333-4333-8333-333333333333'
\set quiz 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'
insert into auth.users(id) values (:'a'),(:'b'),(:'c');
insert into public.question_sets(id,owner_id,title) values (:'quiz',:'a','Survival');
insert into public.questions(id,set_id,content,options,correct_index,explanation,position)
select gen_random_uuid(), :'quiz', 'Q'||n, '["A","B","C","D"]',0,'A',n from generate_series(0,2) n;

set local role authenticated;
select set_config('request.jwt.claim.sub',:'a',true);
select id as room_id,code as room_code from public.create_room(:'quiz',3,30,'survival',6) \gset
select public.battle_heartbeat(:'room_id',true);
select set_config('request.jwt.claim.sub',:'b',true);
select * from public.join_room(:'room_code');
select public.battle_heartbeat(:'room_id',true);
select set_config('request.jwt.claim.sub',:'c',true);
select * from public.join_room(:'room_code');
select public.battle_heartbeat(:'room_id',true);
select set_config('request.jwt.claim.sub',:'a',true);
select public.battle_start(:'room_id');
reset role;
update public.rooms set started_at=now()-interval '2 seconds' where id=:'room_id';
update public.room_questions set opens_at=now()-interval '1 second',closes_at=now()+interval '20 seconds'
  where room_id=:'room_id' and position=0;
update public.room_players set hp=1, score=9000 where room_id=:'room_id' and user_id=:'c';
set local role authenticated;
select set_config('test.survival_room',:'room_id',true);
select public.submit_answer(:'room_id',0,0::smallint);
select set_config('request.jwt.claim.sub',:'b',true);
select public.submit_answer(:'room_id',0,0::smallint);
select pg_temp.assert_true(public.battle_snapshot(:'room_id')->>'phase'='question_open','wait for third player');
select set_config('request.jwt.claim.sub',:'c',true);
select public.submit_answer(:'room_id',0,1::smallint);
select public.battle_snapshot(:'room_id') as result \gset
select pg_temp.assert_true(:'result'::jsonb @> '{"mode":"survival","maxPlayers":6,"phase":"question_result"}'
  and :'result'::jsonb#>>'{players,2,hp}'='0' and :'result'::jsonb#>>'{players,2,damage}'='1',
  'eliminated leader ranked below survivors, damage clamped');
select pg_temp.assert_true(public.submit_answer(:'room_id',0,0::smallint)=0,'retry does not change result');
select set_config('request.jwt.claim.sub',:'a',true);
select pg_temp.assert_true(public.battle_snapshot(:'room_id')->'players'=:'result'::jsonb->'players','shared snapshot');
reset role;
update public.room_questions set opens_at=now()-interval '1 second',closes_at=now()+interval '20 seconds'
  where room_id=:'room_id' and position=1;
set local role authenticated;
select set_config('request.jwt.claim.sub',:'c',true);
do $$ begin
  perform public.submit_answer(current_setting('test.survival_room')::uuid,1,0::smallint);
  raise exception 'eliminated player answered';
exception when object_not_in_prerequisite_state then
  if sqlerrm <> 'player_eliminated' then raise; end if;
end $$;
reset role;
savepoint second_round;
update public.room_players set hp=1 where room_id=:'room_id' and user_id in (:'a',:'b');
set local role authenticated;
select set_config('request.jwt.claim.sub',:'a',true);
select public.submit_answer(:'room_id',1,2::smallint);
select set_config('request.jwt.claim.sub',:'b',true);
select public.submit_answer(:'room_id',1,1::smallint);
select pg_temp.assert_true(public.battle_snapshot(:'room_id') @> '{"phase":"finished","winnerId":null}',
  'simultaneous knockout is a draw without waiting for spectators');
select pg_temp.assert_true((select outcome='draw' from public.get_my_battle_history() limit 1),'draw history');
rollback to second_round;

update public.room_players set hp=1 where room_id=:'room_id' and user_id=:'b';
set local role authenticated;
select set_config('request.jwt.claim.sub',:'a',true);
select public.submit_answer(:'room_id',1,0::smallint);
reset role;
update public.room_questions set closes_at=now()-interval '0.5 seconds' where room_id=:'room_id' and position=1;
set local role authenticated;
select public.battle_snapshot(:'room_id') as result \gset
select pg_temp.assert_true(:'result'::jsonb->>'phase'='finished' and :'result'::jsonb->>'winnerId'=:'a'
  and :'result'::jsonb#>>'{players,0,hp}'='100' and :'result'::jsonb#>>'{players,1,hp}'='0',
  'timeout takes damage, correct answer safe, last survivor wins');
select pg_temp.assert_true((select outcome='win' from public.get_my_battle_history() limit 1),'winner history');
select set_config('request.jwt.claim.sub',:'b',true);
select pg_temp.assert_true(public.battle_snapshot(:'room_id')->'players'=:'result'::jsonb->'players','no reroll after finish');
select pg_temp.assert_true((select outcome='loss' from public.get_my_battle_history() limit 1),'loss history');
rollback;

-- A personal loadout can never reference another player's weapon.
begin;
insert into auth.users(id) values ('11111111-1111-4111-8111-111111111111'),('22222222-2222-4222-8222-222222222222');
set local role authenticated;
select set_config('request.jwt.claim.sub','11111111-1111-4111-8111-111111111111',true);
insert into public.forge_weapons(owner_id,id,marks,forged_at)
  values (auth.uid(),'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','{t,t,t}',123);
insert into public.forge_weapons(owner_id,id,marks,forged_at)
  values (auth.uid(),'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','{f,f,f}',124)
  on conflict (owner_id,id) do nothing;
insert into public.forge_loadouts values (auth.uid(),'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa');
do $$ begin
  if (select marks from public.forge_weapons) is distinct from array[true,true,true] then
    raise exception 'duplicate submission changed weapon';
  end if;
  begin
    insert into public.forge_weapons values (auth.uid(),gen_random_uuid(),100,array[true]);
    raise exception 'invalid marks accepted';
  exception when check_violation then null; end;
  begin
    update public.forge_weapons set marks=array[false,false,false];
    raise exception 'mutated blade';
  exception when insufficient_privilege then null; end;
end $$;

select set_config('request.jwt.claim.sub','22222222-2222-4222-8222-222222222222',true);
do $$ begin
  if exists (select 1 from public.forge_weapons) or exists (select 1 from public.forge_loadouts) then
    raise exception 'foreign inventory visible';
  end if;
  update public.forge_loadouts set equipped_id=null;
  if found then raise exception 'foreign equipment changed'; end if;
  begin
    insert into public.forge_loadouts values (auth.uid(),'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa');
    raise exception 'foreign weapon equipped';
  exception when foreign_key_violation then null; end;
  begin
    insert into public.forge_weapons values ('11111111-1111-4111-8111-111111111111',gen_random_uuid(),123,array[true,true,true]);
    raise exception 'foreign weapon inserted';
  exception when insufficient_privilege then null; end;
end $$;
insert into public.forge_weapons values (auth.uid(),'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',100,array[true,true,false]);
insert into public.forge_loadouts values (auth.uid(),'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb');
insert into public.forge_loadouts values (auth.uid(),null)
  on conflict (owner_id) do update set equipped_id=excluded.equipped_id;
do $$ begin
  if exists(select 1 from public.forge_loadouts where equipped_id is not null) then
    raise exception 'unequip did not persist';
  end if;
end $$;
set local role anon;
do $$ begin
  if has_table_privilege('anon','public.forge_weapons','select')
    or has_table_privilege('anon','public.forge_loadouts','insert') then
    raise exception 'unauthenticated access allowed';
  end if;
end $$;
rollback;
