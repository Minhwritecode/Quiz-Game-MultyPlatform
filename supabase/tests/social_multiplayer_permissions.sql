-- Disposable staging database only. Run as a fixture owner after all migrations.
begin;
do $$
declare field text;
begin
  foreach field in array array['role','membership_tier','elo_rating','total_score','is_suspended','account_status'] loop
    if has_column_privilege('authenticated','public.profiles',field,'UPDATE') then
      raise exception 'Unsafe column grant %', field;
    end if;
  end loop;
  if has_function_privilege('anon','public.sync_social_post_engagement(uuid,jsonb,jsonb,jsonb,text[])','EXECUTE')
    or has_function_privilege('authenticated','public.record_duel_result(text,boolean,text,integer,integer,integer,numeric,integer,integer,text)','EXECUTE')
    or has_table_privilege('anon','public.chat_messages','SELECT')
    or has_column_privilege('authenticated','public.social_moderation_cases','applied_action','UPDATE')
    or has_table_privilege('authenticated','public.chat_conversation_members','INSERT')
    or not exists(select from storage.buckets where id='papyrus-chat' and not public)
    then raise exception 'Unsafe social permissions'; end if;
  if public.merge_actor_reactions('{"like":["b","a"]}','{"heart":["a","forged"]}','a')
    <> '{"like":["b"],"heart":["a"]}'::jsonb then raise exception 'actor merge'; end if;
end $$;

insert into auth.users(id,raw_user_meta_data) values
 ('deed0000-0000-4000-8000-000000000001','{}'),
 ('deed0000-0000-4000-8000-000000000002','{}'),
 ('deed0000-0000-4000-8000-000000000003','{}');
update public.profiles set is_private=true where id='deed0000-0000-4000-8000-000000000001';
set local role authenticated;
select set_config('request.jwt.claim.sub','deed0000-0000-4000-8000-000000000001',true);
do $$
declare a uuid:=auth.uid(); b uuid:='deed0000-0000-4000-8000-000000000002'; cid uuid:='deed0000-0000-4000-8000-000000000004';
begin
  if not public.can_view_social_profile(a,a) or public.can_view_social_profile(a,null)
     or public.can_view_social_profile(a,b) then raise exception 'private profile'; end if;
  if not public.ensure_chat_conversation(cid,'direct','fixture',null,array[a,b]) then raise exception 'owner denied'; end if;
  if public.ensure_chat_conversation(gen_random_uuid(),'direct','duplicate',null,array[b,a]) then raise exception 'duplicate'; end if;
  insert into public.chat_messages(conversation_id,sender_id,content) values(cid,a,'fixture');
  perform set_config('request.jwt.claim.sub','deed0000-0000-4000-8000-000000000003',true);
  if exists(select from public.chat_messages where conversation_id=cid)
    or public.is_conversation_member(cid,a) or public.is_conversation_member(cid,auth.uid())
    then raise exception 'nonmember access'; end if;
  perform set_config('request.jwt.claim.sub',b::text,true);
  if not public.is_conversation_member(cid,b) then raise exception 'member denied'; end if;
  insert into public.social_user_relations(actor_id,target_id,relation_type) values(b,a,'block');
  if not public.is_conversation_member(cid,b) or not exists(select from public.chat_messages where conversation_id=cid)
    then raise exception 'blocker lost history'; end if;
  insert into public.chat_messages(conversation_id,sender_id,content) values(cid,b,'private note');
  perform set_config('request.jwt.claim.sub',a::text,true);
  if public.is_conversation_member(cid,a) or exists(select from public.chat_messages where conversation_id=cid)
    or exists(select from public.chat_conversation_members where conversation_id=cid)
    or public.ensure_chat_conversation(cid,'direct','retry',null,array[a,b])
    then raise exception 'blocked member retained access'; end if;
  begin
    insert into public.chat_messages(conversation_id,sender_id,content) values(cid,a,'denied');
    raise exception 'blocked member sent message';
  exception when insufficient_privilege then null;
  end;
  perform set_config('request.jwt.claim.sub',b::text,true);
  delete from public.chat_conversation_members where conversation_id=cid and user_id=b;
  perform set_config('request.jwt.claim.sub',a::text,true);
  if public.is_conversation_member(cid,a) then raise exception 'block lost when blocker left'; end if;
end $$;
rollback;
