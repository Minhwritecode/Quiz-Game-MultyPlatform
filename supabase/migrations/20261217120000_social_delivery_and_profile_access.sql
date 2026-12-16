-- Durable social alerts, native push registration and privacy-aware profile reads.
alter table public.user_notifications
  drop constraint if exists user_notifications_kind_check;
alter table public.user_notifications
  add constraint user_notifications_kind_check
    check (kind in ('system', 'gift', 'friend', 'follow', 'follow_request', 'friend_request', 'friend_accepted', 'duel', 'streak', 'update', 'message'));
alter table public.user_notifications
  add column if not exists created_by uuid references auth.users(id) on delete set null,
  add column if not exists source_id uuid,
  add column if not exists dedupe_key text,
  add column if not exists push_sent_at timestamptz;
create unique index if not exists user_notifications_dedupe_idx
  on public.user_notifications(dedupe_key) where dedupe_key is not null;

create table if not exists public.user_push_tokens (
  user_id uuid not null references auth.users(id) on delete cascade,
  expo_push_token text primary key,
  device_name text,
  updated_at timestamptz not null default now()
);
alter table public.user_push_tokens enable row level security;
drop policy if exists "users manage own push tokens" on public.user_push_tokens;
create policy "users manage own push tokens" on public.user_push_tokens
  for all to authenticated using (auth.uid() = user_id) with check (auth.uid() = user_id);
revoke all on public.user_push_tokens from public, anon;
revoke all on public.user_push_tokens from authenticated;
create or replace function public.register_user_push_token(p_token text, p_device_name text default null)
returns boolean language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid();
begin
  if uid is null or p_token !~ '^ExponentPushToken\[[^]]+\]$' then return false; end if;
  insert into public.user_push_tokens(user_id, expo_push_token, device_name, updated_at)
    values(uid, p_token, left(p_device_name, 120), now())
    on conflict(expo_push_token) do update set user_id=excluded.user_id, device_name=excluded.device_name, updated_at=now();
  return true;
end;
$$;
create or replace function public.unregister_user_push_token(p_token text)
returns boolean language plpgsql security definer set search_path = '' as $$
begin
  delete from public.user_push_tokens where user_id=auth.uid() and expo_push_token=p_token;
  return true;
end;
$$;
revoke all on function public.register_user_push_token(text,text) from public, anon;
revoke all on function public.unregister_user_push_token(text) from public, anon;
grant execute on function public.register_user_push_token(text,text) to authenticated;
grant execute on function public.unregister_user_push_token(text) to authenticated;

create or replace function public.can_view_social_profile(p_owner uuid, p_viewer uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.profiles p
    where p.id = p_owner and p.account_status = 'active' and not p.is_suspended
      and (not p.is_private or p_viewer = p_owner
        or exists (select 1 from public.social_follows f where f.follower_id = p_viewer and f.following_id = p_owner and f.status = 'accepted')
        or exists (select 1 from public.social_friend_requests fr where fr.status = 'accepted'
          and ((fr.sender_id = p_owner and fr.receiver_id = p_viewer) or (fr.sender_id = p_viewer and fr.receiver_id = p_owner))))
      and (p_viewer is null or not public.are_users_blocked(p_owner, p_viewer))
  );
$$;
revoke all on function public.can_view_social_profile(uuid, uuid) from public, anon, authenticated;
grant execute on function public.can_view_social_profile(uuid, uuid) to anon, authenticated;

create or replace function public.get_social_profile(p_profile_id uuid)
returns table (
  id uuid, display_name text, avatar_url text, cover_url text, bio text,
  university text, major text, interests text[], location_area text, website_url text,
  reputation_score integer, is_private boolean, show_online_status boolean,
  profile_views_count integer, can_view_content boolean
)
language sql stable security definer set search_path = '' as $$
  select p.id, p.display_name, p.avatar_url,
    case when public.can_view_social_profile(p.id, auth.uid()) then p.cover_url else null end,
    case when public.can_view_social_profile(p.id, auth.uid()) then p.bio else '' end,
    case when public.can_view_social_profile(p.id, auth.uid()) then p.university else '' end,
    case when public.can_view_social_profile(p.id, auth.uid()) then p.major else '' end,
    case when public.can_view_social_profile(p.id, auth.uid()) then p.interests else '{}'::text[] end,
    case when public.can_view_social_profile(p.id, auth.uid()) then p.location_area else '' end,
    case when public.can_view_social_profile(p.id, auth.uid()) then p.website_url else '' end,
    p.reputation_score, p.is_private, p.show_online_status, p.profile_views_count,
    public.can_view_social_profile(p.id, auth.uid())
  from public.profiles p
  where p.id = p_profile_id and p.account_status = 'active' and not p.is_suspended
    and (not p.is_private or auth.uid() is not null)
    and (auth.uid() is null or not public.are_users_blocked(p.id, auth.uid()));
