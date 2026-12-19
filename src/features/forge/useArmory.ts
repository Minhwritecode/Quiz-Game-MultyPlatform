import { useCallback } from 'react';
import { AppState, Platform } from 'react-native';
import { useFocusEffect } from 'expo-router';
import { useStore } from 'zustand';
import { supabase } from '@/core/network/supabase';
import { useAuthStore } from '@/core/state/useAuthStore';
import { preferenceStorage } from '@/features/preferences/data/storage';
import { createArmory, swordSchema, type ArmorySync, type Sword } from './armory';

const sync: ArmorySync = async (owner, blades, selection) => {
  if (!supabase || useAuthStore.getState().user?.id !== owner) throw new Error('armory_offline');
  if (blades.length) {
    const { error } = await supabase.from('forge_weapons')
      .upsert(blades.map(s => ({ ...s, owner_id: owner })), { onConflict: 'owner_id,id', ignoreDuplicates: true });
    if (error) throw error;
  }
  if (selection !== undefined) {
    const { error } = await supabase.from('forge_loadouts').upsert({ owner_id: owner, equipped_id: selection });
    if (error) throw error;
  }
  const loadout = await supabase.from('forge_loadouts').select('equipped_id').eq('owner_id', owner).maybeSingle();
  if (loadout.error) throw loadout.error;
  const swords: Sword[] = [];
  const limit = 250;
  for (;;) {
    const { data, error } = await supabase.from('forge_weapons').select('id,marks,forged_at')
      .eq('owner_id', owner).order('forged_at', { ascending: false }).order('id')
      .range(swords.length, swords.length + limit - 1);
    if (error) throw error;
    swords.push(...swordSchema.array().parse(data));
    if (data.length < limit) break;
  }
  if (useAuthStore.getState().user?.id !== owner) throw new Error('armory_account_changed');
  return { swords, equipped: loadout.data?.equipped_id ?? null };
};

const inventories = new Map<string, ReturnType<typeof createArmory>>();
function inventoryFor(owner: string) {
  let inventory = inventories.get(owner);
  if (!inventory) {
    inventory = createArmory(owner, preferenceStorage, owner === 'guest' ? undefined : sync);
    inventories.set(owner, inventory);
  }
  return inventory;
}

export function useArmory() {
  const owner = useAuthStore(s => s.user?.id ?? 'guest');
  const inventory = inventoryFor(owner);
  const state = useStore(inventory.store);
  useFocusEffect(useCallback(() => {
    const refresh = () => { void inventory.refresh(); };
    refresh();
    const listener = AppState.addEventListener('change', status => {
      if (status === 'active') refresh();
    });
    if (Platform.OS === 'web') window.addEventListener('online', refresh);
    return () => {
      listener.remove();
      if (Platform.OS === 'web') window.removeEventListener('online', refresh);
    };
  }, [inventory]));
  return { ...state, ...inventory, sword: state.swords.find(item => item.id === state.equipped) };
}
