-- Only the receipt verifier may access the mapping or settle a purchase.
-- A random, non-identifying alias is sent to Samsung, never a profile or email.
create table public.galaxy_accounts (
  owner_id uuid primary key references auth.users on delete cascade,
  alias uuid not null unique default gen_random_uuid()
);
create table public.galaxy_receipts (
  purchase_id text primary key,
  payment_id text not null unique,
  owner_id uuid references auth.users on delete set null,
  test boolean not null,
  state text not null check (state in ('credited','cancelled','review')),
  created_at timestamptz not null default now()
);
create index galaxy_receipt_owner on public.galaxy_receipts(owner_id,created_at desc);
alter table public.galaxy_accounts enable row level security;
alter table public.galaxy_receipts enable row level security;
revoke all on public.galaxy_accounts, public.galaxy_receipts from public, anon, authenticated;
grant select, insert on public.galaxy_accounts to service_role;
grant select, insert, update on public.galaxy_receipts to service_role;
grant select, insert, update on public.ai_token_wallets to service_role;
grant insert, select on public.ai_token_transactions to service_role;

create function public.galaxy_settle(p_owner uuid, p_alias uuid, p_purchase text,
  p_payment text, p_test boolean, p_cancel boolean, p_consumed boolean)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare
  receipt public.galaxy_receipts;
  bal integer;
  added boolean := false;
begin
  if p_purchase is null or length(p_purchase) not between 1 and 256 or
    p_payment is null or length(p_payment) not between 1 and 256 or
    p_test is null or p_cancel is null or p_consumed is null or
    not exists(select 1 from public.galaxy_accounts where owner_id=p_owner and alias=p_alias)
    then raise exception 'invalid_receipt'; end if;

  -- A consumed receipt can only be replayed to read an existing result.
  if not p_consumed and not p_cancel then
    insert into public.galaxy_receipts(purchase_id,payment_id,owner_id,test,state)
    values(p_purchase,p_payment,p_owner,p_test,'credited') on conflict do nothing;
    added := found;
  end if;
  select * into receipt from public.galaxy_receipts where purchase_id=p_purchase for update;
  if not found or receipt.owner_id is distinct from p_owner or receipt.payment_id<>p_payment
     or receipt.test<>p_test then raise exception 'receipt_mismatch'; end if;

  if not p_test then
    insert into public.ai_token_wallets(user_id) values(p_owner) on conflict do nothing;
    select balance into bal from public.ai_token_wallets where user_id=p_owner for update;
    if added then
      update public.ai_token_wallets set balance=balance+100,updated_at=now()
        where user_id=p_owner returning balance into bal;
      insert into public.ai_token_transactions(user_id,delta,reason) values(p_owner,100,'samsung_iap');
    end if;
  end if;

  if p_cancel and receipt.state='credited' then
    if not p_test and bal<100 then
      receipt.state := 'review';
    else
      if not p_test then
        update public.ai_token_wallets set balance=balance-100,updated_at=now()
          where user_id=p_owner returning balance into bal;
        insert into public.ai_token_transactions(user_id,delta,reason) values(p_owner,-100,'samsung_refund');
      end if;
      receipt.state := 'cancelled';
    end if;
    update public.galaxy_receipts set state=receipt.state where purchase_id=p_purchase;
  end if;
  return jsonb_build_object('state',receipt.state,'balance',bal,'test',p_test,'added',added);
end $$;
revoke all on function public.galaxy_settle(uuid,uuid,text,text,boolean,boolean,boolean) from public,anon,authenticated;
grant execute on function public.galaxy_settle(uuid,uuid,text,text,boolean,boolean,boolean) to service_role;

-- Generation failures refund an actual reservation once. Existing profiles
-- retain their wallet, transaction history, and daily streaming quota.
revoke execute on function public.refund_ai_tokens(integer,text,uuid) from public,anon,authenticated;
create table public.ai_generation_charges (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users on delete cascade,
  refunded boolean not null default false,
  created_at timestamptz not null default now()
);
alter table public.ai_generation_charges enable row level security;
revoke all on public.ai_generation_charges from public,anon,authenticated;
grant select,insert,update on public.ai_generation_charges to service_role;
create function public.charge_generation(p_owner uuid,p_refund uuid default null)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare charge uuid; bal integer;
begin
  if p_refund is null then
    insert into public.ai_token_wallets(user_id) values(p_owner) on conflict do nothing;
    update public.ai_token_wallets set balance=balance-1,updated_at=now()
      where user_id=p_owner and balance>=1 returning balance into bal;
    if not found then raise exception 'insufficient_ai_tokens'; end if;
    insert into public.ai_generation_charges(owner_id) values(p_owner) returning id into charge;
    insert into public.ai_token_transactions(user_id,delta,reason) values(p_owner,-1,'ai_generation');
  else
    update public.ai_generation_charges set refunded=true
      where id=p_refund and owner_id=p_owner and not refunded returning id into charge;
    if not found then raise exception 'invalid_charge'; end if;
    update public.ai_token_wallets set balance=balance+1,updated_at=now()
      where user_id=p_owner returning balance into bal;
    insert into public.ai_token_transactions(user_id,delta,reason) values(p_owner,1,'ai_generation_refund');
  end if;
  return jsonb_build_object('charge',charge,'balance',bal);
end $$;
revoke all on function public.charge_generation(uuid,uuid) from public,anon,authenticated;
grant execute on function public.charge_generation(uuid,uuid) to service_role;
