import { NativeModules, Platform } from 'react-native';
import { supabase } from '@/core/network/supabase';

interface GalaxyBridge {
  mode: 'registration' | 'test' | 'production';
  price(): Promise<string>;
  owned(): Promise<{account: string; purchaseId: string}[]>;
  buy(alias: string): Promise<string>;
  consume(id: string): Promise<boolean>;
}

const bridge: GalaxyBridge | undefined = Platform.OS === 'android' ? NativeModules.PapyrusGalaxy : undefined;
export const isGalaxy = Boolean(bridge);
export const galaxyTest = bridge?.mode === 'test';

async function call(owner: string, purchaseId?: string) {
  if (!supabase) throw Error('offline');
  const {data: session} = await supabase.auth.getSession();
  if (session.session?.user.id !== owner) throw Error('account_changed');
  const {data,error} = await supabase.functions.invoke('galaxy-iap', {
    body: purchaseId ? {action:'verify',purchaseId} : {action:'status'},
  });
  if (error || !data || (data.enabled !== false && data.owner !== owner)) throw Error('verification');
  return data;
}

async function account(owner: string) {
  const status = await call(owner);
  if (!status.enabled || status.mode !== bridge?.mode.toUpperCase() ||
      typeof status.account !== 'string' || !status.account) return null;
  return status.account as string;
}

async function deliver(owner: string, purchaseId: string) {
  if (!bridge || !purchaseId) throw Error('missing_receipt');
  const result = await call(owner, purchaseId);
  if (result.state !== 'credited' || result.test !== galaxyTest ||
      (!result.test && !Number.isInteger(result.balance))) throw Error('verification');
  // Always commit on the server before consumption. A retry reads the same ledger entry.
  if (!result.consumed && !await bridge.consume(purchaseId)) throw Error('delivery');
  return result.balance as number | null;
}

let active: Promise<unknown> | undefined;

export interface GalaxyOffer { price: string; restored: boolean; balance: number | null }

export async function galaxyCheckout(owner: string, buy = false): Promise<GalaxyOffer | null> {
  if (!bridge || bridge.mode === 'registration' || !owner) return null;
  // A mount, foreground event and manual retry can overlap. Serialize the SDK calls.
  if (active && buy) throw Error('busy');
  while (active) await active.catch(() => undefined);
  const request = async () => {
    const alias = await account(owner);
    if (!alias) return null;
    const pending = await bridge.owned();
    let restored = false;
    let balance: number | null = null;
    for (const item of pending) {
      if (item.account !== alias) throw Error('other_account');
      balance = await deliver(owner, item.purchaseId);
      restored = true;
    }
    const price = await bridge.price();
    if (typeof price !== 'string' || !price.trim()) throw Error('unavailable');
    if (buy && !restored) {
      if (await account(owner) !== alias) throw Error('account_changed');
      balance = await deliver(owner, await bridge.buy(alias));
    }
    return {price,restored,balance};
  };
  const task = request().finally(() => { active = undefined; });
  active = task;
  return task;
}
