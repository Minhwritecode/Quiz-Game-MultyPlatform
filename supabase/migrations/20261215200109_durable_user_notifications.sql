-- Persist admin announcements so they arrive after a recipient reconnects.
create or replace function public.publish_admin_notification(
  p_user_id uuid,
  p_kind text,
  p_title text,
  p_body text,
  p_action_route text default '/'
) returns table(id uuid, created_at timestamptz)
language plpgsql security definer set search_path = '' as $$
declare
  caller_id uuid := auth.uid();
begin
  if caller_id is null or not exists (
    select 1 from public.profiles p where p.id = caller_id and p.role = 'superadmin'
  ) then
    raise exception 'Administrator access required' using errcode = '42501';
  end if;
  if p_kind is null or p_kind not in ('system', 'gift', 'friend', 'duel', 'streak', 'update')
      or nullif(trim(p_title), '') is null then
    raise exception 'Invalid notification';
  end if;
  if p_user_id is not null and not exists(select 1 from auth.users u where u.id = p_user_id) then
    raise exception 'Notification recipient does not exist';
  end if;

  return query insert into public.user_notifications(user_id, kind, title, body, action_route)
    values (p_user_id, p_kind, trim(p_title), coalesce(p_body, ''), coalesce(p_action_route, '/'))
    returning user_notifications.id, user_notifications.created_at;
end;
$$;
revoke all on function public.publish_admin_notification(uuid, text, text, text, text) from public, anon;
grant execute on function public.publish_admin_notification(uuid, text, text, text, text) to authenticated;
grant select on public.user_notifications to authenticated;
revoke update on public.user_notifications from authenticated, anon;
grant update (read) on public.user_notifications to authenticated;
revoke insert, delete on public.user_notifications from authenticated, anon;

create table if not exists public.user_notification_reads (
  notification_id uuid not null references public.user_notifications(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  read_at timestamptz not null default now(),
  primary key (notification_id, user_id)
);
alter table public.user_notification_reads enable row level security;
drop policy if exists "users read own notification receipts" on public.user_notification_reads;
create policy "users read own notification receipts"
  on public.user_notification_reads for select to authenticated using (auth.uid() = user_id);
grant select on public.user_notification_reads to authenticated;
revoke insert, update, delete on public.user_notification_reads from authenticated, anon;

create or replace function public.mark_user_notifications_read(p_notification_ids uuid[])
returns integer
language plpgsql security definer set search_path = '' as $$
declare
  caller_id uuid := auth.uid();
  changed integer;
begin
  if caller_id is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;
  insert into public.user_notification_reads(notification_id, user_id, read_at)
  select distinct n.id, caller_id, now()
  from public.user_notifications n
  where n.id = any(coalesce(p_notification_ids, '{}'::uuid[]))
    and (n.user_id is null or n.user_id = caller_id)
  on conflict (notification_id, user_id) do update set read_at = excluded.read_at;
  get diagnostics changed = row_count;
  return changed;
end;
$$;
revoke all on function public.mark_user_notifications_read(uuid[]) from public, anon;
grant execute on function public.mark_user_notifications_read(uuid[]) to authenticated;

do $$ begin
  if not exists(select 1 from pg_publication_tables where pubname='supabase_realtime'
      and schemaname='public' and tablename='user_notifications') then
    alter publication supabase_realtime add table public.user_notifications;
  end if;
end $$;
