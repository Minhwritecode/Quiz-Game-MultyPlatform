import { safeNotificationRoute } from '@/features/notifications/notificationRoute';
import { useAssistantUiStore } from '@/core/state/useAssistantUiStore';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { Stack, usePathname, useRouter, type ErrorBoundaryProps } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { lazy, Suspense, useLayoutEffect, useEffect, useMemo, useRef, useState } from 'react';
import { AccessibilityInfo, AppState, Platform, StyleSheet, Text, View, useColorScheme } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { dependencies } from '@/composition/dependencies';
import { subscribeChatDelivery } from '@/composition/social';
import { usePapyrusStore } from '@/core/state/usePapyrusStore';
import { useAuthStore } from '@/core/state/useAuthStore';
import { useOnboardingStore } from '@/core/state/useOnboardingStore';
import { useRouteRefreshStore } from '@/core/state/useRouteRefreshStore';
import { useStreakStore } from '@/features/streak/state/useStreakStore';
import { useMembershipStore } from '@/features/membership/state/useMembershipStore';
import { useCommunityStore } from '@/features/community/state/useCommunityStore';
import { combineRefresh, type SocialRefresh } from '@/features/social/domain/socialRefresh';
import { useGalaxyRecovery } from '@/features/membership/presentation/GalaxyTokens';
import { useSocialStore } from '@/features/social/state/useSocialStore';
import { wrapRoot, reportFailure } from '@/core/observability/monitoring';
import { ReleaseGate } from '@/shared/ReleaseGate';
import { AppUpdateBanner } from '@/shared/AppUpdateBanner';
import { InAppNotificationBanner } from '@/shared/InAppNotificationBanner';
import { Button, Card, Screen, usePalette } from '@/shared/ui';
import { PapyrusMorphLoader } from '@/shared/PapyrusLoader';
import { PapyrusSplash3D } from '@/shared/visuals/PapyrusSplash3D';

import {
  dispatchPendingNotificationPush,
  registerDevicePushTokenIfPermitted,
  watchNativePush,
  registerScholarPresence,
  subscribeCommunityRealtime,
  subscribeRealtimeAdminGifts,
  subscribeRealtimeUserNotifications,
  touchCurrentDeviceSession,
  gameApi,
} from '@/composition/platform';
import { useNotificationStore } from '@/features/notifications/state/useNotificationStore';
import { palettes, spacing } from '@/core/theme/tokens';
import { sfx } from '@/core/audio/sfx';

function isAppActivelyForegrounded(): boolean {
  if (Platform.OS === 'web' && typeof document !== 'undefined') {
    return document.visibilityState === 'visible' && document.hasFocus();
  }
  return AppState.currentState === 'active';
}

export function ErrorBoundary({ error, retry }: ErrorBoundaryProps) {
  const palette = usePalette();
  useEffect(() => {
    reportFailure(error, 'startup');
  }, [error]);
  return (
    <SafeAreaProvider>
      <Screen>
        <Card style={{ gap: spacing.md, marginTop: spacing.lg }}>
          <Text style={{ color: palette.ink, fontSize: 15, fontWeight: '700', lineHeight: 22 }}>
            Không mở được màn hình này. Dữ liệu đã lưu vẫn được giữ lại.
          </Text>
          <Button onPress={() => void retry()} fullWidth>
            Thử lại / Retry
          </Button>
        </Card>
      </Screen>
    </SafeAreaProvider>
  );
}

const AssistantWidget = lazy(async () => ({ default: (await import('@/features/assistant/presentation/AssistantWidget')).AssistantWidget }));
const OnboardingIllusionModal = lazy(async () => ({ default: (await import('@/features/onboarding/presentation/OnboardingIllusionModal')).OnboardingIllusionModal }));

// Keep the widget mounted after first use to preserve drafts and history sync.
function AssistantHost({ study }: { study: boolean }) {
  const open = useAssistantUiStore(state => state.open);
  const [loaded, setLoaded] = useState(false);
  if (!loaded && !(open || study)) return null;
  if (!loaded) setLoaded(true);
  return <Suspense fallback={null}><AssistantWidget /></Suspense>;
}

