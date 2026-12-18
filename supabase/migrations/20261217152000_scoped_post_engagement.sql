-- Source only. Preserve foreign actors even when the client edited a stale snapshot.
create or replace function public.merge_actor_reactions(current_map jsonb, proposed jsonb, actor text)
returns jsonb language plpgsql immutable set search_path = '' as $$
declare result jsonb := '{}'::jsonb; k text; ids jsonb;
begin
  if proposed is null then return current_map; end if;
  for k in select jsonb_object_keys(coalesce(current_map,'{}') || proposed) loop
    if length(k) not between 1 and 32 then continue; end if;
    ids := coalesce(current_map->k,'[]') - actor;
    if (proposed->k) @> jsonb_build_array(actor) then ids := ids || jsonb_build_array(actor); end if;
    if ids <> '[]' then result := jsonb_set(result,array[k],ids); end if;
  end loop;
  return result;
end;
$$;
revoke all on function public.merge_actor_reactions(jsonb,jsonb,text) from public,anon,authenticated;

create or replace function public.sync_social_post_engagement(
  p_post_id uuid, p_reactions_map jsonb default null, p_comments_snapshot jsonb default null,
  p_poll_snapshot jsonb default null, p_reposted_by_ids text[] default null
) returns boolean language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  p public.social_posts%rowtype;
  item jsonb; prev jsonb; idx integer; can_reply boolean;
  options jsonb := '[]'; voters jsonb; voted boolean := false;
begin
  if uid is null then return false; end if;
  select * into p from public.social_posts where id=p_post_id for update;
  if not found or public.can_view_social_post(p,uid) is not true or p.lifecycle_status <> 'published'
     or p.expires_at <= now() then return false; end if;
  can_reply := uid=p.author_id or case p.reply_permission
    when 'everyone' then true
    when 'mentioned' then uid=any(p.mentioned_user_ids)
    when 'selected' then false -- no selected_reply_ids column in the current schema
    when 'followers' then exists(select from public.social_follows where follower_id=uid and following_id=p.author_id and status='accepted')
    when 'friends' then exists(select from public.social_friend_requests where status='accepted'
      and ((sender_id=uid and receiver_id=p.author_id) or (receiver_id=uid and sender_id=p.author_id)))
    else false end;
  p.comments_snapshot := coalesce(p.comments_snapshot,'[]');
  for item in select value from jsonb_array_elements(p_comments_snapshot) loop
    if coalesce(item->>'id','')='' or item->>'postId' is distinct from p.id::text then continue; end if;
    select value,ordinality-1 into prev,idx from jsonb_array_elements(p.comments_snapshot) with ordinality
      where value->>'id'=item->>'id' limit 1;
    if item->>'remove'='true' then
      if prev->>'authorId'=uid::text then p.comments_snapshot:=p.comments_snapshot - idx; end if;
      continue;
    end if;
    if not found then
      if item->>'authorId' is distinct from uid::text then continue; end if;
      if can_reply is not true or (btrim(coalesce(item->>'content',''))='' and coalesce(item->'mediaItem','null')='null')
         or (item->>'parentCommentId' is not null and not exists (
         select from jsonb_array_elements(p.comments_snapshot) where value->>'id'=item->>'parentCommentId')) then return false; end if;
      item := item || jsonb_build_object('reactions','{}'::jsonb,'isPinned',false,'createdAt',now());
      p.comments_snapshot := p.comments_snapshot || jsonb_build_array(item);
    else
      if prev->>'authorId'=uid::text and item->>'isEdited'='true' and
          coalesce(item->>'updatedAt','') > coalesce(prev->>'updatedAt','') then
        prev := prev || jsonb_build_object('content',item->>'content','isEdited',true,'updatedAt',item->>'updatedAt');
      end if;
      if uid=p.author_id and jsonb_typeof(item->'isPinned')='boolean' then prev:=jsonb_set(prev,'{isPinned}',item->'isPinned'); end if;
      prev := jsonb_set(prev,'{reactions}',public.merge_actor_reactions(coalesce(prev->'reactions','{}'),item->'reactions',uid::text));
      p.comments_snapshot := jsonb_set(p.comments_snapshot,array[idx::text],prev);
    end if;
  end loop;
  if p_reposted_by_ids is not null then
    p.reposted_by_ids := array_remove(p.reposted_by_ids,uid::text);
    if uid::text=any(p_reposted_by_ids) then p.reposted_by_ids := array_append(p.reposted_by_ids,uid::text); end if;
  end if;
  if p.poll_snapshot->>'id'=p_poll_snapshot->>'id' and p.poll_snapshot->>'isClosed'='false'
     and coalesce((p.poll_snapshot->>'expiresAt')::timestamptz,'infinity')>now() and
     (p.poll_snapshot->>'allowChangeVote'='true' or not exists (
       select from jsonb_array_elements(p.poll_snapshot->'options') where value->'voterIds' ? uid::text)) then
    for item in select value from jsonb_array_elements(p.poll_snapshot->'options') loop
      voters := coalesce(item->'voterIds','[]') - uid::text;
      if exists(select from jsonb_array_elements(p_poll_snapshot->'options')
        where value->>'id'=item->>'id' and value->'voterIds' ? uid::text) then
        if voted and p.poll_snapshot->>'allowMultiple' is distinct from 'true' then return false; end if;
        voted:=true;
        voters:=voters || jsonb_build_array(uid::text);
      end if;
      options:=options || jsonb_build_array(jsonb_set(item,'{voterIds}',voters));
    end loop;
    p.poll_snapshot:=jsonb_set(p.poll_snapshot,'{options}',options);
  end if;
  update public.social_posts set reactions_map=public.merge_actor_reactions(p.reactions_map,p_reactions_map,uid::text),
    comments_snapshot=p.comments_snapshot, poll_snapshot=p.poll_snapshot, reposted_by_ids=p.reposted_by_ids, updated_at=now()
    where id=p.id;
  return true;
end;
$$;
revoke all on function public.sync_social_post_engagement(uuid,jsonb,jsonb,jsonb,text[]) from public,anon;
grant execute on function public.sync_social_post_engagement(uuid,jsonb,jsonb,jsonb,text[]) to authenticated;
