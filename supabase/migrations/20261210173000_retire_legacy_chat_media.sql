-- Storage bytes must be copied and removed using the Storage API.
create table private.retired_chat_media (
  path text primary key,
  object_id uuid not null,
  version text not null,
  removed boolean not null default false
);

create table private.chat_media_replacements (
  room uuid not null references public.chat_conversations(id) on delete cascade,
  public_url text not null,
  private_uri text not null,
  primary key (room, public_url)
);

create function private.rewrite_retired_chat_links() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  attachment jsonb;
  field text;
  old_url text;
  replacement text;
  idx integer := 0;
begin
  if jsonb_typeof(new.attachments) <> 'array' then return new; end if;
  for attachment in select * from jsonb_array_elements(new.attachments) loop
    foreach field in array array['uri','thumbnailUri'] loop
      old_url := split_part(split_part(attachment->>field, '?', 1), '#', 1);
      if strpos(old_url, '/object/public/papyrus-media/posts/') > 0 then
        select r.private_uri into replacement from private.chat_media_replacements r
          where r.room = new.conversation_id and r.public_url = old_url;
        if found then
          new.attachments := jsonb_set(new.attachments, array[idx::text,field], to_jsonb(replacement));
        elsif exists(select 1 from private.retired_chat_media r where
            r.path = split_part(old_url, '/object/public/papyrus-media/', 2)) then
          raise exception 'This public chat file has been retired';
        end if;
      end if;
    end loop;
    idx := idx + 1;
  end loop;
  return new;
end;
$$;
revoke all on function private.rewrite_retired_chat_links() from public, anon, authenticated;
create trigger rewrite_retired_chat_links before insert or update of attachments on public.chat_messages
  for each row execute function private.rewrite_retired_chat_links();

create function private.chat_media_path_available(p_path text)
returns boolean language sql stable security definer set search_path = '' as $$
  select not exists(select 1 from private.retired_chat_media where path = p_path);
$$;
revoke all on function private.chat_media_path_available(text) from public;
grant execute on function private.chat_media_path_available(text) to authenticated, anon;

create policy "keep retired chat links vacant" on storage.objects as restrictive
for insert to authenticated, anon with check (
  bucket_id <> 'papyrus-media' or private.chat_media_path_available(name)
);
create policy "freeze retired chat sources" on storage.objects as restrictive
for update to authenticated, anon using (
  bucket_id <> 'papyrus-media' or private.chat_media_path_available(name)
) with check (bucket_id <> 'papyrus-media' or private.chat_media_path_available(name));

create function public.commit_chat_media_retirement(
  p_path text, p_object_id uuid, p_version text, p_changes jsonb
) returns void language plpgsql security definer set search_path = '' as $$
declare
  item jsonb;
  source_owner text;
  tbl record;
  referenced boolean;
begin
  perform pg_advisory_xact_lock(hashtextextended(p_path, 0));
  if exists(select 1 from private.retired_chat_media where path = p_path) then return; end if;
  -- Serialize the final reference check with concurrent message inserts or edits.
  lock table public.chat_messages in share row exclusive mode;
  select owner_id into strict source_owner from storage.objects where bucket_id = 'papyrus-media'
    and name = p_path and id = p_object_id and version = p_version for update;
  if source_owner is distinct from split_part(p_path, '/', 2) or not exists(
    select 1 from public.chat_messages m join jsonb_array_elements(p_changes) j
      on m.id = (j->>'id')::uuid where m.sender_id::text = source_owner
  ) then raise exception 'Cannot verify the original chat uploader for %', p_path; end if;

  for item in select * from jsonb_array_elements(p_changes) loop
    insert into private.chat_media_replacements(room, public_url, private_uri)
      select distinct (item->>'room')::uuid, value, item->>'privateUri'
      from jsonb_array_elements_text(item->'urls') on conflict do nothing;
    update public.chat_messages set attachments = item->'after', updated_at = clock_timestamp()
    where id = (item->>'id')::uuid and conversation_id = (item->>'room')::uuid
      and attachments = item->'before';
    if not found then raise exception 'Chat changed during migration. Retry with fresh rows.'; end if;
  end loop;
  -- User uploads for posts and chat historically shared a folder. Keep referenced source
  -- files intact, including when a URL occurs in an old post revision or a profile.
  for tbl in select tablename from pg_catalog.pg_tables where schemaname = 'public' loop
    execute format('select exists(select 1 from public.%I t where strpos(to_jsonb(t)::text, $1) > 0)', tbl.tablename)
      into referenced using p_path;
    if referenced then raise exception 'Source still referenced in public.%: %', tbl.tablename, p_path; end if;
  end loop;
  insert into private.retired_chat_media(path, object_id, version) values(p_path, p_object_id, p_version);
end;
$$;

create function public.pending_chat_media_removals()
returns table(path text, object_id uuid, version text) language sql stable security definer set search_path = '' as $$
  select r.path, r.object_id, r.version from private.retired_chat_media r where not r.removed order by r.path;
$$;
create function public.complete_chat_media_removal(p_path text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if exists(select 1 from storage.objects where bucket_id='papyrus-media' and name=p_path)
    then raise exception 'Public source still exists'; end if;
  update private.retired_chat_media set removed=true where path=p_path;
end;
$$;
revoke all on function public.commit_chat_media_retirement(text,uuid,text,jsonb),
  public.pending_chat_media_removals(), public.complete_chat_media_removal(text) from public, anon, authenticated;
grant execute on function public.commit_chat_media_retirement(text,uuid,text,jsonb),
  public.pending_chat_media_removals(), public.complete_chat_media_removal(text) to service_role;