function RootLayout() {
  useGalaxyRecovery();
  const router = useRouter();
  const pathname = usePathname();
  const inRoom = pathname.startsWith('/multiplayer/');
  const previousRoom=useRef(inRoom);
  useEffect(()=>{
    if (previousRoom.current && !inRoom) gameApi.resetSession();
    previousRoom.current=inRoom;
  },[inRoom]);
  const pathnameRef = useRef(pathname);
  useLayoutEffect(() => { pathnameRef.current = pathname; }, [pathname]);

  const authUser = useAuthStore((s) => s.user);
  const authStatus = useAuthStore((s) => s.status);
  const guestEntered = useAuthStore((s) => s.guestEntered);
  useEffect(() => () => gameApi.resetSession(), [authUser?.id]);
  const authScope = authUser?.id ?? 'guest';
  const onboardingVisible = useOnboardingStore((s) => s.visible);
  const checkOnboardingForUser = useOnboardingStore((s) => s.checkAndTriggerForUser);
  const dismissOnboarding = useOnboardingStore((s) => s.dismiss);
  useEffect(() => dependencies.reminders.listen(() => router.push('/sets')), [router]);
  const systemScheme = useColorScheme();
  const theme = usePapyrusStore((s) => s.theme);
  const scheme = theme === 'system' ? systemScheme : theme;
  const isDark = scheme === 'dark';
  const activeBg = isDark ? palettes.dark.paper : palettes.light.paper;
  const reduceMotion = usePapyrusStore((s) => s.reduceMotion);
  const [systemMotion, setSystemMotion] = useState(false);
  const [splashDone, setSplashDone] = useState(process.env.NODE_ENV === 'test');

  // Track global Online/Offline state + Lock Web/PWA root viewport so iOS keyboard/overscroll never pushes UI down
  useEffect(() => {
    if (Platform.OS !== 'web' || typeof window === 'undefined' || typeof document === 'undefined') {
      return;
    }
    const styleId = 'papyrus-viewport-lock-style';
    if (!document.getElementById(styleId)) {
      const styleEl = document.createElement('style');
      styleEl.id = styleId;
      styleEl.textContent = `
        html, body {
          margin: 0;
          padding: 0;
          width: 100%;
          height: 100%;
          height: 100dvh;
          overflow: hidden;
          overscroll-behavior: none;
          -webkit-text-size-adjust: 100%;
        }
        #root {
          display: flex;
          flex-direction: column;
          width: 100%;
          height: 100%;
          height: 100dvh;
          min-height: 0;
          overflow: hidden;
        }
      `;
      document.head.appendChild(styleEl);
    }

    const snapViewportOrigin = () => {
      if (window.scrollY !== 0 || window.scrollX !== 0) {
        window.scrollTo(0, 0);
      }
      if (document.documentElement.scrollTop !== 0) {
        document.documentElement.scrollTop = 0;
      }
      if (document.body && document.body.scrollTop !== 0) {
        document.body.scrollTop = 0;
      }
    };

    const onFocusOut = () => {
      setTimeout(snapViewportOrigin, 60);
    };
    const onUp = () => useRouteRefreshStore.getState().setOnline(true);
    const onDown = () => useRouteRefreshStore.getState().setOnline(false);

    snapViewportOrigin();
    window.addEventListener('online', onUp);
    window.addEventListener('offline', onDown);
    window.addEventListener('focusout', onFocusOut);
    window.visualViewport?.addEventListener('resize', snapViewportOrigin);
    return () => {
      window.removeEventListener('online', onUp);
      window.removeEventListener('offline', onDown);
      window.removeEventListener('focusout', onFocusOut);
      window.visualViewport?.removeEventListener('resize', snapViewportOrigin);
    };
  }, []);

  useEffect(() => {
    void AccessibilityInfo.isReduceMotionEnabled().then(setSystemMotion);
    const listener = AccessibilityInfo.addEventListener('reduceMotionChanged', setSystemMotion);
    return () => listener.remove();
  }, []);

  const queryClient = useMemo(
    () => new QueryClient({ defaultOptions: { queries: { staleTime: 30_000, retry: 1 } } }),
    []
  );
  useEffect(() => dependencies.learning.start(), []);
  const bootstrapAuth = useAuthStore((state) => state.bootstrap);
  const bgmMuted = usePapyrusStore((state) => state.bgmMuted);
  const questionSets = usePapyrusStore((state) => state.questionSets);

  // Per-account isolation + Cloud hydration + Active Device Session check
  useEffect(() => {
    usePapyrusStore.getState().switchAccountScope(authScope);
    useStreakStore.getState().switchAccountScope(authScope);
    useMembershipStore.getState().switchAccountScope(authScope);
    useCommunityStore.getState().switchAccountScope(authScope);
    useSocialStore.getState().switchAccountScope(authScope);
  }, [authScope]);

  useEffect(() => {
    if (authUser?.id) {
      useSocialStore.getState().ensureUserProfile({
        id: authUser.id,
        displayName: authUser.displayName,
        avatarUrl: authUser.avatarUrl ?? null,
        role: authUser.role === 'admin' ? 'admin' : 'user',
      });
    }
  }, [authUser?.id, authUser?.displayName, authUser?.avatarUrl, authUser?.role]);

  // Hydrate once per account. Auth metadata updates also produce new user objects.
  useEffect(() => {
    if (authScope !== 'guest' && process.env.NODE_ENV !== 'test') {
      void usePapyrusStore.getState().hydrateCloudProfile();
      void useStreakStore.getState().hydrateFromCloud();
      void useMembershipStore.getState().hydrateFromCloud();
      void useSocialStore.getState().syncCloudDirectory();
    }
  }, [authScope]);

  const deviceScope = useRef<string | null>(null);
  useEffect(() => {
    const checkOnly = deviceScope.current === authScope;
    deviceScope.current = authScope;
    if (authUser?.id && process.env.NODE_ENV !== 'test') {
      void touchCurrentDeviceSession({ checkOnly }).then((res) => {
        if (res.revoked && useAuthStore.getState().user?.id === authScope) {
          useAuthStore.getState().clear();
          void dependencies.auth.signOut();
          router.replace('/auth');
        }
      });
    }
  }, [authScope, authUser, router]);

  // Scheduled Posts Auto-Publish & 24h Ghost Post Expiration Sweep
  useEffect(() => {
    if (process.env.NODE_ENV === 'test') return;
    useSocialStore.getState().runScheduledAndGhostSweep();
    const sweepTimer = setInterval(() => {
      useSocialStore.getState().runScheduledAndGhostSweep();
    }, 30_000);
    return () => clearInterval(sweepTimer);
  }, []);

  // Live Community Realtime Sync + Smart Sound/Banner Policy:
  // - Outgoing messages: silent.
  // - Incoming message/notification while OUTSIDE app (backgrounded): play chime + OS push.
  // - Incoming message/notification while INSIDE app on another screen: NO sound, drop down sleek banner!
  useEffect(() => {
    if (process.env.NODE_ENV === 'test') return;
    if (!authUser?.id) return;
    let refresh: ReturnType<typeof setTimeout> | undefined;
    let pending: SocialRefresh | undefined;
    const stop = subscribeCommunityRealtime((event) => {
      pending = combineRefresh(pending, event === 'new-story' ? 'stories' : 'posts');
      if (refresh) return;
      refresh = setTimeout(() => {
        refresh = undefined;
        const batch = pending;
        pending = undefined;
        if (batch && useAuthStore.getState().user?.id === authScope) {
          void useSocialStore.getState().syncCloudDirectory(batch);
        }
      }, 300);
    });
    return () => { stop(); clearTimeout(refresh); };
  }, [authScope, authUser?.id]);

  useEffect(() => {
    const uid = authUser?.id;
    if (!uid) return;
    const currentAccount = () => useAuthStore.getState().user?.id === uid;
    const unsubscribe = subscribeChatDelivery(uid, event => {
      if (!currentAccount() || !useSocialStore.getState().receiveChatDelivery(uid, event)) return;
      const title = `💬 Tin nhắn mới từ ${event.message.senderName}`;
      const body = event.message.text.slice(0, 120);
      // Background delivery comes from the durable push queue, never a second local notification.
      if (isAppActivelyForegrounded() && !pathnameRef.current.startsWith('/messages') && !useNotificationStore.getState().quietModeEnabled) {
        useRouteRefreshStore.getState().showDropBanner({
          kind: 'message', title, body, recipientId: uid,
          actionRoute: '/messages', actionParams: { convId: event.conversation.id },
        });
      }
    },online=>{
      if (currentAccount()) useSocialStore.setState({chatConnection:online?'online':'offline'});
    });
    return () => {
      unsubscribe();
      const store = useRouteRefreshStore.getState();
      if (store.banner?.recipientId === uid) store.dismissDropBanner();
    };
  }, [authUser?.id]);

  useEffect(() => {
    const uid = authUser?.id;
    if (!uid || process.env.NODE_ENV === 'test') return;
    let active = true;
    const isCurrentAccount = () => useAuthStore.getState().user?.id === uid;
    const hydrate = () => {
      if (active && isCurrentAccount()) {
        void useNotificationStore.getState().hydrateCloudNotifications(uid);
      }
    };
    hydrate();
    const appStateSubscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') hydrate();
    });
    const onVisibilityChange = () => {
      if (document.visibilityState === 'visible') hydrate();
    };
    if (Platform.OS === 'web' && typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', onVisibilityChange);
    }
    const unsubscribe = subscribeRealtimeUserNotifications(uid, (notification) => {
      if (!active || !isCurrentAccount() || pathnameRef.current.startsWith('/admin')) return;
      const store = useNotificationStore.getState();
      if (notification.actorId===uid || (notification.userId && notification.userId!==uid) ||
        useSocialStore.getState().relations.some(r=>r.type==='block' && r.actorId===uid && r.targetId===notification.actorId)) return;
      const alreadyReceived = store.notifications.some((item) => item.id === notification.id);
      store.pushNotification({
        id: notification.id,
        actorId: notification.actorId,
        recipientId: notification.userId ?? 'all',
        kind: notification.kind,
        title: notification.title,
        body: notification.body,
        actionRoute: safeNotificationRoute(notification.actionRoute) ?? '/',
        read: notification.read,
        createdAt: notification.createdAt,
      }, false);
      if (notification.kind==='message' || store.quietModeEnabled || alreadyReceived || !isAppActivelyForegrounded() || pathnameRef.current.startsWith('/admin')) return;
      useRouteRefreshStore.getState().showDropBanner({
        kind: 'notification', recipientId:uid,
        title: notification.title,
        body: notification.body,
        actionRoute: safeNotificationRoute(notification.actionRoute) ?? '/',
      });
    });
    return () => {
      active = false;
      appStateSubscription.remove();
      if (Platform.OS === 'web' && typeof document !== 'undefined') {
        document.removeEventListener('visibilitychange', onVisibilityChange);
      }
      unsubscribe();
    };
  }, [authUser?.id]);

  useEffect(() => {
    if (process.env.NODE_ENV === 'test') return;
    return registerScholarPresence(authUser?.id);
  }, [authUser?.id]);

  useEffect(() => {
    if (!authUser?.id || process.env.NODE_ENV === 'test') return;
    let active = true;
    const uid=authUser.id;
    const cleanup=watchNativePush(uid, target=>{
      const route=safeNotificationRoute(target);
      if (active && route && useAuthStore.getState().user?.id===uid) router.push(route as '/');
    });
    void registerDevicePushTokenIfPermitted().then(() => {
      if (active && useAuthStore.getState().user?.id===uid) void dispatchPendingNotificationPush();
    });
    return () => { active = false; cleanup(); };
  }, [authUser?.id,router]);

  useEffect(() => {
    if (process.env.NODE_ENV === 'test') return;
    if (pathname.startsWith('/admin') || authUser?.role === 'admin' || authUser?.role === 'superadmin') {
      return;
    }
    let active = true;

    void dependencies.study
      .listProgress()
      .then((drafts) => {
        if (!active) return;
        const firstDraft = drafts[0];
        const unfinishedSet = firstDraft
          ? questionSets.find((s) => s.id === firstDraft.questionSetId)
          : undefined;
        void dependencies.reminders.checkAndTouchActivity(
          unfinishedSet?.title,
          (title, body) => {
            if (!authUser?.id) return;
            useNotificationStore.getState().pushNotification(
              { recipientId: authUser.id, kind: 'streak', title, body, actionRoute: '/' },
              !isAppActivelyForegrounded()
            );
          }
        );
      })
      .catch(() => {
        void dependencies.reminders.checkAndTouchActivity();
      });

    if (!authUser?.id) return () => { active = false; };

    void useNotificationStore.getState().syncCloudGifts(authUser.id);
    const unsubscribeGifts = subscribeRealtimeAdminGifts(
      authUser.id,
      (gift) => {
        if (pathnameRef.current.startsWith('/admin')) return;
        void useNotificationStore.getState().syncCloudGifts(authUser.id);
        const foreground = isAppActivelyForegrounded();
        useNotificationStore.getState().pushNotification(
          {
            recipientId: authUser.id,
            kind: 'gift',
            title: `🎁 Quà mới từ Admin: ${gift.title}`,
            body: gift.message,
            actionRoute: '/profile',
          },
          !foreground
        );
        if (!foreground) {
          sfx.playIncomingAlert();
        } else if (!pathnameRef.current.startsWith('/profile')) {
          useRouteRefreshStore.getState().showDropBanner({
            kind: 'gift',
            title: `🎁 Quà tặng mới: ${gift.title}`,
            body: gift.message || 'Chạm để mở Kho quà trên Trang cá nhân!',
            actionRoute: '/profile',
          });
        }
      }
    );

    return () => {
      active = false;
      unsubscribeGifts();
    };
  }, [authUser?.id, authUser?.role, pathname, questionSets.length]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    sfx.setBgmMuted(bgmMuted);
    if (!bgmMuted) {
      sfx.playBGM();
    } else {
      sfx.stopBGM();
    }
  }, [bgmMuted]);

  useEffect(() => {
    void bootstrapAuth(dependencies.auth).catch((error) => reportFailure(error, 'startup'));
  }, [bootstrapAuth]);

  useEffect(() => {
    if (process.env.NODE_ENV === 'test') return;
    if (!splashDone || authStatus !== 'guest' || guestEntered) return;
    const exempt =
      pathname === '/auth' ||
      pathname.startsWith('/admin') ||
      pathname === '/privacy';
    if (!exempt) {
      router.replace('/auth');
    }
  }, [splashDone, authStatus, guestEntered, pathname, router]);

  useEffect(() => {
    if (!splashDone || authStatus !== 'authenticated' || !authUser?.id) return;
    void checkOnboardingForUser(authUser.id);
  }, [authStatus, authUser?.id, checkOnboardingForUser, splashDone]);

  return (
    <GestureHandlerRootView style={{ flex: 1, backgroundColor: activeBg }}>
      <SafeAreaProvider>
        <QueryClientProvider client={queryClient}>
          <StatusBar style={isDark ? 'light' : 'dark'} />
          <View style={[styles.rootContainer, { backgroundColor: activeBg }]}>
            <ReleaseGate>
              <Suspense
                fallback={
                  <View style={[styles.suspenseWrap, { backgroundColor: activeBg }]}>
                    <PapyrusMorphLoader label="Đang mở trang…" />
                  </View>
                }
              >
                <Stack
                  key={authScope}
                  screenOptions={{
                    headerShown: false,
                    contentStyle: { backgroundColor: activeBg },
                    animation: reduceMotion || systemMotion ? 'none' : 'fade',
                  }}
                />
              </Suspense>

              <InAppNotificationBanner />
              <AssistantHost study={pathname.startsWith('/study/')} />
              <AppUpdateBanner />
            </ReleaseGate>
            {!splashDone ? (
              <PapyrusSplash3D
                reduceMotion={reduceMotion || systemMotion}
                onFinish={() => setSplashDone(true)}
              />
            ) : null}
            {splashDone && onboardingVisible && <Suspense fallback={null}><OnboardingIllusionModal
              visible={splashDone && onboardingVisible}
              reduceMotion={reduceMotion || systemMotion}
              onClose={dismissOnboarding}
            /></Suspense>}
          </View>
        </QueryClientProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}

export default wrapRoot(RootLayout);

const styles = StyleSheet.create({
  rootContainer: {
    flex: 1,
  },
  suspenseWrap: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: spacing.lg,
  },
});
