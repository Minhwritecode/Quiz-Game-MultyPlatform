import { useAuthStore } from '@/core/state/useAuthStore';
import { createArmory, inventoryCache } from '@/features/forge/armory';
import { armorySync } from '@/features/forge/data/remoteArmory';
import { preferenceStorage } from '@/features/preferences/data/storage';

const sync = armorySync(() => useAuthStore.getState().user?.id);

export const inventoryFor = inventoryCache(owner =>
  createArmory(owner, preferenceStorage, owner === 'guest' ? undefined : sync)
);
