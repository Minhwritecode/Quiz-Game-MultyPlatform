import { supabase } from '@/core/network/supabase';
import {
  BILLING_PLANS,
  type BillingPlanId,
  type BillingPlanOption,
  type BillingProvider,
  type BillingSubscriptionRecord,
} from '../domain/billing';

export {
  BILLING_PLANS,
  type BillingPlanId,
  type BillingPlanOption,
  type BillingProvider,
  type BillingSubscriptionRecord,
};

export async function processBillingCheckout(
  planId: BillingPlanId,
  provider: BillingProvider,
  currentState?: { tier?: 'apprentice' | 'archmage'; tokenBalance?: number | null }
): Promise<{
  ok: boolean;
  checkoutUrl?: string | null;
  membershipTier: 'apprentice' | 'archmage';
  tokenBalance: number;
  subscriptionId: string;
}> {
  const plan = BILLING_PLANS.find((p) => p.id === planId) ?? BILLING_PLANS[0]!;

  // The development simulator must never create a real checkout or settle a ledger entry.
  if (!__DEV__) throw new Error('billing_unavailable');

  const nextTier: 'apprentice' | 'archmage' =
    planId !== 'token_pack_100' ? 'archmage' : currentState?.tier ?? 'apprentice';
  const currentTokens = currentState?.tokenBalance ?? 50;
  const nextTokens = currentTokens + plan.bonusTokens;

  return {
    ok: true,
    membershipTier: nextTier,
    tokenBalance: nextTokens,
    subscriptionId: `sub-local-${provider}-${Date.now()}`,
  };
}

export async function fetchBillingHistory(): Promise<BillingSubscriptionRecord[]> {
  if (!supabase) return [];
  try {
    const { data: sessionData } = await supabase.auth.getSession();
    if (!sessionData.session) return [];
    const { data, error } = await supabase
      .from('billing_subscriptions')
      .select('id, plan_id, provider, status, amount_vnd, bonus_tokens, created_at')
      .order('created_at', { ascending: false })
      .limit(10);

    if (error || !Array.isArray(data)) return [];
    return data.map((row) => ({
      id: String(row.id),
      planId: (row.plan_id as BillingPlanId) ?? 'archmage_monthly',
      provider: (row.provider as BillingProvider) ?? 'stripe',
      status: (row.status as BillingSubscriptionRecord['status']) ?? 'active',
      amountVnd: Number(row.amount_vnd ?? 79000),
      bonusTokens: Number(row.bonus_tokens ?? 100),
      createdAt: String(row.created_at ?? new Date().toISOString()),
    }));
  } catch {
    return [];
  }
}
