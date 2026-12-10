import { supabase } from '@/core/network/supabase';
import { AppState } from 'react-native';
import type { FriendSearchCandidate } from '../domain/repository';

export interface LiveScholarPresence {
  id: string;
  displayName: string;
  scholarCode: string;
  avatarUrl: string | null;
  eloRating: number;
  totalScore: number;
}

const onlineScholars = new Map<string, LiveScholarPresence>();
const listeners = new Set<() => void>();

function notify() {
  listeners.forEach((fn) => {
    try {
      fn();
    } catch {
      // Ignore
    }
  });
}

export function formatScholarCode(userId: string): string {
  return `PAPY-${userId.replace(/-/g, '').slice(0, 6).toUpperCase()}`;
}

export function registerScholarPresence(userId?: string) {
  const client = supabase;
  let active = true;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let refreshing = false;
  async function refresh() {
    if (!client || !userId || !active || refreshing || AppState.currentState === 'background') return;
    clearTimeout(timer);
    refreshing = true;
    try {
      const { data, error } = await client.rpc('refresh_scholar_presence');
      if (!active) return;
      onlineScholars.clear();
      if (!error && Array.isArray(data)) {
        for (const row of data) {
          onlineScholars.set(row.id, {
            id: row.id, displayName: row.display_name, scholarCode: formatScholarCode(row.id),
            avatarUrl: row.avatar_url, eloRating: row.elo_rating, totalScore: Number(row.total_score),
          });
        }
      }
      notify();
    } catch {
      if (active) { onlineScholars.clear(); notify(); }
    } finally {
      refreshing = false;
      if (active) timer = setTimeout(refresh, 60000);
    }
  }
  void refresh();
  const listener = AppState.addEventListener('change', state => { if (state === 'active') void refresh(); });
  return () => {
    active = false;
    clearTimeout(timer);
    listener.remove();
    onlineScholars.clear();
    notify();
  };
}

export function getOnlineScholarCandidates(excludeUserId?: string): FriendSearchCandidate[] {
  const out: FriendSearchCandidate[] = [];
  onlineScholars.forEach((s) => {
    if (s.id === excludeUserId) return;
    out.push({
      id: s.id,
      displayName: s.displayName,
      avatarUrl: s.avatarUrl,
      eloRating: s.eloRating,
      totalScore: s.totalScore,
    });
  });
  return out;
}

export function searchOnlineScholars(query: string, excludeUserId?: string): FriendSearchCandidate[] {
  const q = query.trim().toLowerCase();
  if (!q) return getOnlineScholarCandidates(excludeUserId);
  const out: FriendSearchCandidate[] = [];
  onlineScholars.forEach((s) => {
    if (s.id === excludeUserId) return;
    const hay = `${s.displayName} ${s.scholarCode}`.toLowerCase();
    if (hay.includes(q)) {
      out.push({
        id: s.id,
        displayName: s.displayName,
        avatarUrl: s.avatarUrl,
        eloRating: s.eloRating,
        totalScore: s.totalScore,
      });
    }
  });
  return out;
}

export function subscribeOnlineScholars(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
