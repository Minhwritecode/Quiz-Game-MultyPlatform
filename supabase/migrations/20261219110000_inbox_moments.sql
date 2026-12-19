-- Operators upload licensed excerpts to note-music/<id>.mp3 then activate
-- a catalog row. Clients can neither upload nor activate tracks.
create table public.note_music (
  id uuid primary key default gen_random_uuid(),
  title text not null check(length(btrim(title)) between 1 and 100),
  artist text not null check(length(btrim(artist)) between 1 and 100),
  active boolean not null default false,
  available_until timestamptz,
  created_at timestamptz not null default now()
);
alter table public.note_music enable row level security;
revoke all on public.note_music from public,anon,authenticated;
grant select on public.note_music to authenticated;
grant select,insert,update,delete on public.note_music to service_role;
create policy available_tracks on public.note_music for select to authenticated
  using (active and (available_until is null or available_until>now()));
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
  values('note-music','note-music',false,2097152,array['audio/mpeg']);
create policy play_approved_notes on storage.objects for select to authenticated
  using(bucket_id='note-music' and exists(select from public.note_music t where t.id::text||'.mp3'=storage.objects.name));

-- JPEG bytes stay out of the API schema, Realtime payloads and public URLs.
create table private.moments (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users on delete cascade,
  kind text not null check(kind in ('note','instant')),
  body text not null,
  theme int not null check(theme between 0 and 5),
  track text check(track in ('dawn','tide','luna') or track ~ '^spotify:[a-zA-Z0-9]{22}$' or track ~ '^catalog:[a-f0-9-]{36}$'),
  gif text check(gif in ('love','moon','mint','star') or gif ~ '^giphy:[A-Za-z0-9]{1,80}$'),
  audience text not null check(audience in ('friends','close')),
  single_view boolean not null,
  photo bytea,
  preview bytea check(preview is null or (kind='instant' and octet_length(preview)<=12288
    and substring(preview from 1 for 3)=decode('ffd8ff','hex'))),
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default now()+interval '24 hours',
  check ((kind='note' and not single_view and photo is null and length(body)<=60 and
           (btrim(body)<>'' or track is not null or gif is not null)) or
         (kind='instant' and length(body)<=160 and track is null and gif is null and photo is not null and
           octet_length(photo) between 64 and 2097152 and
           substring(photo from 1 for 3)=decode('ffd8ff','hex') and
           substring(photo from octet_length(photo)-1)=decode('ffd9','hex')))
);
create unique index one_note on private.moments(owner_id) where kind='note';
create index moment_archive on private.moments(owner_id,created_at desc);
create table private.moment_circle (
  owner_id uuid not null references auth.users on delete cascade,
  peer uuid not null references auth.users on delete cascade,
  primary key(owner_id,peer), check(owner_id<>peer)
);
create index moment_circle_peer on private.moment_circle(peer);
create table private.moment_delivery (
  moment_id uuid not null references private.moments on delete cascade,
  recipient uuid not null references auth.users on delete cascade,
  opened_at timestamptz,
  reaction text check(reaction in ('❤️','😂','🔥','😮','🥹','👏')),
  primary key(moment_id,recipient)
);
create index moment_recipient on private.moment_delivery(recipient,moment_id);
revoke all on private.moments,private.moment_delivery,private.moment_circle from public,anon,authenticated;

-- Per-account invalidation, never publish author, audience or media metadata.
create table public.moment_signals (
  user_id uuid primary key references auth.users on delete cascade,
  revision uuid not null default gen_random_uuid()
);
alter table public.moment_signals enable row level security;
revoke all on public.moment_signals from public,anon,authenticated;
grant select on public.moment_signals to authenticated;
create policy own_signals on public.moment_signals for select to authenticated using (user_id=(select auth.uid()));
alter publication supabase_realtime add table public.moment_signals;

create function private.signal_moments(ids uuid[]) returns void language sql set search_path='' as $$
  insert into public.moment_signals(user_id)
  select distinct u.id from auth.users u where u.id=any(ids) order by u.id
  on conflict(user_id) do update set revision=gen_random_uuid()
$$;
create function private.moment_friends(me uuid) returns table(peer_id uuid,close_friend boolean)
language sql stable set search_path='' as $$
  select distinct p.id, c.peer is not null
  from public.social_friend_requests r
  join public.profiles p on p.id=case when r.sender_id=me then r.receiver_id else r.sender_id end
  left join private.moment_circle c on c.owner_id=me and c.peer=p.id
  where me in (r.sender_id,r.receiver_id) and r.status='accepted'
    and p.account_status='active' and not p.is_suspended and not public.are_users_blocked(me,p.id)
