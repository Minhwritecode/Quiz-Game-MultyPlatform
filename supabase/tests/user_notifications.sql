\set ON_ERROR_STOP on
begin;
insert into auth.users(id, email) values
 ('99999999-9999-4999-8999-999999999901','notification-admin@papyrus.test'),
 ('99999999-9999-4999-8999-999999999902','notification-user@papyrus.test'),
 ('99999999-9999-4999-8999-999999999903','notification-outsider@papyrus.test');
update public.profiles set role='superadmin'
where id='99999999-9999-4999-8999-999999999901';

set local role authenticated;
select set_config('request.jwt.claim.sub','99999999-9999-4999-8999-999999999901',true);
do $$ begin
  perform * from public.publish_admin_notification(
    '99999999-9999-4999-8999-999999999902','system','Thông báo riêng','Nội dung','/community'
  );
  perform * from public.publish_admin_notification(
    null,'update','Thông báo chung','Cập nhật','/'
  );
end $$;

select set_config('request.jwt.claim.sub','99999999-9999-4999-8999-999999999902',true);
do $$ declare changed integer; begin
  if (select count(*) from public.user_notifications) <> 2 then
    raise exception 'Recipient did not receive both targeted and broadcast notifications';
  end if;
  if not exists(select 1 from public.user_notifications
      where user_id=auth.uid() and title='Thông báo riêng') then
    raise exception 'Targeted notification missing';
  end if;
  if has_column_privilege('authenticated','public.user_notifications','title','UPDATE')
      or not has_column_privilege('authenticated','public.user_notifications','read','UPDATE') then
    raise exception 'Notification update must be limited to read state';
  end if;
  update public.user_notifications set read=true where user_id=auth.uid();
  get diagnostics changed = row_count;
  if changed <> 1 then raise exception 'Recipient could not mark their notification read'; end if;
  if public.mark_user_notifications_read(array(select id from public.user_notifications)) <> 2 then
    raise exception 'Recipient read receipts were not stored';
  end if;
  if has_function_privilege('anon','public.publish_admin_notification(uuid,text,text,text,text)','EXECUTE') then
    raise exception 'Anonymous notification publishing is exposed';
  end if;
end $$;

select set_config('request.jwt.claim.sub','99999999-9999-4999-8999-999999999903',true);
do $$ begin
  if (select count(*) from public.user_notifications) <> 1 then
    raise exception 'Private notification leaked to a different account';
  end if;
  if public.mark_user_notifications_read(array(select id from public.user_notifications)) <> 1 then
    raise exception 'Broadcast read receipt was not stored for the second user';
  end if;
  begin
    perform * from public.publish_admin_notification(
      null,'system','Unauthorized','Nope','/'
    );
    raise exception 'Non-admin notification publishing was allowed';
  exception when insufficient_privilege then null;
  end;
end $$;

reset role;
do $$ begin
  if not exists(select 1 from pg_publication_tables
      where pubname='supabase_realtime' and schemaname='public' and tablename='user_notifications') then
    raise exception 'Notifications are not published to Realtime';
  end if;
end $$;
rollback;
