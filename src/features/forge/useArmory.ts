import { useCallback } from 'react';
import { AppState, Platform } from 'react-native';
import { useFocusEffect } from 'expo-router';
import { useStore } from 'zustand';
import { useAuthStore } from '@/core/state/useAuthStore';
import { inventoryFor } from '@/composition/forge';

export function useArmory() {
  const owner = useAuthStore(s => s.user?.id ?? 'guest');
  const inventory = inventoryFor(owner);
  const state = useStore(inventory.store);
  useFocusEffect(useCallback(() => {
    const refresh = () => { void inventory.refresh(); };
    void inventory.refreshIfStale();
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