$$;
-- Revocation survives subsequent unblock/re-friending.
create function private.end_moment_friendship() returns trigger language plpgsql security definer set search_path='' as $$
begin
  if old.status='accepted' and (tg_op='DELETE' or new.status<>'accepted') then
    delete from private.moment_circle where (owner_id,peer) in
      ((old.sender_id,old.receiver_id),(old.receiver_id,old.sender_id));
    delete from private.moment_delivery d using private.moments m where m.id=d.moment_id
      and (m.owner_id,d.recipient) in ((old.sender_id,old.receiver_id),(old.receiver_id,old.sender_id));
    perform private.signal_moments(array[old.sender_id,old.receiver_id]);
  end if;
  return null;
end;
$$;
create trigger revoke_moment_friendship after delete or update on public.social_friend_requests
for each row execute function private.end_moment_friendship();

create function private.moment_chat(me uuid,author uuid,msg text) returns uuid
language plpgsql set search_path='' as $$
declare room uuid;
begin
  if msg is null or length(btrim(msg)) not between 1 and 1000 then raise exception 'Invalid reply'; end if;
  perform pg_advisory_xact_lock(hashtextextended(least(me,author)::text||greatest(me,author)::text,0));
  select c.id into room from public.chat_conversations c
    join public.chat_conversation_members a on a.conversation_id=c.id and a.user_id=me
    join public.chat_conversation_members b on b.conversation_id=c.id and b.user_id=author
    where c.kind='direct' and public.is_conversation_member(c.id,me)
      and (select count(*) from public.chat_conversation_members z where z.conversation_id=c.id)=2
    order by c.created_at desc limit 1;
  if room is null then
    room:=gen_random_uuid();
    if not public.ensure_chat_conversation(room,'direct','',null,array[me,author]) then
      raise exception 'Chat unavailable';
    end if;
  end if;
  insert into public.chat_messages(conversation_id,sender_id,content,sender_name_snapshot,sender_avatar_snapshot)
    select room,me,msg,p.display_name,p.avatar_url from public.profiles p where p.id=me;
  return room;
end;
$$;
revoke all on function private.signal_moments(uuid[]), private.moment_friends(uuid),
  private.end_moment_friendship(), private.moment_chat(uuid,uuid,text) from public,anon,authenticated;

