-- Remember who shared a direct room so leaving it does not invalidate a block.
create table private.direct_chat_participants (
  conversation_id uuid not null references public.chat_conversations(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  primary key (conversation_id, user_id)
);
revoke all on private.direct_chat_participants from public, anon, authenticated;

insert into private.direct_chat_participants
select c.id, m.user_id from public.chat_conversations c
join public.chat_conversation_members m on m.conversation_id = c.id where c.kind = 'direct'
union
select id, created_by from public.chat_conversations where kind = 'direct' and created_by is not null
union
select c.id, m.sender_id from public.chat_conversations c
join public.chat_messages m on m.conversation_id = c.id where c.kind = 'direct' and m.sender_id is not null;

create function private.remember_direct_chat_member() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into private.direct_chat_participants
  select new.conversation_id, new.user_id from public.chat_conversations
  where id = new.conversation_id and kind = 'direct'
  on conflict do nothing;
  return new;
end;
$$;
revoke all on function private.remember_direct_chat_member() from public, anon, authenticated;
create trigger remember_direct_chat_member after insert on public.chat_conversation_members
for each row execute function private.remember_direct_chat_member();

create or replace function public.is_conversation_member(p_conv_id uuid, p_uid uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select p_uid = auth.uid() and exists (
    select from public.chat_conversation_members m
    where m.conversation_id = p_conv_id and m.user_id = p_uid
  ) and not exists (
    select from private.direct_chat_participants p
    join public.social_user_relations r on r.actor_id = p.user_id
    where p.conversation_id = p_conv_id and r.target_id = p_uid and r.relation_type = 'block'
  ) and not exists (
    select from public.chat_conversations c where c.id = p_conv_id and c.kind = 'direct'
    and (select count(*) from public.chat_conversation_members where conversation_id = c.id) > 2
  );
$$;

-- Storage also checks the caller's visible membership row before issuing a URL.
alter policy "members read conversation roster" on public.chat_conversation_members
using (public.is_conversation_member(conversation_id, auth.uid()) and (
  user_id = auth.uid() or not public.are_users_blocked(auth.uid(), user_id)
  or exists (select from public.chat_conversations c where c.id = conversation_id and c.kind <> 'direct')
));

create or replace function public.ensure_chat_conversation(
  p_id uuid, p_kind text, p_title text, p_avatar text, p_members uuid[]
) returns boolean language plpgsql security definer set search_path='' as $$
declare uid uuid:=auth.uid(); peer uuid; roster uuid[];
begin
  select array_agg(distinct id order by id) into roster from unnest(p_members) id where id is not null;
  if uid is null or not coalesce(uid=any(roster),false) then return false; end if;
  -- A retry authorizes the existing room without modifying its roster.
  if exists(select from public.chat_conversations where id=p_id) then
    return public.is_conversation_member(p_id,uid) and
      exists(select from public.chat_conversations where id=p_id and kind=p_kind);
  end if;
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
