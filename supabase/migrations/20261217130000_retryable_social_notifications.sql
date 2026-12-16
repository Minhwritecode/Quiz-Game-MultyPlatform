-- Re-notify when a rejected/cancelled relationship is submitted again.
create table if not exists public.user_web_push_subscriptions (
  user_id uuid not null references auth.users(id) on delete cascade,
  endpoint text primary key,
  subscription jsonb not null,
  updated_at timestamptz not null default now()
);
alter table public.user_web_push_subscriptions enable row level security;
drop policy if exists "users manage own web push subscriptions" on public.user_web_push_subscriptions;
create policy "users manage own web push subscriptions" on public.user_web_push_subscriptions
  for all to authenticated using (auth.uid() = user_id) with check (auth.uid() = user_id);
revoke all on public.user_web_push_subscriptions from public, anon, authenticated;

create or replace function public.register_user_web_push_subscription(p_endpoint text, p_subscription jsonb)
returns boolean language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid();
begin
  if uid is null or p_endpoint !~ '^https://.+' or length(p_endpoint) > 2048
      or p_subscription->>'endpoint' is distinct from p_endpoint
      or nullif(p_subscription->'keys'->>'p256dh','') is null
      or nullif(p_subscription->'keys'->>'auth','') is null then return false; end if;
  insert into public.user_web_push_subscriptions(user_id, endpoint, subscription, updated_at)
    values(uid, p_endpoint, p_subscription, now())
    on conflict(endpoint) do update set user_id=excluded.user_id, subscription=excluded.subscription, updated_at=now();
  return true;
end;
$$;
create or replace function public.unregister_user_web_push_subscription(p_endpoint text)
returns boolean language plpgsql security definer set search_path = '' as $$
begin
  delete from public.user_web_push_subscriptions where user_id=auth.uid() and endpoint=p_endpoint;
  return true;
end;
$$;
revoke all on function public.register_user_web_push_subscription(text,jsonb) from public, anon;
revoke all on function public.unregister_user_web_push_subscription(text) from public, anon;
grant execute on function public.register_user_web_push_subscription(text,jsonb) to authenticated;
grant execute on function public.unregister_user_web_push_subscription(text) to authenticated;

create or replace function public.touch_social_friend_request_updated_at()
returns trigger language plpgsql set search_path = '' as $$
begin
  new.updated_at := clock_timestamp();
  return new;
end;
$$;
drop trigger if exists social_friend_request_updated_at on public.social_friend_requests;
create trigger social_friend_request_updated_at before update on public.social_friend_requests
  for each row execute function public.touch_social_friend_request_updated_at();

create or replace function public.notify_social_relation_change()
returns trigger language plpgsql security definer set search_path = '' as $$
declare target_user uuid; notice_kind text; notice_title text; notice_body text; route text; dedupe text;
begin
  if tg_table_name = 'social_follows' then
    if tg_op = 'INSERT' then
      target_user := new.following_id;
      notice_kind := case when new.status = 'pending' then 'follow_request' else 'follow' end;
      notice_title := case when new.status = 'pending' then 'Yêu cầu theo dõi mới' else 'Có người mới theo dõi bạn' end;
      notice_body := case when new.status = 'pending' then 'Một người dùng muốn theo dõi tài khoản của bạn.' else 'Một người dùng đã bắt đầu theo dõi bạn.' end;
      dedupe := 'follow:' || new.follower_id || ':' || new.following_id || ':' || new.status || ':' || new.created_at::text;
    elsif tg_op = 'UPDATE' and old.status = 'pending' and new.status = 'accepted' then
      target_user := new.follower_id; notice_kind := 'follow';
      notice_title := 'Yêu cầu theo dõi được chấp nhận'; notice_body := 'Tài khoản bạn muốn theo dõi đã chấp nhận yêu cầu.';
      dedupe := 'follow-accepted:' || new.follower_id || ':' || new.following_id;
    else return new; end if;
    route := '/user/' || case when target_user = new.following_id then new.follower_id else new.following_id end;
    insert into public.user_notifications(user_id, created_by, source_id, dedupe_key, kind, title, body, action_route)
      values(target_user, auth.uid(), null, dedupe, notice_kind, notice_title, notice_body, route)
      on conflict (dedupe_key) where dedupe_key is not null do nothing;
    return new;
  end if;

  if tg_op = 'UPDATE' and old.status = 'pending' and new.status = 'accepted' then
    target_user := new.sender_id; notice_kind := 'friend_accepted';
    notice_title := 'Lời mời kết bạn được chấp nhận'; notice_body := 'Lời mời kết bạn của bạn đã được chấp nhận.';
    dedupe := 'friend-accepted:' || new.id; route := '/user/' || new.receiver_id;
  elsif tg_op = 'INSERT' and new.status = 'pending' then
    target_user := new.receiver_id; notice_kind := 'friend_request';
    notice_title := 'Lời mời kết bạn mới'; notice_body := 'Một người dùng đã gửi lời mời kết bạn.';
    dedupe := 'friend-request:' || new.id || ':' || new.updated_at::text; route := '/user/' || new.sender_id;
  elsif tg_op = 'UPDATE' then
    if old.status not in ('rejected', 'cancelled') or new.status <> 'pending' then return new; end if;
    target_user := new.receiver_id; notice_kind := 'friend_request';
    notice_title := 'Lời mời kết bạn mới'; notice_body := 'Một người dùng đã gửi lời mời kết bạn.';
    dedupe := 'friend-request:' || new.id || ':' || new.updated_at::text; route := '/user/' || new.sender_id;
  else return new; end if;

  insert into public.user_notifications(user_id, created_by, source_id, dedupe_key, kind, title, body, action_route)
    values(target_user, auth.uid(), null, dedupe, notice_kind, notice_title, notice_body, route)
    on conflict (dedupe_key) where dedupe_key is not null do nothing;
  return new;
end;
$$;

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
