-- Upgrade clients first. There is no authoritative ranked match behind this legacy RPC.
revoke execute on function public.record_duel_result(text,boolean,text,integer,integer,integer,numeric,integer,integer,text)
  from public,anon,authenticated;
revoke update on public.profiles from public,anon,authenticated;
revoke update(role,membership_tier,is_suspended,account_status,elo_rating,total_score)
  on public.profiles from public,anon,authenticated;
grant update(display_name,avatar_url,cover_url,bio,university,major,interests,location_area,website_url,is_private,show_online_status)
  on public.profiles to authenticated;

-- Two pending requests in opposite directions must not race. Preserve existing data.
create or replace function public.guard_social_edge() returns trigger
language plpgsql security definer set search_path='' as $$
declare u uuid:=auth.uid(); a uuid; b uuid; private_target boolean;
begin
  if tg_table_name='social_friend_requests' then
    a:=new.sender_id; b:=new.receiver_id;
    if tg_op='INSERT' then
      if u is distinct from a or new.status <> 'pending' then raise exception 'Invalid sender'; end if;
    elsif (new.id,new.sender_id,new.receiver_id) is distinct from (old.id,old.sender_id,old.receiver_id)
      or not ((u=b and old.status='pending' and new.status in ('accepted','rejected'))
        or (u=a and old.status in ('cancelled','rejected') and new.status='pending')) then
      raise exception 'Invalid request transition';
    end if;
  else
    a:=new.follower_id; b:=new.following_id;
    if tg_op='INSERT' then
      if u is distinct from a then raise exception 'Invalid follower'; end if;
    elsif (new.follower_id,new.following_id) is distinct from (old.follower_id,old.following_id)
      or (new.status<>old.status and not (u=b and old.status='pending' and new.status='accepted'))
      or (new.is_close_friend<>old.is_close_friend and u<>a) then raise exception 'Invalid follow transition'; end if;
  end if;
  perform pg_advisory_xact_lock(hashtextextended(least(a,b)::text||greatest(a,b)::text,0));
  select is_private into private_target from public.profiles where id=b and account_status='active' and not is_suspended;
  if not found or u is null or u not in (a,b) or public.are_users_blocked(a,b) then raise exception 'Relationship unavailable'; end if;
  if tg_table_name='social_follows' then
    if tg_op='INSERT' and private_target and new.status<>'pending' then raise exception 'Approval required'; end if;
  elsif new.status='pending' and exists(select from public.social_friend_requests
    where sender_id=b and receiver_id=a and status in ('pending','accepted')) then raise exception 'Request already exists'; end if;
  return new;
end;
$$;
revoke all on function public.guard_social_edge() from public,anon,authenticated;
create trigger validate_friend_request before insert or update on public.social_friend_requests
  for each row execute function public.guard_social_edge();
create trigger validate_follow before insert or update on public.social_follows
  for each row execute function public.guard_social_edge();

create or replace function public.remove_blocked_edges() returns trigger
language plpgsql security definer set search_path='' as $$
declare a uuid:=new.actor_id; b uuid:=new.target_id;
begin
  if new.relation_type='block' then
    perform pg_advisory_xact_lock(hashtextextended(least(a,b)::text||greatest(a,b)::text,0));
    delete from public.social_follows where (follower_id,following_id) in ((a,b),(b,a));
    delete from public.social_friend_requests where (sender_id,receiver_id) in ((a,b),(b,a));
  end if;
  return new;
end;
$$;
revoke all on function public.remove_blocked_edges() from public,anon,authenticated;
create trigger remove_blocked_edges after insert on public.social_user_relations
  for each row execute function public.remove_blocked_edges();

-- Use the existing RLS helper for message, roster and attachment reads.
create or replace function public.is_conversation_member(p_conv_id uuid, p_uid uuid)
returns boolean language sql stable security definer set search_path='' as $$
  select p_uid=auth.uid() and exists(
    select from public.chat_conversation_members m join public.chat_conversations c on c.id=m.conversation_id
    where m.conversation_id=p_conv_id and m.user_id=p_uid and (c.kind<>'direct' or
      ((select count(*) from public.chat_conversation_members where conversation_id=p_conv_id)=2
       and not exists(select from public.chat_conversation_members other where other.conversation_id=p_conv_id
          and public.are_users_blocked(p_uid,other.user_id)))))
$$;
revoke all on function public.is_conversation_member(uuid,uuid) from public,anon;
grant execute on function public.is_conversation_member(uuid,uuid) to authenticated;

-- Clients cannot extend a direct roster or bypass pair validation via raw INSERT.
revoke insert on public.chat_conversations,public.chat_conversation_members from authenticated;
create or replace function public.ensure_chat_conversation(
  p_id uuid, p_kind text, p_title text, p_avatar text, p_members uuid[]
) returns boolean language plpgsql security definer set search_path='' as $$
declare uid uuid:=auth.uid(); peer uuid; roster uuid[];
begin
  select array_agg(distinct id order by id) into roster from unnest(p_members) id where id is not null;
  if uid is null or not coalesce(uid=any(roster),false) then return false; end if;
  if p_kind='direct' then
    if cardinality(roster)<>2 then return false; end if;
    peer:=case when roster[1]=uid then roster[2] else roster[1] end;
    perform pg_advisory_xact_lock(hashtextextended(roster[1]::text||roster[2]::text,0));
    if public.are_users_blocked(peer,uid) or exists (
      select from public.chat_conversations c where kind='direct' and id<>p_id and
        exists(select from public.chat_conversation_members where conversation_id=c.id and user_id=uid)
        and exists(select from public.chat_conversation_members where conversation_id=c.id and user_id=peer)
    ) then return false; end if;
  end if;
  insert into public.chat_conversations(id,kind,title,avatar_url,created_by)
    values(p_id,p_kind,p_title,p_avatar,uid) on conflict(id) do nothing;
  if found then
    insert into public.chat_conversation_members(conversation_id,user_id,role)
      select p_id,id,case when id=uid then 'owner' else 'member' end from unnest(roster) id;
  end if;
  return public.is_conversation_member(p_id,uid) and exists(select from public.chat_conversations
    where id=p_id and kind=p_kind) and (p_kind<>'direct' or exists(select from public.chat_conversation_members
      where conversation_id=p_id and user_id=peer));
end;
$$;
revoke all on function public.ensure_chat_conversation(uuid,text,text,text,uuid[]) from public,anon;
grant execute on function public.ensure_chat_conversation(uuid,text,text,text,uuid[]) to authenticated;

revoke insert,update on public.social_moderation_cases from public,anon,authenticated;
grant insert(id,reporter_id,target_type,target_id,target_owner_id,reason,details,workflow_status)
  on public.social_moderation_cases to authenticated;
grant update(appeal_reason) on public.social_moderation_cases to authenticated;
alter policy "authenticated submit moderation report" on public.social_moderation_cases
  with check (auth.uid()=reporter_id and workflow_status in ('reported','pending_review'));

-- Roster titles are private as well. Restrictive policy also covers the creator's old access path.
create policy direct_chat_visibility on public.chat_conversations as restrictive
  for select to authenticated using (kind <> 'direct' or public.is_conversation_member(id,auth.uid()));
