-- Client-selected references are not payment receipts. Only a trusted backend
-- may settle a pending subscription after verifying the provider transaction.
-- Existing subscriptions, grants from gifts and read access are unchanged.
revoke execute on function public.confirm_billing_payment(uuid, text)
  from public, anon, authenticated;
