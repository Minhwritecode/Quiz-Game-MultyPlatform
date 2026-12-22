import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';
import { useFocusEffect } from 'expo-router';
import { requestMoment, watchMoments, type MomentAction } from '@/composition/moments';
import { feedRefresh } from './feedRefresh';
import type { Moment } from './moments';

export function useMoments(me: string) {
  const [feed, setFeed] = useState<Moment[]>([]);
  const [online, setOnline] = useState<boolean | null>(null);
  const [now, setNow] = useState(Date.now);
  const reader = useRef<ReturnType<typeof feedRefresh> | null>(null);
  const request = useCallback(
    <T>(op: MomentAction, input: object = {}) => requestMoment<T>(me, op, input),
    [me],
  );
  const refresh = useCallback(() => reader.current?.refresh() ?? Promise.resolve(), []);

  useFocusEffect(
    useCallback(() => {
      let active = true;
      const visible = () => active && AppState.currentState !== 'background';
      const feedReader = feedRefresh(async () => {
        try {
          const data = await request<Moment[]>('feed');
          if (!active) return;
          setNow(Date.now());
          setFeed(data);
          setOnline(true);
        } catch {
          if (!active) return;
          setFeed([]);
          setOnline(false);
        }
      });
      reader.current = feedReader;
      // Subscribe first, then take a snapshot. Don't block initial display on a slow socket.
      const fallback = setTimeout(() => {
        if (visible()) void feedReader.refresh(false);
      }, 450);
      let healthy = false;
      let lastCheck = Date.now();
      const stop = watchMoments(
        me,
        (revision) => {
          if (visible()) feedReader.invalidate(revision);
        },
        (connected) => {
          if (!active || healthy === connected) return;
          healthy = connected;
          if (healthy) {
            clearTimeout(fallback);
            if (visible()) void feedReader.refresh();
          }
        },
      );
      const listener = AppState.addEventListener('change', (state) => {
        if (active && state === 'active') {
          setNow(Date.now());
          void feedReader.refresh();
        }
      });
      const timer = setInterval(() => {
        if (!visible() || (healthy && Date.now() - lastCheck < 180000)) return;
        lastCheck = Date.now();
        void feedReader.refresh(false);
      }, 45000);
      return () => {
        active = false;
        reader.current = null;
        feedReader.dispose();
        clearTimeout(fallback);
        clearInterval(timer);
        listener.remove();
        stop();
      };
    }, [me, request]),
  );
  useEffect(() => {
    const next = Math.min(60000, ...feed.map((item) => Date.parse(item.expires) - now).filter((n) => n > 0));
    const timer = setTimeout(() => setNow(Date.now()), next + 5);
    return () => clearTimeout(timer);
  }, [feed, now]);
  return { feed: feed.filter((item) => Date.parse(item.expires) > now), request, refresh, online, now };
}