$$;
revoke all on function public.get_social_profile(uuid) from public;
grant execute on function public.get_social_profile(uuid) to anon, authenticated;

create or replace function public.can_view_social_post(p public.social_posts, viewer uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select case
    when viewer is not null and p.author_id = viewer then p.lifecycle_status <> 'removed'
    when p.lifecycle_status <> 'published' then false
    when p.expires_at is not null and p.expires_at <= now() then false
    when viewer is not null and public.are_users_blocked(p.author_id, viewer) then false
    when p.audience = 'public' and p.community_id is null then public.can_view_social_profile(p.author_id, viewer)
    when p.community_id is not null then public.has_community_access(p.community_id, viewer)
    when viewer is null then false
    when p.audience = 'only_me' then false
    when p.audience = 'selected' then viewer = any(p.selected_audience_ids)
    when p.audience = 'followers' then exists (select 1 from public.social_follows f where f.follower_id = viewer and f.following_id = p.author_id and f.status = 'accepted')
    when p.audience = 'close_friends' then exists (select 1 from public.social_follows f where f.follower_id = viewer and f.following_id = p.author_id and f.status = 'accepted' and f.is_close_friend)
    when p.audience = 'friends' then exists (select 1 from public.user_friends uf where uf.user_id = p.author_id and uf.friend_id = viewer)
      or exists (select 1 from public.social_friend_requests fr where fr.status = 'accepted' and ((fr.sender_id = p.author_id and fr.receiver_id = viewer) or (fr.sender_id = viewer and fr.receiver_id = p.author_id)))
    else false end;
$$;

drop policy if exists "read active 24h or pinned or own stories" on public.social_stories;
create policy "read active stories visible by profile privacy" on public.social_stories
  for select using (
    (auth.uid() = author_id)
    or ((expires_at > now() or pinned_on_profile)
      and public.can_view_social_profile(author_id, auth.uid()))
  );

create or replace function public.notify_social_relation_change()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  target_user uuid;
  notice_kind text;
  notice_title text;
  notice_body text;
  route text;
  dedupe text;
begin
  if tg_table_name = 'social_follows' then
    if tg_op = 'INSERT' then
      target_user := new.following_id;
      notice_kind := case when new.status = 'pending' then 'follow_request' else 'follow' end;
      notice_title := case when new.status = 'pending' then 'Yêu cầu theo dõi mới' else 'Có người mới theo dõi bạn' end;
      notice_body := case when new.status = 'pending' then 'Một người dùng muốn theo dõi tài khoản của bạn.' else 'Một người dùng đã bắt đầu theo dõi bạn.' end;
      dedupe := 'follow:' || new.follower_id || ':' || new.following_id || ':' || new.status || ':' || new.created_at::text;
    elsif old.status = 'pending' and new.status = 'accepted' then
      target_user := new.follower_id; notice_kind := 'follow';
      notice_title := 'Yêu cầu theo dõi được chấp nhận';
      notice_body := 'Tài khoản bạn muốn theo dõi đã chấp nhận yêu cầu.';
      dedupe := 'follow-accepted:' || new.follower_id || ':' || new.following_id;
    else return new; end if;
    route := '/user/' || case when target_user = new.following_id then new.follower_id else new.following_id end;
    insert into public.user_notifications(user_id, created_by, source_id, dedupe_key, kind, title, body, action_route)
      values (target_user, auth.uid(), null, dedupe, notice_kind, notice_title, notice_body, route)
      on conflict (dedupe_key) where dedupe_key is not null do nothing;
    return new;
  end if;

  if tg_op = 'UPDATE' and old.status = 'pending' and new.status = 'accepted' then
    target_user := new.sender_id; notice_kind := 'friend_accepted';
    notice_title := 'Lời mời kết bạn được chấp nhận'; notice_body := 'Lời mời kết bạn của bạn đã được chấp nhận.';
    dedupe := 'friend-accepted:' || new.id;
    route := '/user/' || new.receiver_id;
  elsif tg_op = 'INSERT' and new.status = 'pending' then
    target_user := new.receiver_id; notice_kind := 'friend_request';
    notice_title := 'Lời mời kết bạn mới'; notice_body := 'Một người dùng đã gửi lời mời kết bạn.';
    dedupe := 'friend-request:' || new.id || ':' || new.updated_at::text;
    route := '/user/' || new.sender_id;
  elsif tg_op = 'UPDATE' then
    if old.status not in ('rejected', 'cancelled') or new.status <> 'pending' then return new; end if;
    target_user := new.receiver_id; notice_kind := 'friend_request';
    notice_title := 'Lời mời kết bạn mới'; notice_body := 'Một người dùng đã gửi lời mời kết bạn.';
    dedupe := 'friend-request:' || new.id || ':' || new.updated_at::text;
    route := '/user/' || new.sender_id;
  else return new; end if;
  insert into public.user_notifications(user_id, created_by, source_id, dedupe_key, kind, title, body, action_route)
    values (target_user, auth.uid(), null, dedupe, notice_kind, notice_title, notice_body, route)
    on conflict (dedupe_key) where dedupe_key is not null do nothing;
  return new;
end;
$$;
drop trigger if exists social_follow_notification on public.social_follows;
create trigger social_follow_notification after insert or update on public.social_follows
  for each row execute function public.notify_social_relation_change();
drop trigger if exists social_friend_notification on public.social_friend_requests;
create trigger social_friend_notification after insert or update on public.social_friend_requests
  for each row execute function public.notify_social_relation_change();

create or replace function public.notify_chat_message_recipients()
returns trigger language plpgsql security definer set search_path = '' as $$
declare member record;
begin
  for member in
    select cm.user_id from public.chat_conversation_members cm
    where cm.conversation_id = new.conversation_id and cm.user_id <> new.sender_id
      and cm.request_state = 'accepted' and not cm.is_muted
      and not public.are_users_blocked(new.sender_id, cm.user_id)
  loop
    insert into public.user_notifications(user_id, created_by, source_id, dedupe_key, kind, title, body, action_route)
      values (member.user_id, new.sender_id, new.id,
        'chat:' || new.id || ':' || member.user_id, 'message',
        coalesce(nullif(new.sender_name_snapshot, ''), 'Tin nhắn mới'),
        left(coalesce(nullif(new.content, ''), 'Bạn vừa nhận được nội dung mới trong cuộc trò chuyện.'), 180),
        '/messages?convId=' || new.conversation_id)
      on conflict (dedupe_key) where dedupe_key is not null do nothing;
  end loop;
  return new;
end;
$$;
drop trigger if exists chat_message_notification on public.chat_messages;
create trigger chat_message_notification after insert on public.chat_messages
  for each row execute function public.notify_chat_message_recipients();

create or replace function public.publish_admin_notification(
  p_user_id uuid, p_kind text, p_title text, p_body text, p_action_route text default '/')
returns table(id uuid, created_at timestamptz)
language plpgsql security definer set search_path = '' as $$
declare caller_id uuid := auth.uid();
begin
  if caller_id is null or not exists(select 1 from public.profiles p where p.id=caller_id and p.role='superadmin') then
    raise exception 'Administrator access required' using errcode='42501';
  end if;
  if p_kind not in ('system','gift','friend','follow','follow_request','friend_request','friend_accepted','duel','streak','update','message') or nullif(trim(p_title),'') is null then
    raise exception 'Invalid notification';
  end if;
  if p_user_id is not null and not exists(select 1 from auth.users u where u.id=p_user_id) then raise exception 'Invalid recipient'; end if;
  return query insert into public.user_notifications(user_id, created_by, kind, title, body, action_route)
    values (p_user_id, caller_id, p_kind, trim(p_title), coalesce(p_body,''), coalesce(p_action_route,'/'))
    returning user_notifications.id, user_notifications.created_at;
end;
$$;
revoke all on function public.publish_admin_notification(uuid,text,text,text,text) from public, anon;
grant execute on function public.publish_admin_notification(uuid,text,text,text,text) to authenticated;

create or replace function public.send_admin_gift_with_notification(
  p_user_id uuid, p_recipient_name text, p_gift_type text, p_title text, p_message text, p_payload jsonb default '{}'::jsonb
) returns table(gift_id uuid, notification_id uuid)
language plpgsql security definer set search_path = '' as $$
declare caller_id uuid := auth.uid(); new_gift uuid; new_notification uuid;
begin
  if caller_id is null or not exists(select 1 from public.profiles p where p.id=caller_id and p.role='superadmin') then
    raise exception 'Administrator access required' using errcode='42501';
  end if;
  if p_user_id is null or not exists(select 1 from auth.users u where u.id=p_user_id)
      or p_gift_type not in ('question_set','study_document','vip_days','streak_freeze')
      or nullif(trim(p_title),'') is null then raise exception 'Invalid gift'; end if;
  insert into public.admin_gifts(recipient_id, recipient_name, gift_type, title, message, payload)
    values(p_user_id, coalesce(nullif(trim(p_recipient_name),''),'Học giả'), p_gift_type, trim(p_title), coalesce(p_message,''), coalesce(p_payload,'{}'::jsonb))
    returning id into new_gift;
  insert into public.user_notifications(user_id, created_by, kind, title, body, action_route)
    values(p_user_id, caller_id, 'gift', '🎁 Quà tặng từ Admin: ' || trim(p_title),
      coalesce(nullif(p_message,''), 'Quản trị viên đã gửi tặng bạn "' || trim(p_title) || '". Mở Hồ sơ để nhận ngay!'), '/profile')
    returning id into new_notification;
  return query select new_gift, new_notification;
end;
$$;
revoke all on function public.send_admin_gift_with_notification(uuid,text,text,text,text,jsonb) from public, anon;
grant execute on function public.send_admin_gift_with_notification(uuid,text,text,text,text,jsonb) to authenticated;
