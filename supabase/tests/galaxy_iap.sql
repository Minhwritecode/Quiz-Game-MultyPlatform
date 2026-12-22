\set ON_ERROR_STOP on
begin;
create function pg_temp.check_result(ok boolean) returns void language plpgsql as $$
begin if ok is distinct from true then raise exception 'Galaxy assertion failed'; end if; end $$;
insert into auth.users(id) values ('da100000-0000-4000-8000-000000000001'),('da100000-0000-4000-8000-000000000002');
select pg_temp.check_result(not has_function_privilege(r,'public.galaxy_settle(uuid,uuid,text,text,boolean,boolean,boolean)','execute')
  and not has_function_privilege(r,'public.charge_generation(uuid,uuid)','execute')
  and not has_function_privilege(r,'public.refund_ai_tokens(integer,text,uuid)','execute')
  and not has_table_privilege(r,'public.galaxy_receipts','select')
  and not has_table_privilege(r,'public.galaxy_accounts','insert'))
from (values ('authenticated'),('anon')) roles(r);
set local role service_role;
do $$
declare
  u uuid := 'da100000-0000-4000-8000-000000000001';
  v uuid := 'da100000-0000-4000-8000-000000000002';
  a uuid; b uuid; result jsonb; charge uuid;
begin
  insert into public.galaxy_accounts(owner_id) values(u) returning alias into a;
  insert into public.galaxy_accounts(owner_id) values(v) returning alias into b;
  result := public.galaxy_settle(u,a,'test','testpay',true,false,false);
  perform pg_temp.check_result((result->>'test')::boolean and not exists(select from public.ai_token_wallets where user_id=u));
  result := public.galaxy_settle(u,a,'one','pay',false,false,false);
  perform pg_temp.check_result(result->>'balance'='150' and result->>'added'='true');
  result := public.galaxy_settle(u,a,'one','pay',false,false,true);
  perform pg_temp.check_result(result->>'balance'='150' and result->>'added'='false');
  begin
    perform public.galaxy_settle(v,b,'one','pay',false,false,false);
    raise exception 'duplicate accepted';
  exception when others then if sqlerrm <> 'receipt_mismatch' then raise; end if; end;
  begin
    perform public.galaxy_settle(u,a,'two','pay',false,false,false);
    raise exception 'payment replay accepted';
  exception when others then if sqlerrm <> 'receipt_mismatch' then raise; end if; end;
  begin
    perform public.galaxy_settle(u,a,'used','used',false,false,true);
    raise exception 'consumed purchase accepted';
  exception when others then if sqlerrm <> 'receipt_mismatch' then raise; end if; end;
  result := public.galaxy_settle(u,a,'one','pay',false,true,true);
  perform pg_temp.check_result(result->>'balance'='50' and result->>'state'='cancelled');
  result := public.galaxy_settle(u,a,'one','pay',false,false,false);
  perform pg_temp.check_result(result->>'balance'='50' and result->>'state'='cancelled');
  result := public.charge_generation(u);
  charge := (result->>'charge')::uuid;
  perform pg_temp.check_result(result->>'balance'='49');
  result := public.charge_generation(u,charge);
  perform pg_temp.check_result(result->>'balance'='50');
  begin
    perform public.charge_generation(u,charge);
    raise exception 'double refund accepted';
  exception when others then if sqlerrm <> 'invalid_charge' then raise; end if; end;
end $$;
rollback;
