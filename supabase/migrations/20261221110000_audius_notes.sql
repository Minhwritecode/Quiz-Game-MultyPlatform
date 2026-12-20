-- Audius stores only the public identifier, display label and playback window.
alter table private.music_shelf
  drop constraint music_shelf_track_check,
  add constraint music_shelf_track_check check (track in ('dawn','tide','luna','bloom','metro','rain')
    or track ~ '^spotify:[a-zA-Z0-9]{22}$' or track ~ '^catalog:[a-f0-9-]{36}$'
    or track ~ '^audius:[a-zA-Z0-9]{5,16}$');
alter table private.moments
  drop constraint moments_track_check,
  add constraint moments_track_check check (track in ('dawn','tide','luna','bloom','metro','rain')
    or track ~ '^spotify:[a-zA-Z0-9]{22}$' or track ~ '^catalog:[a-f0-9-]{36}$'
    or track ~ '^audius:[a-zA-Z0-9]{5,16}$'),
  add column audius_label text check(length(audius_label)<=202),
  drop constraint moments_clip_seconds_check,
  add constraint moments_clip_seconds_check check(clip_seconds between 15 and 30),
  drop constraint moments_clip_start_check,
  add constraint moments_clip_start_check check(clip_start between 0 and 86400);

create or replace function private.moment_api(op text,args jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare result jsonb;
begin
  if op in ('publish','edit') and args->>'track' like 'audius:%' and (
      coalesce(args->>'song','') !~ '[^[:space:]]'
      or coalesce(args->>'seconds','') !~ '^(1[5-9]|2[0-9]|30)$'
      or coalesce(args->>'start','') !~ '^[0-9]{1,5}$'
    ) then raise exception 'Invalid Audius clip'; end if;
  if op in ('publish','edit') and args->>'track' like 'catalog:%' and (
      (args->>'start')::int > 3600 or (args->>'seconds')::int not in (15,20,25,30)
    ) then raise exception 'Invalid catalog clip'; end if;

  result:=private.moment_delivery_api(op,args);
  if op in ('publish','edit') then
    update private.moments set
      clip_start=case when track like 'catalog:%' or track like 'audius:%' then coalesce((args->>'start')::int,0) else 0 end,
      clip_seconds=case when track like 'catalog:%' or track like 'audius:%' then (args->>'seconds')::int end,
      audius_label=case when track like 'audius:%' then btrim(args->>'song') end,
      spotify_label=case when track like 'spotify:%' then nullif(btrim(args->>'song'),'') end
    where id=(result->>'id')::uuid and owner_id=auth.uid() and kind='note';
  elsif op='feed' then
    select coalesce(jsonb_agg(e.value || jsonb_build_object('start',m.clip_start,'seconds',m.clip_seconds,
      'song',coalesce(m.audius_label,m.spotify_label,e.value->>'song')) order by e.n),'[]') into result
      from jsonb_array_elements(result) with ordinality e(value,n)
      join private.moments m on m.id=(e.value->>'id')::uuid;
  end if;
  return result;
end $$;
revoke all on function private.moment_api(text,jsonb) from public,anon;
grant execute on function private.moment_api(text,jsonb) to authenticated;
