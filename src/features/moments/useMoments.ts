import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState, Platform } from 'react-native';
import * as Network from 'expo-network';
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
      let retryTimer: ReturnType<typeof setTimeout> | undefined;
      let retryAttempt = 0;
      const visible = () => active && AppState.currentState !== 'background';
      const feedReader = feedRefresh(async () => {
        try {
          const data = await request<Moment[]>('feed');
          if (!active) return;
          retryAttempt = 0;
          if (retryTimer) clearTimeout(retryTimer);
          retryTimer = undefined;
          setNow(Date.now());
          setFeed(data);
          setOnline(true);
        } catch {
          if (!active) return;
          setOnline(false);
          if (!retryTimer) {
            const delays = [2_000, 5_000, 10_000, 20_000, 30_000];
            const delay = delays[Math.min(retryAttempt, delays.length - 1)]!;
            retryAttempt += 1;
            retryTimer = setTimeout(() => {
              retryTimer = undefined;
              if (visible()) void feedReader.refresh(false);
            }, delay);
          }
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
      const onNetworkOnline = () => {
        retryAttempt = 0;
        if (retryTimer) clearTimeout(retryTimer);
        retryTimer = undefined;
        if (visible()) void feedReader.refresh();
      };
      const networkListener = Network.addNetworkStateListener((state) => {
        if (state.isConnected && state.isInternetReachable !== false) onNetworkOnline();
      });
      const onBrowserOnline = () => onNetworkOnline();
      if (Platform.OS === 'web') window.addEventListener('online', onBrowserOnline);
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
        if (retryTimer) clearTimeout(retryTimer);
        listener.remove();
        networkListener.remove();
        if (Platform.OS === 'web') window.removeEventListener('online', onBrowserOnline);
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
