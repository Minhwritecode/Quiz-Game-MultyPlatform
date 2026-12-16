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
