import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';
import { useFocusEffect } from 'expo-router';
import { supabase } from '@/core/network/supabase';
import { useAuthStore } from '@/core/state/useAuthStore';
import type { Moment } from './moments';

type Action =
  | 'feed'
  | 'archive'
  | 'friends'
  | 'circle'
  | 'publish'
  | 'edit'
  | 'delete'
  | 'open'
  | 'react'
  | 'reply';

export function useMoments(me: string) {
  const [feed, setFeed] = useState<Moment[]>([]);
  const [online, setOnline] = useState<boolean | null>(null);
  const [now, setNow] = useState(Date.now);
  const sequence = useRef(0);
  const request = useCallback(
    async <T>(op: Action, input: object = {}): Promise<T> => {
      if (!supabase || useAuthStore.getState().user?.id !== me) throw Error('account');
      const { data, error } = await supabase.rpc('inbox_moments', { p_action: op, p_input: input });
      if (error || useAuthStore.getState().user?.id !== me) throw Error(error?.message ?? 'account');
      return data;
    },
    [me],
  );
  const refresh = useCallback(async () => {
    const seq = ++sequence.current;
    try {
      const data = await request<Moment[]>('feed');
      if (seq !== sequence.current) return;
      setNow(Date.now());
      setFeed(data);
      setOnline(true);
    } catch {
      if (seq !== sequence.current) return;
      setFeed([]);
      setOnline(false);
    }
  }, [request]);

  useFocusEffect(
    useCallback(() => {
      const db = supabase;
      let active = true;
      const update = () => {
        if (active && AppState.currentState !== 'background') void refresh();
      };
      update();
      const sub = db
        ?.channel('moments:' + me)
        .on(
          'postgres_changes',
          { event: '*', schema: 'public', table: 'moment_signals', filter: 'user_id=eq.' + me },
          update,
        )
        .subscribe((status) => {
          if (status === 'SUBSCRIBED') update();
        });
      const listener = AppState.addEventListener('change', (state) => {
        if (state === 'active') update();
      });
      const timer = setInterval(update, 45000);
      return () => {
        active = false;
        sequence.current++;
        clearInterval(timer);
        listener.remove();
        if (sub) void db?.removeChannel(sub);
      };
    }, [me, refresh]),
  );
  useEffect(() => {
    const next = Math.min(60000, ...feed.map((item) => Date.parse(item.expires) - now).filter((n) => n > 0));
    const timer = setTimeout(() => setNow(Date.now()), next + 5);
    return () => clearTimeout(timer);
  }, [feed, now]);
  return { feed: feed.filter((item) => Date.parse(item.expires) > now), request, refresh, online, now };
}
