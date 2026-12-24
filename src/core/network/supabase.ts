import AsyncStorage from '@react-native-async-storage/async-storage';
import { createClient } from '@supabase/supabase-js';
import { Platform } from 'react-native';
import { readPublicSupabaseEnv, validateSupabaseConfig } from './supabaseConfig';

const configResult = validateSupabaseConfig(readPublicSupabaseEnv());
export const supabaseConfig = configResult.ok ? configResult.config : null;
export const supabaseConfigError = configResult.ok ? null : configResult.message;

if (!configResult.ok && configResult.reason !== 'missing' && __DEV__) {
  console.warn(`[Papyrus] ${configResult.message}`);
}

/**
 * Reliable web storage adapter backed directly by window.localStorage.
 * Prevents Safari PWA / Web cold-start session drops that occur when async
 * wrappers lag behind initial auth bootstrap.
 */
const webLocalStorageAdapter = {
  getItem: (storageKey: string): string | null => {
    try {
      if (typeof window === 'undefined' || !window.localStorage) return null;
      return window.localStorage.getItem(storageKey);
    } catch {
      return null;
    }
  },
  setItem: (storageKey: string, value: string): void => {
    try {
      if (typeof window !== 'undefined' && window.localStorage) {
        window.localStorage.setItem(storageKey, value);
      }
    } catch {
      // Ignore storage quota or private-mode restrictions
    }
  },
  removeItem: (storageKey: string): void => {
    try {
      if (typeof window !== 'undefined' && window.localStorage) {
        window.localStorage.removeItem(storageKey);
      }
    } catch {
      // Ignore
    }
  },
};

export const supabase = supabaseConfig
  ? createClient(supabaseConfig.url, supabaseConfig.anonKey, {
      auth: {
        storage: Platform.OS === 'web' ? webLocalStorageAdapter : AsyncStorage,
        storageKey: 'papyrus-auth-session',
        autoRefreshToken: true,
        persistSession: true,
        detectSessionInUrl: Platform.OS === 'web',
      },
    })
  : null;

export const isSupabaseConfigured = Boolean(supabase);
