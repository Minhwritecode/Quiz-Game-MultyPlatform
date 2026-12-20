-- Catalog files are immutable. A replacement recording gets a new identifier.
alter table public.note_music
  add column genre text not null default 'Khác' check (char_length(genre) between 1 and 48),
  add column region text not null default 'global' check (region in ('vn','global')),
  add column has_cover boolean not null default false,
  add column tone integer not null default 5 check (tone between 0 and 11),
  add column peaks jsonb check (jsonb_typeof(peaks)='array' and jsonb_array_length(peaks)=64 and octet_length(peaks::text)<512);

create table private.music_licenses (
  id uuid primary key references public.note_music on delete cascade,
  rights_reference text not null check (length(btrim(rights_reference)) between 3 and 240)
);
alter table private.music_licenses enable row level security;
create function private.music_manager() returns boolean language sql stable security definer set search_path='' as $$
  select exists(select from public.profiles where id=auth.uid() and role='superadmin' and account_status='active' and not is_suspended)
$$;
revoke all on function private.music_manager() from public, anon;
grant execute on function private.music_manager() to authenticated;

insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values ('note-covers','note-covers',false,524288,array['image/jpeg']);
create policy available_covers on storage.objects for select to authenticated using(
  bucket_id='note-covers' and exists(select from public.note_music m where m.has_cover and m.id::text||'.jpg'=storage.objects.name)
);
create function private.music_upload_allowed(bucket text, path text) returns boolean
language sql stable security definer set search_path='' as $$
  select private.music_manager() and exists(
    select from public.note_music t join private.music_licenses l using(id) where not t.active
    and ((bucket='note-music' and path=t.id::text||'.mp3')
      or (bucket='note-covers' and path=t.id::text||'.jpg' and t.has_cover)))
$$;
revoke all on function private.music_upload_allowed(text,text) from public, anon;
grant execute on function private.music_upload_allowed(text,text) to authenticated;
create policy upload_studio_assets on storage.objects for insert to authenticated
  with check (bucket_id in ('note-music','note-covers') and private.music_upload_allowed(bucket_id,name));

