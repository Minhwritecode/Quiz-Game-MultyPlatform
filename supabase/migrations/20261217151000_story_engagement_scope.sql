-- Clients send a full snapshot. Apply only the caller's changes to the locked row.
create or replace function public.sync_social_story_engagement(
  p_story_id uuid, p_viewed_by_ids text[] default null, p_reactions jsonb default null
) returns boolean language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  story public.social_stories%rowtype;
  entry record;
  users jsonb;
begin
  if uid is null or jsonb_typeof(p_reactions) <> 'object' then return false; end if;
  select * into story from public.social_stories
    where id = p_story_id and (author_id = uid or
      ((expires_at > now() or pinned_on_profile) and public.can_view_social_profile(author_id, uid)))
    for update;
  if not found then return false; end if;

  if uid::text = any(p_viewed_by_ids) and not (uid::text = any(story.viewed_by_ids)) then
    story.viewed_by_ids := array_append(story.viewed_by_ids, uid::text);
  end if;
  for entry in select * from jsonb_each(p_reactions) loop
    if length(entry.key) not between 1 and 32 or jsonb_typeof(entry.value) <> 'array' then return false; end if;
    users := coalesce(story.reactions -> entry.key, '[]'::jsonb);
    if jsonb_typeof(users) <> 'array' then return false; end if;
    users := users - uid::text;
    if entry.value @> jsonb_build_array(uid::text) then
      users := users || jsonb_build_array(uid::text);
    end if;
    if users = '[]'::jsonb then
      story.reactions := story.reactions - entry.key;
    else
      story.reactions := jsonb_set(story.reactions, array[entry.key], users);
    end if;
  end loop;
  update public.social_stories set viewed_by_ids = story.viewed_by_ids, reactions = story.reactions
    where id = p_story_id;
  return true;
end;
$$;
revoke all on function public.sync_social_story_engagement(uuid,text[],jsonb) from public, anon;
grant execute on function public.sync_social_story_engagement(uuid,text[],jsonb) to authenticated;
