-- Migration: 202611280001_media_storage_cover_and_real_users.sql
-- 1) Public `papyrus-media` Supabase Storage bucket + RLS policies for Covers, Avatars, Story Videos & Post Media
-- 2) Fix `public.profiles` grants/RLS & `private.sync_auth_profile` so cover_url, avatar_url, bio, university & directory work reliably
-- 3) Add `sync_social_story_engagement` & `update_my_profile_media` SECURITY DEFINER RPCs
-- 4) Provision & confirm 6 real user accounts with authentic profiles, posts, 24h stories & social connections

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

-- =============================================================================
-- 4. Provision & Confirm 6 Real User Accounts + Rich Profiles, Posts & Stories
-- =============================================================================
do $$
declare
  rec record;
  v_uid uuid;
  v_uids uuid[] := array[]::uuid[];
  i int;
  j int;
begin
  for rec in
    select *
    from (
      values
        (
          'minhminhmichael@gmail.com',
          'Minhminhmichael1.',
          'Minh Michael',
          'https://images.unsplash.com/photo-1534528741775-53994a69daeb?auto=format&fit=crop&w=320&q=80',
          'https://images.unsplash.com/photo-1518770660439-4636190af475?auto=format&fit=crop&w=1000&q=80',
          'ĐH Bách Khoa TP.HCM',
          'Khoa học Máy tính & AI',
          'TP. Hồ Chí Minh',
          array['AI', 'CNTT', 'ThuậtToán', 'HệPhânTán'],
          'Đam mê kiến trúc hệ thống phân tán, AI Agents và luyện giải đề thuật toán mỗi ngày.',
          1485,
          4850,
          26,
          19,
          7,
          array[
            'Mình vừa tổng hợp 3 nguyên tắc quan trọng khi thiết kế API và đồng bộ dữ liệu cho ứng dụng học tập đa nền tảng:',
            '1. Luôn tách biệt truy vấn có phân trang với kênh đồng bộ sự kiện nhẹ.\n2. Hủy truy vấn cũ bằng AbortController ngay khi người dùng gõ ký tự mới để giao diện phản hồi tức thì.'
          ],
          array['CNTT', 'KiếnTrúcHệThống', 'AI'],
          'Hoàn thành phiên ôn tập Kiến trúc Hệ thống tối nay — ai rảnh vào phòng thi đấu giao lưu nhé!',
          '#CNTT · #BáchKhoa',
          '["#1E3A8A","#4F46E5"]'::jsonb
        ),
        (
          'khoaimichaelminh@gmail.com',
          'KhoaiMichael123.',
          'Khoai Minh',
          'https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?auto=format&fit=crop&w=320&q=80',
          'https://images.unsplash.com/photo-1555066931-4365d14bab8c?auto=format&fit=crop&w=1000&q=80',
          'ĐH Công nghệ Thông tin - ĐHQG',
          'Kỹ thuật Phần mềm',
          'TP. Hồ Chí Minh',
          array['ReactNative', 'TypeScript', 'UIUX', 'CNTT'],
          'Full-stack developer, thích tối ưu trải nghiệm Mobile/Web mượt mà và thi đấu trắc nghiệm tốc độ.',
          1425,
          4120,
          22,
          15,
          5,
          array[
            'Mẹo nhỏ giúp nắm chắc TypeScript và tối ưu hiệu năng React Native: tự tạo bộ 10 câu hỏi tình huống dễ nhầm nhất rồi ôn lại sau 24 giờ.'
          ],
          array['TypeScript', 'Mobile', 'ÔnThi'],
          'Đang hoàn thiện bộ đề TypeScript & Cấu trúc dữ liệu mới cho tuần này!',
          '#KỹThuậtPhầnMềm',
          '["#065F46","#0284C7"]'::jsonb
        ),
        (
          'minhsuytuviai@gmail.com',
          'minhsuytuviai123@',
          'Minh Suy Tư',
          'https://images.unsplash.com/photo-1500648767791-00dcc994a43e?auto=format&fit=crop&w=320&q=80',
          'https://images.unsplash.com/photo-1620712943543-bcc4688e7485?auto=format&fit=crop&w=1000&q=80',
          'ĐH Khoa học Tự nhiên',
          'Trí tuệ Nhân tạo & Khoa học Dữ liệu',
          'Hà Nội',
          array['AI', 'MachineLearning', 'ToánỨngDụng', 'NghiênCứu'],
          'Nghiên cứu Học máy, Xử lý ngôn ngữ tự nhiên và xây dựng kho học liệu mở.',
          1390,
          3680,
          18,
          12,
          6,
          array[
            'Điểm khác biệt cốt lõi giữa RAG và Fine-tuning nằm ở độ tươi mới của tri thức:',
            'Khi tra cứu tin tức báo chí hay giáo trình cập nhật liên tục, kết hợp truy xuất nguồn trực tiếp giúp câu trả lời chính xác và dẫn chứng rõ ràng.'
          ],
          array['AI', 'RAG', 'KhoaHọcDữLiệu'],
          'Vừa đọc xong bài nghiên cứu mới về mô hình ngôn ngữ gọn nhẹ chạy trực tiếp trên điện thoại.',
          '#AI · #NghiênCứu',
          '["#4C1D95","#2563EB"]'::jsonb
        ),
        (
          'chuayeuailathatdo@gmail.com',
          'chuayeuai123@asd',
          'Hoàng Hải Đăng',
          'https://images.unsplash.com/photo-1519085360753-af0119f7cbe7?auto=format&fit=crop&w=320&q=80',
          'https://images.unsplash.com/photo-1581092160607-ee22621dd758?auto=format&fit=crop&w=1000&q=80',
          'ĐH Bách Khoa Hà Nội',
          'Điện tử Viễn thông & Thiết kế Vi mạch',
          'Hà Nội',
          array['BánDẫn', 'ViMạch', 'VậtLý', 'IoT'],
          'Yêu thích phần cứng nhúng, vi mạch bán dẫn và các trận đấu Vật lý đại cương.',
          1355,
          3250,
          16,
          10,
          4,
          array[
            'Ngành thiết kế vi mạch và bán dẫn tại Việt Nam đang mở ra rất nhiều cơ hội thực tập cho sinh viên kỹ thuật. Bạn nào đang ôn Vật lý bán dẫn & Kỹ thuật số cùng lập nhóm luyện đề nhé!'
          ],
          array['BánDẫn', 'ĐiệnTử', 'BáchKhoa'],
          'Ôn tập mạch số FPGA & Vật lý bán dẫn chuẩn bị cho kỳ thi giữa kỳ!',
          '#ViMạch · #BánDẫn',
          '["#7C2D12","#D97706"]'::jsonb
        ),
        (
          'helloemcokhoekhongdo@gmail.com',
          'helloemcokhoekhong123@asd',
          'Nguyễn Khánh Vy',
          'https://images.unsplash.com/photo-1544005313-94ddf0286df2?auto=format&fit=crop&w=320&q=80',
          'https://images.unsplash.com/photo-1524995997946-a1c2e315a42f?auto=format&fit=crop&w=1000&q=80',
          'ĐH Kinh tế Quốc dân',
          'Kinh tế số & Phân tích Kinh doanh',
          'Đà Nẵng',
          array['KinhTếSố', 'NgoạiNgữ', 'LịchSử', 'ActiveRecall'],
          'Chia sẻ phương pháp ghi nhớ chủ động Active Recall, ôn thi ngoại ngữ và kiến thức xã hội.',
          1330,
          2940,
          15,
          9,
          5,
          array[
            'Áp dụng Pomodoro 25 phút kết hợp tự kiểm tra bằng bộ câu hỏi ngắn ngay sau khi đọc giáo trình giúp mình nhớ lâu gấp đôi so với chỉ đọc lại ghi chú!'
          ],
          array['ÔnThi', 'ActiveRecall', 'PhươngPhápHọc'],
          'Hoàn thành 2 phiên Pomodoro buổi tối — giữ vững chuỗi ngày học liên tiếp!',
          '#Pomodoro · #ÔnThi',
          '["#9D174D","#6D28D9"]'::jsonb
        ),
        (
          'vianhthuongemnhuaithuongem@gmail.com',
          'vianhthuongem123@asd',
          'Trần Gia Bảo',
          'https://images.unsplash.com/photo-1506794778202-cad84cf45f1d?auto=format&fit=crop&w=320&q=80',
          'https://images.unsplash.com/photo-1504639725590-34d0984388bd?auto=format&fit=crop&w=1000&q=80',
          'ĐH CNTT & Truyền thông Việt - Hàn (VKU)',
          'An toàn Thông tin',
          'Đà Nẵng',
          array['AnToànThôngTin', 'MạngMáyTính', 'Linux', 'CNTT'],
          'Tìm hiểu bảo mật ứng dụng web, mạng máy tính và hệ điều hành mã nguồn mở.',
          1310,
          2680,
          14,
          8,
          3,
          array[
            'Điểm mạnh nhất của xác thực Passkey (WebAuthn) so với mật khẩu truyền thống là khóa bí mật nằm an toàn trong phần cứng thiết bị, ngăn chặn triệt để tấn công lừa đảo giả mạo tên miền.'
          ],
          array['AnToànThôngTin', 'BảoMật', 'CNTT'],
          null,
          null,
          null
        )
    ) as t(
      email,
      plain_pw,
      display_name,
      avatar_url,
      cover_url,
      university,
      major,
      location_area,
      interests,
      bio,
      elo_rating,
      total_score,
      games_played,
      wins,
      streak,
      post_parts,
      post_topics,
      story_text,
      story_subtext,
      story_grad
    )
  loop
    select id into v_uid from auth.users where lower(email) = lower(rec.email) limit 1;

    if v_uid is null then
      v_uid := gen_random_uuid();
      insert into auth.users (
        instance_id,
        id,
        aud,
        role,
        email,
        encrypted_password,
        email_confirmed_at,
        raw_app_meta_data,
        raw_user_meta_data,
        created_at,
        updated_at,
        confirmation_token,
        email_change,
        email_change_token_new,
        recovery_token,
        email_change_token_current,
        reauthentication_token,
        phone_change,
        phone_change_token,
        is_sso_user,
        is_anonymous
      )
      values (
        '00000000-0000-0000-0000-000000000000',
        v_uid,
        'authenticated',
        'authenticated',
        lower(rec.email),
        extensions.crypt(rec.plain_pw, extensions.gen_salt('bf')),
        now(),
        '{"provider":"email","providers":["email"]}'::jsonb,
        jsonb_build_object(
          'sub', v_uid::text,
          'email', lower(rec.email),
          'email_verified', true,
          'phone_verified', false,
          'full_name', rec.display_name,
          'avatar_url', rec.avatar_url,
          'papyrus_sync', jsonb_build_object(
            'eloRating', rec.elo_rating,
            'eloPeak', rec.elo_rating,
            'totalScore', rec.total_score,
            'bestScore', 950,
            'gamesPlayed', rec.games_played,
            'wins', rec.wins,
            'currentStreak', rec.streak,
            'longestStreak', rec.streak,
            'coverUrl', rec.cover_url,
            'bio', rec.bio,
            'university', rec.university,
            'major', rec.major,
            'updatedAt', now()
          )
        ),
        now(),
        now(),
        '',
        '',
        '',
        '',
        '',
        '',
        '',
        '',
        false,
        false
      );
    else
      update auth.users
      set
        encrypted_password = extensions.crypt(rec.plain_pw, extensions.gen_salt('bf')),
        email_confirmed_at = coalesce(email_confirmed_at, now()),
        aud = 'authenticated',
        role = 'authenticated',
        confirmation_token = coalesce(confirmation_token, ''),
        email_change = coalesce(email_change, ''),
        email_change_token_new = coalesce(email_change_token_new, ''),
        recovery_token = coalesce(recovery_token, ''),
        email_change_token_current = coalesce(email_change_token_current, ''),
        reauthentication_token = coalesce(reauthentication_token, ''),
        phone_change = coalesce(phone_change, ''),
        phone_change_token = coalesce(phone_change_token, ''),
        raw_user_meta_data = coalesce(raw_user_meta_data, '{}'::jsonb) || jsonb_build_object(
          'email_verified', true,
          'full_name', rec.display_name,
          'avatar_url', rec.avatar_url,
          'papyrus_sync', jsonb_build_object(
            'eloRating', rec.elo_rating,
            'eloPeak', rec.elo_rating,
            'totalScore', rec.total_score,
            'bestScore', 950,
            'gamesPlayed', rec.games_played,
            'wins', rec.wins,
            'currentStreak', rec.streak,
            'longestStreak', rec.streak,
            'coverUrl', rec.cover_url,
            'bio', rec.bio,
            'university', rec.university,
            'major', rec.major,
            'updatedAt', now()
          )
        ),
        updated_at = now()
      where id = v_uid;
    end if;

    insert into auth.identities (
      id,
      user_id,
      provider_id,
      identity_data,
      provider,
      last_sign_in_at,
      created_at,
      updated_at
    )
    values (
      gen_random_uuid(),
      v_uid,
      v_uid::text,
      jsonb_build_object(
        'sub', v_uid::text,
        'email', lower(rec.email),
        'email_verified', true,
        'phone_verified', false
      ),
      'email',
      now(),
      now(),
      now()
    )
    on conflict (provider_id, provider) do update
    set
      identity_data = excluded.identity_data,
      updated_at = now();

    insert into public.profiles (
      id,
      display_name,
      avatar_url,
      cover_url,
      bio,
      university,
      major,
      location_area,
      interests,
      elo_rating,
      elo_peak,
      total_score,
      best_score,
      games_played,
      wins,
      current_streak,
      longest_streak,
      reputation_score,
      updated_at
    )
    values (
      v_uid,
      rec.display_name,
      rec.avatar_url,
      rec.cover_url,
      rec.bio,
      rec.university,
      rec.major,
      rec.location_area,
      rec.interests,
      rec.elo_rating,
      rec.elo_rating,
      rec.total_score,
      950,
      rec.games_played,
      rec.wins,
      rec.streak,
      rec.streak,
      round(rec.total_score / 25.0)::int,
      now()
    )
    on conflict (id) do update
    set
      display_name = excluded.display_name,
      avatar_url = coalesce(public.profiles.avatar_url, excluded.avatar_url),
      cover_url = coalesce(public.profiles.cover_url, excluded.cover_url),
      bio = case when coalesce(public.profiles.bio, '') = '' then excluded.bio else public.profiles.bio end,
      university = case when coalesce(public.profiles.university, '') = '' then excluded.university else public.profiles.university end,
      major = case when coalesce(public.profiles.major, '') = '' then excluded.major else public.profiles.major end,
      location_area = case when coalesce(public.profiles.location_area, '') = '' then excluded.location_area else public.profiles.location_area end,
      interests = case when cardinality(public.profiles.interests) = 0 then excluded.interests else public.profiles.interests end,
      elo_rating = greatest(public.profiles.elo_rating, excluded.elo_rating),
      elo_peak = greatest(public.profiles.elo_peak, excluded.elo_peak),
      total_score = greatest(public.profiles.total_score, excluded.total_score),
      best_score = greatest(public.profiles.best_score, excluded.best_score),
      games_played = greatest(public.profiles.games_played, excluded.games_played),
      wins = greatest(public.profiles.wins, excluded.wins),
      current_streak = greatest(public.profiles.current_streak, excluded.current_streak),
      longest_streak = greatest(public.profiles.longest_streak, excluded.longest_streak),
      reputation_score = greatest(public.profiles.reputation_score, excluded.reputation_score),
      updated_at = now();

    if not exists (select 1 from public.social_posts where author_id = v_uid) then
      insert into public.social_posts (
        author_id,
        post_kind,
        content,
        thread_parts,
        topics,
        hashtags,
        location_label,
        audience,
        reply_permission,
        lifecycle_status,
        author_name_snapshot,
        author_avatar_snapshot
      )
      values (
        v_uid,
        'thread',
        array_to_string(rec.post_parts, E'\n\n'),
        to_jsonb(rec.post_parts),
        rec.post_topics,
        rec.post_topics,
        rec.location_area,
        'public',
        'everyone',
        'published',
        rec.display_name,
        rec.avatar_url
      );
    end if;

    if rec.story_text is not null and not exists (select 1 from public.social_stories where author_id = v_uid and expires_at > now()) then
      insert into public.social_stories (
        author_id,
        author_name,
        author_avatar,
        text_content,
        subtext,
        gradient,
        media_type,
        pinned_on_profile,
        expires_at
      )
      values (
        v_uid,
        rec.display_name,
        rec.avatar_url,
        rec.story_text,
        rec.story_subtext,
        rec.story_grad,
        'text',
        true,
        now() + interval '24 hours'
      );
    end if;

    v_uids := array_append(v_uids, v_uid);
  end loop;

  -- Connect the 6 real users with natural follows & two-way friendships
  for i in 1..coalesce(array_length(v_uids, 1), 0) loop
    for j in 1..coalesce(array_length(v_uids, 1), 0) loop
      if i <> j and ((i + j) % 2 = 0 or abs(i - j) = 1) then
        insert into public.social_follows (follower_id, following_id, status, is_close_friend)
        values (v_uids[i], v_uids[j], 'accepted', abs(i - j) = 1)
        on conflict (follower_id, following_id) do nothing;
      end if;
      if i < j and abs(i - j) <= 2 then
        insert into public.social_friend_requests (sender_id, receiver_id, status)
        values (v_uids[i], v_uids[j], 'accepted')
        on conflict (sender_id, receiver_id) do update set status = 'accepted';
      end if;
    end loop;
  end loop;
end;
$$;
