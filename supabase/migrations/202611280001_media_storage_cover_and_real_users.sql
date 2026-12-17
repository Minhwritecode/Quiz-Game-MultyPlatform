-- Migration: 202611280001_media_storage_cover_and_real_users.sql
-- 1) Public `papyrus-media` Supabase Storage bucket + RLS policies for Covers, Avatars, Story Videos & Post Media
-- 2) Fix `public.profiles` grants/RLS & `private.sync_auth_profile` so cover_url, avatar_url, bio, university & directory work reliably
-- 3) Add `sync_social_story_engagement` & `update_my_profile_media` SECURITY DEFINER RPCs

-- =============================================================================
-- 1. Public Media Storage Bucket (`papyrus-media`)
-- =============================================================================
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'papyrus-media',
  'papyrus-media',
  true,
  52428800,
  array[
    'image/jpeg',
    'image/jpg',
    'image/png',
    'image/webp',
    'image/gif',
    'video/mp4',
    'video/webm',
    'video/quicktime',
    'video/x-m4v'
  ]
)
on conflict (id) do update
set
  public = true,
  file_size_limit = 52428800,
  allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "public read papyrus media" on storage.objects;
create policy "public read papyrus media"
  on storage.objects for select
  using (bucket_id = 'papyrus-media');

drop policy if exists "authenticated upload papyrus media" on storage.objects;
create policy "authenticated upload papyrus media"
  on storage.objects for insert to authenticated
  with check (bucket_id = 'papyrus-media');

drop policy if exists "authenticated update own papyrus media" on storage.objects;
create policy "authenticated update own papyrus media"
  on storage.objects for update to authenticated
  using (bucket_id = 'papyrus-media' and owner = auth.uid())
  with check (bucket_id = 'papyrus-media');

drop policy if exists "authenticated delete own papyrus media" on storage.objects;
create policy "authenticated delete own papyrus media"
  on storage.objects for delete to authenticated
  using (bucket_id = 'papyrus-media' and owner = auth.uid());

-- =============================================================================
-- 2. Unified Profiles Permissions, RLS & Non-Destructive Auth Trigger
-- =============================================================================
grant select on public.profiles to anon, authenticated;
grant insert, update (
  display_name,
  avatar_url,
  cover_url,
  bio,
  university,
  major,
  interests,
  location_area,
  website_url,
  is_private,
  allow_messages_from,
  allow_mentions_from,
  show_online_status,
  updated_at
) on public.profiles to authenticated;

drop policy if exists "authenticated read directory profiles" on public.profiles;
create policy "authenticated read directory profiles"
  on public.profiles for select
  using (true);

drop policy if exists "users insert own social profile" on public.profiles;
create policy "users insert own social profile"
  on public.profiles for insert to authenticated
  with check (id = (select auth.uid()));

drop policy if exists "users update own social profile" on public.profiles;
create policy "users update own social profile"
  on public.profiles for update to authenticated
  using (id = (select auth.uid()))
  with check (id = (select auth.uid()));

create or replace function private.sync_auth_profile()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  profile_name text;
  raw_avatar text;
  safe_avatar text;
  raw_cover text;
  safe_cover text;
begin
  profile_name := left(
    coalesce(
      nullif(btrim(new.raw_user_meta_data->>'full_name'), ''),
      nullif(btrim(new.raw_user_meta_data->>'name'), ''),
      nullif(btrim(new.raw_user_meta_data->>'display_name'), ''),
      'Thành viên Papyrus'
    ),
    60
  );

  raw_avatar := nullif(
    btrim(coalesce(new.raw_user_meta_data->>'avatar_url', new.raw_user_meta_data->>'picture', '')),
    ''
  );
  if raw_avatar is not null and (raw_avatar ~ '^https?://' or raw_avatar ~ '^data:image/') and length(raw_avatar) <= 180000 then
    safe_avatar := raw_avatar;
  else
    safe_avatar := null;
  end if;

  raw_cover := nullif(btrim(coalesce(new.raw_user_meta_data->'papyrus_sync'->>'coverUrl', '')), '');
  if raw_cover is not null and (raw_cover ~ '^https?://' or raw_cover ~ '^data:image/') and length(raw_cover) <= 180000 then
    safe_cover := raw_cover;
  else
    safe_cover := null;
  end if;

  insert into public.profiles (id, display_name, avatar_url, cover_url, created_at, updated_at)
  values (new.id, profile_name, safe_avatar, safe_cover, coalesce(new.created_at, now()), now())
  on conflict (id) do update
  set
    display_name = coalesce(nullif(excluded.display_name, ''), public.profiles.display_name),
    avatar_url = coalesce(excluded.avatar_url, public.profiles.avatar_url),
    cover_url = coalesce(excluded.cover_url, public.profiles.cover_url),
    updated_at = now();

  insert into public.user_preferences (user_id)
  values (new.id)
  on conflict do nothing;

  return new;
end;
$$;

revoke all on function private.sync_auth_profile() from public, anon, authenticated;

-- Dedicated RPC so updating cover photo or avatar always persists cleanly
create or replace function public.update_my_profile_media(
  p_cover_url text default null,
  p_avatar_url text default null,
  p_clear_cover boolean default false
)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  uid uuid := auth.uid();
begin
  if uid is null then
    return false;
  end if;

  update public.profiles
  set
    cover_url = case
      when p_clear_cover then null
      when p_cover_url is not null then p_cover_url
      else cover_url
    end,
    avatar_url = case
      when p_avatar_url is not null then p_avatar_url
      else avatar_url
    end,
    updated_at = now()
  where id = uid;

  return true;
end;
$$;

grant execute on function public.update_my_profile_media(text, text, boolean) to authenticated;

-- =============================================================================
-- 3. Story Viewers & Reactions Sync RPC (`sync_social_story_engagement`)
-- =============================================================================
create or replace function public.sync_social_story_engagement(
  p_story_id uuid,
  p_viewed_by_ids text[] default null,
  p_reactions jsonb default null
)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  uid uuid := auth.uid();
  target_story public.social_stories%rowtype;
begin
  if uid is null then
    return false;
  end if;

  select * into target_story from public.social_stories where id = p_story_id for update;
  if target_story.id is null then
    return false;
  end if;

  update public.social_stories
  set
    viewed_by_ids = coalesce(p_viewed_by_ids, viewed_by_ids),
    reactions = coalesce(p_reactions, reactions)
  where id = p_story_id;

  return true;
end;
$$;

grant execute on function public.sync_social_story_engagement(uuid, text[], jsonb) to authenticated;
