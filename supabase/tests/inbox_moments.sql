begin;
insert into auth.users(id,raw_user_meta_data) values
 ('deed0000-0000-4000-8000-000000000001','{}'),
 ('deed0000-0000-4000-8000-000000000002','{}'),
 ('deed0000-0000-4000-8000-000000000003','{}');
insert into public.note_music(id,title,artist,active) values
 ('fab00000-0000-4000-8000-000000000001','Fixture','Test',true),
 ('fab00000-0000-4000-8000-000000000002','Hidden','Test',false);
set local role authenticated;
do $$
declare
  a uuid:='deed0000-0000-4000-8000-000000000001';
  b uuid:='deed0000-0000-4000-8000-000000000002';
  c uuid:='deed0000-0000-4000-8000-000000000003';
  photo text:=encode(decode('ffd8ff'||repeat('ab',85)||'ffd9','hex'),'base64');
  item jsonb; note jsonb; reply jsonb; denied boolean;
begin
  assert not has_table_privilege('authenticated','private.moments','select');
  assert not has_table_privilege('authenticated','public.note_music','insert');
  assert (select count(*) from public.note_music where artist='Test')=1;
  assert not has_function_privilege('anon','public.inbox_moments(text,jsonb)','execute');
  perform set_config('request.jwt.claim.sub',a::text,true);
  insert into public.social_friend_requests(sender_id,receiver_id) values(a,b),(a,c);
  perform set_config('request.jwt.claim.sub',b::text,true);
  update public.social_friend_requests set status='accepted' where receiver_id=b;
  perform set_config('request.jwt.claim.sub',c::text,true);
  update public.social_friend_requests set status='accepted' where receiver_id=c;
  perform set_config('request.jwt.claim.sub',a::text,true);
  assert jsonb_array_length(public.inbox_moments('friends'))=2;
  perform public.inbox_moments('circle',jsonb_build_object('peer',b,'close',true));
  item:=public.inbox_moments('publish',jsonb_build_object('kind','instant','once',true,'audience','close','photo',photo,'preview',photo));
  note:=public.inbox_moments('publish','{"kind":"note","body":"Hello","audience":"friends","track":"luna"}');
  assert public.inbox_moments('archive')->0->>'preview' is not null;
  perform public.inbox_moments('edit',note||'{"theme":11,"track":"bloom","gif":"flower","audience":"friends"}');
  assert exists(select from jsonb_array_elements(public.inbox_moments('feed')) f where f->>'gif'='flower'
    and f->>'track'='bloom' and f->>'theme'='11');
  denied:=false;
  begin
    perform public.inbox_moments('edit',note||'{"theme":12,"body":"out of range","audience":"friends"}');
  exception when check_violation then denied:=true; end;
  assert denied;
  perform set_config('request.jwt.claim.sub',c::text,true);
  assert jsonb_array_length(public.inbox_moments('feed'))=1;
  denied:=false;
  begin perform public.inbox_moments('open',item); exception when others then denied:=true; end;
  assert denied;
  perform set_config('request.jwt.claim.sub',a::text,true);
  perform public.inbox_moments('edit',note||'{"body":"👍","theme":2,"audience":"close","gif":"moon","track":"catalog:fab00000-0000-4000-8000-000000000001"}');
  perform set_config('request.jwt.claim.sub',c::text,true);
  assert public.inbox_moments('feed')='[]';
  perform set_config('request.jwt.claim.sub',b::text,true);
  assert public.inbox_moments('archive')='[]';
  assert jsonb_array_length(public.inbox_moments('feed'))=2;
  assert exists(select from jsonb_array_elements(public.inbox_moments('feed')) f where f->>'gif'='moon' and f->>'song'='Fixture · Test');
  assert not exists(select from jsonb_array_elements(public.inbox_moments('feed')) f where f?'photo' or f->>'preview' is not null);
  assert (public.inbox_moments('open',item)->>'photo')=replace(photo,chr(10),'');
  denied:=false;
  begin perform public.inbox_moments('open',item); exception when others then denied:=true; end;
  assert denied;
  denied:=false;
  begin perform public.inbox_moments('delete',note); exception when others then denied:=true; end;
  assert denied;
  reply:=public.inbox_moments('reply',item||'{"body":"test"}');
  assert reply->>'room' is not null;
  assert public.inbox_moments('react',note||'{"reaction":"❤️"}')=reply;
  assert (select count(*) from public.chat_messages where conversation_id=(reply->>'room')::uuid)=2;
  assert (select count(*) from public.moment_signals)=1;
  insert into public.social_user_relations(actor_id,target_id,relation_type) values(b,a,'block');
  assert public.inbox_moments('feed')='[]';
  perform set_config('request.jwt.claim.sub',a::text,true);
  perform public.inbox_moments('delete',note);
  perform public.inbox_moments('publish','{"kind":"note","body":"World","audience":"friends"}');
end $$;
reset role;
update private.moments set expires_at=now()-interval '1 minute' where owner_id='deed0000-0000-4000-8000-000000000001';
set local role authenticated;
do $$
begin
  perform set_config('request.jwt.claim.sub','deed0000-0000-4000-8000-000000000001',true);
  assert public.inbox_moments('feed')='[]';
  assert public.inbox_moments('open',public.inbox_moments('archive')->0)->>'photo' is not null;
  perform set_config('request.jwt.claim.sub','deed0000-0000-4000-8000-000000000003',true);
  assert public.inbox_moments('feed')='[]';
end $$;
rollback;
