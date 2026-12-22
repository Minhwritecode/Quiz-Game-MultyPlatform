import { processBillingCheckout } from './billingService';

jest.mock('@/core/network/supabase', () => ({ supabase: null }));

const runtime = globalThis as typeof globalThis & { __DEV__: boolean };
const initialDev = runtime.__DEV__;
afterEach(() => { runtime.__DEV__ = initialDev; });

test('release builds cannot grant an offline subscription or token pack', async () => {
  runtime.__DEV__ = false;
  for (const plan of ['archmage_yearly', 'token_pack_100'] as const) {
    await expect(processBillingCheckout(plan, 'stripe')).rejects.toThrow('billing_unavailable');
  }
});

test('development simulation preserves the current tier on token top-up', async () => {
  runtime.__DEV__ = true;
  await expect(processBillingCheckout('token_pack_100', 'iap_google', {
    tier: 'apprentice', tokenBalance: 8,
  })).resolves.toMatchObject({ membershipTier: 'apprentice', tokenBalance: 108 });
});
