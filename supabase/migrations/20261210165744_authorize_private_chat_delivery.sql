-- Existing creators may predate the membership row. Preserve their conversations.
insert into public.chat_conversation_members (conversation_id, user_id, role)
select id, created_by, 'owner' from public.chat_conversations where created_by is not null
on conflict (conversation_id, user_id) do nothing;

create or replace function public.is_conversation_member(p_conv_id uuid, p_uid uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select p_uid = (select auth.uid()) and exists (
    select 1 from public.chat_conversation_members
    where conversation_id = p_conv_id and user_id = p_uid
  );
$$;
revoke all on function public.is_conversation_member(uuid, uuid) from public, anon;
grant execute on function public.is_conversation_member(uuid, uuid) to authenticated;

-- Roster changes are explicit. Sending a message must never recreate a removed membership.
drop policy "manage conversation membership" on public.chat_conversation_members;
create policy "creator invites chat members" on public.chat_conversation_members for insert to authenticated
with check (exists (select 1 from public.chat_conversations c
  where c.id = conversation_id and c.created_by = (select auth.uid())));
create policy "members manage own inbox preferences" on public.chat_conversation_members for update to authenticated
using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "leave or remove chat membership" on public.chat_conversation_members for delete to authenticated
using (user_id = (select auth.uid()) or exists (
  select 1 from public.chat_conversations c where c.id = conversation_id and c.created_by = (select auth.uid())
));

revoke all on public.chat_conversations, public.chat_conversation_members, public.chat_messages from public, anon, authenticated;
grant select, insert on public.chat_conversations to authenticated;
grant update (title, avatar_url, topic, announcement, pinned_message_id, updated_at)
  on public.chat_conversations to authenticated;
grant select, insert, delete on public.chat_conversation_members to authenticated;
grant update (request_state, is_pinned, is_muted, last_read_at) on public.chat_conversation_members to authenticated;
grant select, insert on public.chat_messages to authenticated;
grant update (content, attachments, shared_post_snapshot, poll_snapshot, quiz_card, reply_snapshot,
  reactions_map, is_edited, is_recalled, delivery_status, updated_at) on public.chat_messages to authenticated;

alter policy "senders edit or recall own messages" on public.chat_messages
using (sender_id = (select auth.uid()) and public.is_conversation_member(conversation_id, (select auth.uid())))
with check (sender_id = (select auth.uid()) and public.is_conversation_member(conversation_id, (select auth.uid())));

-- Create the conversation and roster in one transaction. A retry only checks membership.
create function public.ensure_chat_conversation(
  p_id uuid, p_kind text, p_title text, p_avatar text, p_members uuid[]
) returns boolean language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid();
begin
  if uid is null or not (uid = any(coalesce(p_members, '{}'::uuid[]))) then return false; end if;
  insert into public.chat_conversations (id, kind, title, avatar_url, created_by)
  values (p_id, p_kind, p_title, p_avatar, uid) on conflict (id) do nothing;
  if found then
    insert into public.chat_conversation_members (conversation_id, user_id, role)
    select distinct p_id, member_id, case when member_id = uid then 'owner' else 'member' end
    from unnest(p_members) as members(member_id);
  end if;
  return public.is_conversation_member(p_id, uid);
end;
$$;
revoke all on function public.ensure_chat_conversation(uuid, text, text, text, uuid[]) from public, anon;
grant execute on function public.ensure_chat_conversation(uuid, text, text, text, uuid[]) to authenticated;

do $$ begin
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime'
      and schemaname = 'public' and tablename = 'chat_messages') then
    alter publication supabase_realtime add table public.chat_messages;
  end if;
end $$;

-- Chat uploads have their own private bucket. The path starts with the conversation and sender UUIDs.
insert into storage.buckets (id, name, public, file_size_limit)
values ('papyrus-chat', 'papyrus-chat', false, 52428800);

create policy "members read chat media" on storage.objects for select to authenticated
using (bucket_id = 'papyrus-chat' and exists (
  select 1 from public.chat_conversation_members m
  where m.user_id = (select auth.uid()) and m.conversation_id::text = (storage.foldername(name))[1]
));
create policy "members upload chat media" on storage.objects for insert to authenticated
with check (bucket_id = 'papyrus-chat' and (storage.foldername(name))[2] = (select auth.uid())::text
  and exists (select 1 from public.chat_conversation_members m
    where m.user_id = (select auth.uid()) and m.conversation_id::text = (storage.foldername(name))[1]));
create policy "members update own chat media" on storage.objects for update to authenticated
using (bucket_id = 'papyrus-chat' and owner = (select auth.uid()))
with check (bucket_id = 'papyrus-chat' and (storage.foldername(name))[2] = (select auth.uid())::text
  and exists (select 1 from public.chat_conversation_members m
    where m.user_id = (select auth.uid()) and m.conversation_id::text = (storage.foldername(name))[1]));

-- Signed-in learners can still discover and explicitly join a live room.
create function public.open_live_chat_rooms() returns table(id uuid, title text)
language sql stable security definer set search_path = '' as $$
  select c.id, c.title from public.chat_conversations c
  where (select auth.uid()) is not null and c.kind = 'live_room'
    and not public.is_conversation_member(c.id, (select auth.uid()))
  order by c.updated_at desc limit 50;
$$;
create function public.join_live_chat_room(p_id uuid) returns boolean
language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid();
begin
  if uid is null then return false; end if;
  insert into public.chat_conversation_members (conversation_id, user_id)
  select c.id, uid from public.chat_conversations c where c.id = p_id and c.kind = 'live_room'
  on conflict (conversation_id, user_id) do nothing;
  return public.is_conversation_member(p_id, uid);
end;
$$;
revoke all on function public.open_live_chat_rooms(), public.join_live_chat_room(uuid) from public, anon;
grant execute on function public.open_live_chat_rooms(), public.join_live_chat_room(uuid) to authenticated;