create function private.moment_api(op text, args jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare
  me uuid := auth.uid();
  item uuid := (args->>'id')::uuid;
  other_id uuid := (args->>'peer')::uuid;
  mode text := args->>'kind';
  txt text := btrim(coalesce(args->>'body',''));
  scope text := args->>'audience';
  emoji text := args->>'reaction';
  author uuid;
  is_once boolean;
  seen boolean;
  targets uuid[] := '{}';
  result jsonb;
  room uuid;
begin
  if me is null or not exists(select from public.profiles where id=me and account_status='active' and not is_suspended)
    then raise exception 'Account unavailable'; end if;
  if op='friends' then
    return coalesce((select jsonb_agg(jsonb_build_object('id',p.id,'name',p.display_name,
      'avatar',p.avatar_url,'close',f.close_friend) order by p.display_name)
      from private.moment_friends(me) f join public.profiles p on p.id=f.peer_id),'[]');
  elsif op='circle' then
    if not exists(select from private.moment_friends(me) where peer_id=other_id) then raise exception 'Not friends'; end if;
    if (args->>'close')::boolean then
      insert into private.moment_circle values(me,other_id) on conflict do nothing;
    else
      delete from private.moment_circle where owner_id=me and peer=other_id;
      delete from private.moment_delivery d using private.moments m where m.id=d.moment_id
        and m.owner_id=me and d.recipient=other_id and m.audience='close';
    end if;
    perform private.signal_moments(array[me,other_id]);
    return 'true';
  elsif op in ('feed','archive') then
    select jsonb_agg(row_data order by row_data.created desc) into result from (
      select m.id,m.owner_id as owner,p.display_name as name,p.avatar_url as avatar,
        case when m.owner_id=me or not m.single_view then replace(encode(m.preview,'base64'),chr(10),'') end as preview,
        m.kind,m.body,m.theme,m.track,m.gif,
        (select t.title||' · '||t.artist from public.note_music t where 'catalog:'||t.id::text=m.track
          and t.active and (t.available_until is null or t.available_until>now())) as song,m.audience,m.single_view as once,m.created_at as created,m.expires_at as expires,
        d.opened_at is not null as seen,d.reaction,
        case when m.owner_id=me then (select jsonb_agg(jsonb_build_object('name',a.display_name,'emoji',r.reaction))
          from private.moment_delivery r join public.profiles a on a.id=r.recipient
          where r.moment_id=m.id and r.reaction is not null) end as reactions
      from private.moments m join public.profiles p on p.id=m.owner_id
      left join private.moment_delivery d on d.moment_id=m.id and d.recipient=me
      where (op='archive' and m.owner_id=me and m.kind='instant'
        and (args->>'before' is null or m.created_at<(args->>'before')::timestamptz))
        or (op='feed' and m.expires_at>now() and (m.owner_id=me or
          (d.recipient=me and exists(select from private.moment_friends(m.owner_id)
            where peer_id=me and (m.audience='friends' or close_friend))
            and p.account_status='active' and not p.is_suspended)))
      order by m.created_at desc limit case when op='archive' then 30 end
    ) row_data;
    return coalesce(result,'[]');
  end if;

  if op in ('publish','edit','delete') then
    perform pg_advisory_xact_lock(hashtextextended('moment:'||me::text,0));
    if op<>'delete' and (args->>'track') like 'catalog:%' and not exists(
      select from public.note_music where 'catalog:'||id::text=(args->>'track') and active
        and (available_until is null or available_until>now())
    ) then raise exception 'Track unavailable'; end if;
    if op='publish' then
      if mode='note' then delete from private.moments where owner_id=me and kind='note' and expires_at<=now(); end if;
      if length(args->>'photo')>2796204 or length(args->>'preview')>16384 then raise exception 'Image too large'; end if;
      insert into private.moments(owner_id,kind,body,theme,track,gif,audience,single_view,photo,preview)
      values(me,mode,txt,coalesce((args->>'theme')::int,0),args->>'track',args->>'gif',scope,
        coalesce((args->>'once')::boolean,false),decode(args->>'photo','base64'),decode(args->>'preview','base64')) returning id into item;
    else
      select array_agg(recipient) into targets from private.moment_delivery where moment_id=item;
      if op='delete' then
        delete from private.moments where id=item and owner_id=me;
        if not found then raise exception 'Unavailable'; end if;
        perform private.signal_moments(array_append(targets,me));
        return 'true';
      end if;
      update private.moments set body=txt,theme=(args->>'theme')::int,track=args->>'track',gif=args->>'gif',audience=scope
        where id=item and owner_id=me and kind='note' and expires_at>now();
      if not found then raise exception 'Unavailable'; end if;
      delete from private.moment_delivery d where d.moment_id=item and not exists(
        select from private.moment_friends(me) f where f.peer_id=d.recipient and (scope='friends' or close_friend));
    end if;
    insert into private.moment_delivery(moment_id,recipient)
      select item,peer_id from private.moment_friends(me) where scope='friends' or close_friend
      on conflict do nothing;
    if scope='close' and not exists(select from private.moment_delivery where moment_id=item) then
      raise exception 'Empty circle';
    end if;
    if op='publish' then
      insert into public.user_notifications(user_id,created_by,source_id,kind,title,body,action_route)
        select recipient,me,item,'update',case mode when 'note' then 'Note mới' else 'Instant mới' end,
        'Bạn có chia sẻ mới trong hộp thư.','/messages' from private.moment_delivery where moment_id=item;
    end if;
    perform private.signal_moments(array_append(targets,me)||array(select recipient from private.moment_delivery where moment_id=item));
    return jsonb_build_object('id',item);
  end if;

  select owner_id,kind,single_view,audience into author,mode,is_once,scope from private.moments m
    where m.id=item and (m.expires_at>now() or (m.owner_id=me and m.kind='instant')) for share;
  if not found then raise exception 'Unavailable'; end if;
  if author<>me then
    select opened_at is not null into seen from private.moment_delivery where moment_id=item and recipient=me for update;
    if not found or not exists(select from private.moment_friends(author)
      where peer_id=me and (scope='friends' or close_friend))
      or not exists(select from public.profiles where id=author and account_status='active' and not is_suspended)
      then raise exception 'Unavailable'; end if;
    if op='open' then
      if is_once and seen then raise exception 'Already opened'; end if;
      update private.moment_delivery set opened_at=coalesce(opened_at,now()) where moment_id=item and recipient=me;
      if is_once then perform private.signal_moments(array[me]); end if;
    elsif is_once and not seen then raise exception 'Open first';
    elsif op='reply' then
      if length(txt) not between 1 and 900 then raise exception 'Invalid reply'; end if;
      room:=private.moment_chat(me,author,case mode when 'note' then '↩ Note · ' else '↩ Instant · ' end||txt);
      return jsonb_build_object('room',room);
    elsif op='react' then
      update private.moment_delivery set reaction=emoji where moment_id=item and recipient=me;
      if emoji is not null then
        room:=private.moment_chat(me,author,emoji||case mode when 'note' then ' · Note' else ' · Instant' end);
      end if;
      perform private.signal_moments(array[author,me]);
      return jsonb_build_object('room',room);
    end if;
  end if;
  if op='open' and mode='instant' then
    return (select jsonb_build_object('photo',replace(encode(photo,'base64'),chr(10),'')) from private.moments where id=item);
  end if;
  raise exception 'Unavailable';
end;
$$;

create function public.inbox_moments(p_action text,p_input jsonb default '{}') returns jsonb
language sql security invoker set search_path='' as $$
  select private.moment_api(p_action,p_input)
$$;
revoke all on function public.inbox_moments(text,jsonb),private.moment_api(text,jsonb) from public,anon,authenticated;
grant execute on function public.inbox_moments(text,jsonb),private.moment_api(text,jsonb) to authenticated;
notify pgrst,'reload schema';