create function private.music_studio(op text, args jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare item uuid:=(args->>'id')::uuid; entry public.note_music; result jsonb;
begin
  if not private.music_manager() then raise exception 'Not authorized' using errcode='42501'; end if;
  if op='list' then
    select jsonb_agg(to_jsonb(t) order by created_at desc,id) into result from (
      select m.*,l.rights_reference from public.note_music m left join private.music_licenses l using(id)
      order by m.created_at desc,m.id limit 30 offset greatest(0,(args->>'offset')::int)
    ) t;
    return coalesce(result,'[]');
  elsif op='draft' then
    insert into public.note_music(title,artist,genre,region,has_cover,available_until,tone,peaks)
      values(btrim(args->>'title'),btrim(args->>'artist'),btrim(args->>'genre'),args->>'region',
        (args->>'cover')::boolean,(args->>'until')::timestamptz,(args->>'tone')::int,nullif(args->'peaks','null'))
      returning id into item;
    insert into private.music_licenses values(item,btrim(args->>'rights'));
  elsif op in ('enable','disable') then
    select * into strict entry from public.note_music where id=item for update;
    if op='enable' and (entry.available_until<=now()
        or not exists(select from storage.objects where bucket_id='note-music' and name=item::text||'.mp3')
        or (entry.has_cover and not exists(select from storage.objects where bucket_id='note-covers' and name=item::text||'.jpg')))
      then raise exception 'Files missing or license expired'; end if;
    update public.note_music set active=op='enable' where id=item;
  else raise exception 'Unknown action'; end if;
  return jsonb_build_object('id',item);
end $$;
create function public.note_music_studio(p_action text,p_input jsonb default '{}') returns jsonb
language sql security invoker set search_path='' as $$ select private.music_studio(p_action,p_input) $$;
revoke all on function private.music_studio(text,jsonb),public.note_music_studio(text,jsonb) from public, anon;
grant execute on function private.music_studio(text,jsonb),public.note_music_studio(text,jsonb) to authenticated;

-- Preferences and recent listens are scoped to an account, never to the device.
create table private.music_shelf (
  owner uuid not null references auth.users on delete cascade,
  track text not null check (track in ('dawn','tide','luna','bloom','metro','rain')
    or track ~ '^spotify:[a-zA-Z0-9]{22}$' or track ~ '^catalog:[a-f0-9-]{36}$'),
  label text check(length(label)<=202),
  saved boolean not null default false,
  listened timestamptz,
  primary key(owner,track)
);
alter table private.music_shelf enable row level security;
create index shelf_trends on private.music_shelf(listened desc,track);
create function private.note_shelf(op text, args jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare me uuid:=auth.uid(); key text:=args->>'track';
begin
  if me is null then raise exception 'Sign in'; end if;
  if op='list' then
    return jsonb_build_object('mine',coalesce((select jsonb_agg(to_jsonb(t)) from (
      select track,label,saved,listened from private.music_shelf where owner=me order by listened desc nulls last,track
    ) t),'[]'),'popular',coalesce((select jsonb_agg(track order by listeners desc,track) from (
      select track,count(*) listeners from private.music_shelf where listened>now()-interval '7 days'
        group by track having count(*)>=5 order by count(*) desc,track limit 24
    ) hot),'[]'));
  end if;
  if op not in ('save','unsave','listen') or op is null then raise exception 'Unknown action'; end if;
  if op<>'unsave' and key like 'catalog:%' and not exists(select from public.note_music where
    'catalog:'||id::text=key and active and (available_until is null or available_until>now())) then raise exception 'Unavailable'; end if;
  perform pg_advisory_xact_lock(hashtextextended('shelf:'||me::text,0));
  insert into private.music_shelf as prev(owner,track,label,saved,listened)
    values(me,key,args->>'label',op='save',case when op='listen' then now() end)
    on conflict(owner,track) do update set saved=case when op='listen' then prev.saved else op='save' end,
      listened=coalesce(excluded.listened,prev.listened),label=coalesce(excluded.label,prev.label);
  delete from private.music_shelf where owner=me and not saved and (listened is null or track in
    (select track from private.music_shelf where owner=me order by listened desc nulls last,track offset 30));
  if (select count(*) from private.music_shelf where owner=me and saved)>200 then raise exception 'Shelf full'; end if;
  return 'true';
end $$;
create function public.note_shelf(p_action text,p_input jsonb default '{}') returns jsonb
language sql security invoker set search_path='' as $$ select private.note_shelf(p_action,p_input) $$;
revoke all on function private.note_shelf(text,jsonb),public.note_shelf(text,jsonb) from public, anon;
grant execute on function private.note_shelf(text,jsonb),public.note_shelf(text,jsonb) to authenticated;

-- Keep the original delivery, expiry, friendship and view-once checks in one place.
alter table private.moments add column clip_start int not null default 0 check(clip_start between 0 and 3600),
  add column clip_seconds int check(clip_seconds in (15,20,25,30)),
  add column spotify_label text check(length(spotify_label)<=202);
alter function private.moment_api(text,jsonb) rename to moment_delivery_api;
revoke all on function private.moment_delivery_api(text,jsonb) from public,anon,authenticated;
create function private.moment_api(op text,args jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare result jsonb;
begin
  result:=private.moment_delivery_api(op,args);
  if op in ('publish','edit') then
    update private.moments set
      clip_start=case when track like 'catalog:%' then coalesce((args->>'start')::int,0) else 0 end,
      clip_seconds=case when track like 'catalog:%' then (args->>'seconds')::int end,
      spotify_label=case when track like 'spotify:%' then nullif(btrim(args->>'song'),'') end
    where id=(result->>'id')::uuid and owner_id=auth.uid() and kind='note';
  elsif op='feed' then
    select coalesce(jsonb_agg(e.value || jsonb_build_object('start',m.clip_start,'seconds',m.clip_seconds,
      'song',coalesce(m.spotify_label,e.value->>'song')) order by e.n),'[]') into result
      from jsonb_array_elements(result) with ordinality e(value,n)
      join private.moments m on m.id=(e.value->>'id')::uuid;
  end if;
  return result;
end $$;
revoke all on function private.moment_api(text,jsonb) from public,anon;
grant execute on function private.moment_api(text,jsonb) to authenticated;
create or replace function public.inbox_moments(p_action text,p_input jsonb default '{}') returns jsonb
language sql security invoker set search_path='' as $$ select private.moment_api(p_action,p_input) $$;
