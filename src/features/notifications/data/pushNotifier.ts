import { Platform } from 'react-native';
import * as Notifications from 'expo-notifications';
import { AndroidImportance } from 'expo-notifications';
import Constants from 'expo-constants';
import { supabase } from '@/core/network/supabase';
import type { QuestionSet } from '@/core/domain/models';
import { readKnownUserAccounts } from '@/features/profile/data/profileCloudSync';
import { getOnlineScholarCandidates } from '@/features/leaderboard/data/liveScholarDirectory';

export type ExternalPermissionState = 'granted' | 'denied' | 'default' | 'unsupported';

export async function getExternalNotificationPermission(): Promise<ExternalPermissionState> {
  if (Platform.OS === 'web') {
    if (typeof window === 'undefined' || typeof Notification === 'undefined') return 'unsupported';
    return Notification.permission as ExternalPermissionState;
  }
  try {
    const perm = await Notifications.getPermissionsAsync();
    if (perm.granted) return 'granted';
    return perm.canAskAgain ? 'default' : 'denied';
  } catch {
    return 'unsupported';
  }
}

export async function requestExternalNotificationPermission(): Promise<ExternalPermissionState> {
  if (Platform.OS === 'web') {
    if (typeof window === 'undefined' || typeof Notification === 'undefined') return 'unsupported';
    try {
      const res = await Notification.requestPermission();
      if (res === 'granted') void registerWebPushSubscriptionIfPermitted();
      return res as ExternalPermissionState;
    } catch {
      return 'denied';
    }
  }
  try {
    const res = await Notifications.requestPermissionsAsync();
    if (!res.granted) return 'denied';
    await registerDevicePushTokenIfPermitted();
    return 'granted';
  } catch {
    return 'unsupported';
  }
}

/** Registers a token only after the user has already granted OS permission. */
export async function registerDevicePushTokenIfPermitted(): Promise<boolean> {
  if (!supabase) return false;
  if (Platform.OS === 'web') return registerWebPushSubscriptionIfPermitted();
  try {
    const [{ data: auth }, permission] = await Promise.all([
      supabase.auth.getUser(),
      Notifications.getPermissionsAsync(),
    ]);
    if (!auth.user || !permission.granted) return false;
    if (Platform.OS === 'android') {
      await Notifications.setNotificationChannelAsync('default', {
        name: 'Papyrus',
        importance: AndroidImportance.HIGH,
        vibrationPattern: [0, 250, 250, 250],
      });
    }
    const projectId = Constants.expoConfig?.extra?.eas?.projectId;
    if (!projectId) return false;
    const token = await Notifications.getExpoPushTokenAsync({ projectId });
    if ((await supabase.auth.getSession()).data.session?.user.id !== auth.user.id) return false;
    const { data, error } = await supabase.rpc('register_user_push_token', {
      p_token: token.data,
      p_device_name: Constants.deviceName ?? null,
    });
    return !error && data === true;
  } catch {
    return false;
  }
}

async function registerWebPushSubscriptionIfPermitted(): Promise<boolean> {
  const publicKey = process.env.EXPO_PUBLIC_WEB_PUSH_VAPID_PUBLIC_KEY;
  if (!supabase || !publicKey || typeof navigator === 'undefined' || typeof window === 'undefined' ||
      typeof Notification === 'undefined' || !('serviceWorker' in navigator) || !('PushManager' in window)) return false;
  try {
    const [{ data: auth }, permission] = await Promise.all([
      supabase.auth.getUser(),
      Promise.resolve(Notification.permission),
    ]);
    if (!auth.user || permission !== 'granted') return false;
    const registration = await navigator.serviceWorker.ready;
    const existing = await registration.pushManager.getSubscription();
    const subscription = existing ?? await registration.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: decodeVapidPublicKey(publicKey),
    });
    const { data, error } = await supabase.rpc('register_user_web_push_subscription', {
      p_endpoint: subscription.endpoint,
      p_subscription: subscription.toJSON(),
    });
    return !error && data === true;
  } catch {
    return false;
  }
}

function decodeVapidPublicKey(value: string): Uint8Array<ArrayBuffer> {
  const padded = value.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - value.length % 4) % 4);
  const binary = atob(padded);
  const bytes = new Uint8Array(new ArrayBuffer(binary.length));
  for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index);
  return bytes;
}

export async function dispatchPendingNotificationPush(): Promise<{
  sent: number;
  queued: number;
  error?: string;
}> {
  if (!supabase) return { sent: 0, queued: 0, error: 'Supabase chưa được cấu hình.' };
  try {
    const { data, error } = await supabase.functions.invoke('send-user-notification-push', { body: {} });
    if (error) return { sent: 0, queued: 0, error: error.message };
    return {
      sent: Number(data?.sent ?? 0),
      queued: Number(data?.queued ?? 0),
      ...(data?.error || data?.reason ? { error: String(data.error ?? data.reason) } : {}),
    };
  } catch (error) {
    return { sent: 0, queued: 0, error: error instanceof Error ? error.message : 'Push chưa gửi được.' };
  }
}

/**
 * Fires a real OS/Browser notification that appears even when the user is outside the app
 * or on another browser tab (PWA / Web Notifications API / Expo Local Notification).
 */
export async function dispatchExternalNotification(
  title: string, body: string, isCurrentRecipient: () => boolean = () => true
): Promise<boolean> {
  if (Platform.OS === 'web') {
    if (typeof window === 'undefined' || typeof Notification === 'undefined') return false;
    // Never fire user OS toast if current screen is the /admin console itself!
    if (window.location?.pathname?.startsWith('/admin')) return false;
    if (Notification.permission !== 'granted') return false;
    try {
      const reg =
        'serviceWorker' in navigator
          ? await navigator.serviceWorker.getRegistration().catch(() => null)
          : null;
      if (!isCurrentRecipient()) return false;
      if (reg && typeof reg.showNotification === 'function') {
        await reg.showNotification(title, {
          body,
          icon: '/icons/icon-192.png',
          badge: '/icons/icon-192.png',
          tag: `papyrus-${Date.now()}`,
        });
        return true;
      }
      new Notification(title, { body, icon: '/icons/icon-192.png' });
      return true;
    } catch {
      return false;
    }
  }

  try {
    const perm = await Notifications.getPermissionsAsync();
    if (!perm.granted || !isCurrentRecipient()) return false;
    await Notifications.scheduleNotificationAsync({
      content: { title, body, sound: true },
      trigger: null,
    });
    return true;
  } catch {
    return false;
  }
}

export interface AdminUserSummary {
  id: string;
  email?: string;
  displayName: string;
  avatarUrl: string | null;
  eloRating: number;
  totalScore: number;
  gamesPlayed: number;
  currentStreak?: number;
  isOnline?: boolean;
  role: string;
  membershipTier: string;
}

/** Verify administrator access before reading account details cached on this device. */
export async function listAllUsersForAdmin(): Promise<AdminUserSummary[]> {
  if (!supabase) return [];
  const { data: overview, error: overviewError } = await supabase.rpc('get_superadmin_overview');
  if (overviewError || !Array.isArray(overview?.users)) return [];
  const byId = new Map<string, AdminUserSummary>();
  const onlineList = getOnlineScholarCandidates();
  const onlineIds = new Set(onlineList.map((o) => o.id));

  // 1. Seed with Known Registered Accounts (includes email, avatar & streak)
  const known = await readKnownUserAccounts();
  for (const k of known) {
    byId.set(k.id, {
      id: k.id,
      email: k.email,
      displayName: k.displayName,
      avatarUrl: k.avatarUrl,
      eloRating: k.eloRating,
      totalScore: k.totalScore,
      gamesPlayed: k.gamesPlayed,
      currentStreak: k.currentStreak,
      isOnline: onlineIds.has(k.id),
      role: k.role || 'user',
      membershipTier: k.membershipTier || 'apprentice',
    });
  }

  // 2. Merge Live Online Scholars across devices
  for (const onl of onlineList) {
    const prev = byId.get(onl.id);
    byId.set(onl.id, {
      id: onl.id,
      email: prev?.email,
      displayName: onl.displayName || prev?.displayName || 'Học giả Trực tuyến',
      avatarUrl: onl.avatarUrl ?? prev?.avatarUrl ?? null,
      eloRating: Math.max(onl.eloRating, prev?.eloRating ?? 1200),
      totalScore: Math.max(onl.totalScore, prev?.totalScore ?? 0),
      gamesPlayed: prev?.gamesPlayed ?? 0,
      currentStreak: prev?.currentStreak ?? 0,
      isOnline: true,
      role: prev?.role ?? 'user',
      membershipTier: prev?.membershipTier ?? 'apprentice',
    });
  }

  // 3. Include currently signed-in Supabase user on this browser if any
  try {
    const { data: sess } = await supabase.auth.getSession();
    const u = sess.session?.user;
    if (u?.id) {
      const prev = byId.get(u.id);
      const sync = (u.user_metadata?.papyrus_sync as Record<string, unknown> | undefined) ?? {};
      byId.set(u.id, {
        id: u.id,
        email: u.email ?? prev?.email,
        displayName:
          (u.user_metadata?.full_name as string | undefined) ||
          prev?.displayName ||
          (u.email ? u.email.split('@')[0]! : 'Học giả Papyrus'),
        avatarUrl: (u.user_metadata?.avatar_url as string | undefined) ?? prev?.avatarUrl ?? null,
        eloRating: Number(sync.eloRating ?? prev?.eloRating ?? 1200),
        totalScore: Number(sync.totalScore ?? prev?.totalScore ?? 0),
        gamesPlayed: Number(sync.gamesPlayed ?? prev?.gamesPlayed ?? 0),
        currentStreak: Number(sync.currentStreak ?? prev?.currentStreak ?? 0),
        isOnline: true,
        role: prev?.role ?? 'user',
        membershipTier: String(sync.membershipTier ?? prev?.membershipTier ?? 'apprentice'),
      });
    }
  } catch {
    // Non-fatal
  }

  for (const cu of overview.users as Array<Record<string, unknown>>) {
    const id = String(cu.id ?? '');
    if (!id) continue;
    const prev = byId.get(id);
    byId.set(id, {
      id,
      email: prev?.email,
      displayName: String(cu.displayName || prev?.displayName || 'Học giả Papyrus'),
      avatarUrl: prev?.avatarUrl ?? null,
      eloRating: Math.max(Number(cu.eloRating ?? 1200), prev?.eloRating ?? 1200),
      totalScore: prev?.totalScore ?? Number(cu.gamesPlayed ?? 0) * 120,
      gamesPlayed: Math.max(Number(cu.gamesPlayed ?? 0), prev?.gamesPlayed ?? 0),
      currentStreak: prev?.currentStreak ?? 0,
      isOnline: onlineIds.has(id) || Boolean(prev?.isOnline),
      role: String(cu.role || prev?.role || 'user'),
      membershipTier: String(cu.membershipTier || prev?.membershipTier || 'apprentice'),
    });
  }

  // 5. Merge `get_leaderboard_players` for totalScore & avatars
  try {
    const { data, error } = await supabase.rpc('get_leaderboard_players', {
      p_timeframe: 'all',
      p_topic: 'all',
      p_limit: 100,
      p_offset: 0,
    });
    if (!error && Array.isArray(data)) {
      for (const row of data as Array<Record<string, unknown>>) {
        const id = String(row.user_id ?? '');
        if (!id) continue;
        const prev = byId.get(id);
        byId.set(id, {
          id,
          email: prev?.email,
          displayName: String(row.display_name || prev?.displayName || 'Học giả Papyrus'),
          avatarUrl:
            typeof row.avatar_url === 'string' && row.avatar_url
              ? row.avatar_url
              : prev?.avatarUrl ?? null,
          eloRating: prev?.eloRating ?? 1200,
          totalScore: Math.max(Number(row.total_score ?? 0), prev?.totalScore ?? 0),
          gamesPlayed: Math.max(Number(row.games_played ?? 0), prev?.gamesPlayed ?? 0),
          currentStreak: Math.max(Number(row.streak ?? 0), prev?.currentStreak ?? 0),
          isOnline: onlineIds.has(id) || Boolean(prev?.isOnline),
          role: prev?.role ?? 'user',
          membershipTier: prev?.membershipTier ?? 'apprentice',
        });
      }
    }
  } catch {
    // Non-fatal
  }

  return Array.from(byId.values());
}

export async function sendAdminGiftToCloud(input: {
  recipientId: string;
  recipientName: string;
  giftType: 'question_set' | 'study_document' | 'vip_days' | 'streak_freeze';
  title: string;
  message: string;
  questionSet?: QuestionSet;
  documentText?: string;
}): Promise<{ stored: boolean; push: { sent: number; queued: number; error?: string }; error?: string }> {
  if (!supabase) return { stored: false, push: { sent: 0, queued: 0 }, error: 'Supabase chưa được cấu hình.' };
  try {
    const { error } = await supabase.rpc('send_admin_gift_with_notification', {
      p_user_id: input.recipientId,
      p_recipient_name: input.recipientName,
      p_gift_type: input.giftType,
      p_title: input.title,
      p_message: input.message,
      p_payload: {
        questionSet: input.questionSet ?? null,
        documentText: input.documentText ?? null,
      },
    });
    if (error) throw error;
    return { stored: true, push: await dispatchPendingNotificationPush() };
  } catch (error) {
    return {
      stored: false,
      push: { sent: 0, queued: 0 },
      error: error instanceof Error ? error.message : 'Không lưu được quà tặng và thông báo.',
    };
  }
}

export async function broadcastAdminNotificationToCloud(input: {
  recipientId: string | 'all';
  kind: 'system' | 'gift' | 'friend' | 'duel' | 'streak' | 'update';
  title: string;
  body: string;
  actionRoute?: string;
}): Promise<{ stored: boolean; push: { sent: number; queued: number; error?: string }; error?: string }> {
  if (!supabase) return { stored: false, push: { sent: 0, queued: 0 }, error: 'Supabase chưa được cấu hình.' };
  try {
    const { data, error } = await supabase.rpc('publish_admin_notification', {
      p_user_id: input.recipientId === 'all' ? null : input.recipientId,
      p_kind: input.kind,
      p_title: input.title,
      p_body: input.body,
      p_action_route: input.actionRoute ?? '/',
    });
    if (error) throw error;
    const push = await dispatchPendingNotificationPush();
    return { stored: true, push };
  } catch (error) {
    return {
      stored: false,
      push: { sent: 0, queued: 0 },
      error: error instanceof Error ? error.message : 'Không lưu được thông báo.',
    };
  }
}

export interface CloudNotification {
  actorId?: string;
  id: string;
  userId: string | null;
  kind: 'system' | 'gift' | 'friend' | 'follow' | 'follow_request' | 'friend_request' | 'friend_accepted' | 'message' | 'duel' | 'streak' | 'update';
  title: string;
  body: string;
  actionRoute: string;
  read: boolean;
  createdAt: string;
}

function mapCloudNotification(row: Record<string, unknown>): CloudNotification {
  return {
    id: String(row.id),
    actorId: typeof row.created_by === 'string' ? row.created_by : undefined,
    userId: typeof row.user_id === 'string' ? row.user_id : null,
    kind: (row.kind as CloudNotification['kind']) ?? 'system',
    title: String(row.title ?? 'Thông báo mới'),
    body: String(row.body ?? ''),
    actionRoute: typeof row.action_route === 'string' ? row.action_route : '/',
    read: Boolean(row.read),
    createdAt: String(row.created_at ?? new Date().toISOString()),
  };
}

export async function fetchCloudNotificationsForCurrentUser(userId: string): Promise<CloudNotification[]> {
  if (!supabase || !userId) return [];
  try {
    const { data, error } = await supabase.from('user_notifications')
      .select('id,user_id,created_by,kind,title,body,action_route,read,created_at')
      .or(`user_id.is.null,user_id.eq.${userId}`)
      .order('created_at', { ascending: false }).limit(60);
    if (error || !Array.isArray(data)) return [];
    const notificationIds = data.map((row: Record<string, unknown>) => String(row.id));
    const receipts = notificationIds.length
      ? await supabase.from('user_notification_reads').select('notification_id')
        .eq('user_id', userId).in('notification_id', notificationIds)
      : { data: [], error: null };
    const readIds = new Set((receipts.data ?? []).map((row: { notification_id: string }) => row.notification_id));
    return data.map((row: Record<string, unknown>) => {
      const notification = mapCloudNotification(row);
      return { ...notification, read: notification.read || readIds.has(notification.id) };
    });
  } catch {
    return [];
  }
}

export async function markCloudNotificationsRead(notificationIds: string[]): Promise<void> {
  if (!supabase || notificationIds.length === 0) return;
  try {
    await supabase.rpc('mark_user_notifications_read', { p_notification_ids: notificationIds });
  } catch {
    // The local read state still works when offline; hydration reconciles it when possible.
  }
}

export function mapRealtimeCloudNotification(row: Record<string, unknown>): CloudNotification {
  return mapCloudNotification(row);
}

export async function fetchCloudGiftsForCurrentUser(): Promise<
  Array<{
    id: string;
    recipientId: string;
    recipientName: string;
    giftType: 'question_set' | 'study_document' | 'vip_days' | 'streak_freeze';
    title: string;
    message: string;
    questionSet?: QuestionSet;
    documentText?: string;
    claimed: boolean;
    createdAt: string;
  }>
> {
  if (!supabase) return [];
  try {
    const { data: sessionData } = await supabase.auth.getSession();
    const uid = sessionData.session?.user?.id;
    if (!uid) return [];
    const { data, error } = await supabase
      .from('admin_gifts')
      .select('id, recipient_id, recipient_name, gift_type, title, message, payload, claimed, created_at')
      .eq('recipient_id', uid)
      .order('created_at', { ascending: false })
      .limit(30);
    if (error || !Array.isArray(data)) return [];
    return data.map((row: Record<string, unknown>) => {
      const payload = (row.payload ?? {}) as { questionSet?: QuestionSet; documentText?: string };
      return {
        id: String(row.id),
        recipientId: String(row.recipient_id),
        recipientName: String(row.recipient_name ?? ''),
        giftType: (row.gift_type as 'question_set' | 'study_document' | 'vip_days' | 'streak_freeze') ?? 'question_set',
        title: String(row.title ?? 'Quà tặng từ Quản trị viên'),
        message: String(row.message ?? ''),
        questionSet: payload.questionSet ?? undefined,
        documentText: payload.documentText ?? undefined,
        claimed: Boolean(row.claimed),
        createdAt: String(row.created_at ?? new Date().toISOString()),
      };
    });
  } catch {
    return [];
  }
}

export function watchNativePush(owner:string, open:(route:string)=>void) {
  if (Platform.OS==='web' || !supabase) return () => {};
  const client=supabase;
  let active=true;
  const seen=new Set<string>();
  const handle=async(response:Notifications.NotificationResponse|null)=>{
    const id=response?.notification.request.content.data?.notificationId;
    if (!active || typeof id!=='string' || seen.has(id)) return;
    seen.add(id);
    const {data}=await client.from('user_notifications').select('user_id,action_route').eq('id',id).maybeSingle();
    if (!active || !data || (data.user_id && data.user_id!==owner)) return;
    open(data.action_route);
    void Notifications.clearLastNotificationResponseAsync().catch(()=>undefined);
  };
  const response=Notifications.addNotificationResponseReceivedListener(r=>void handle(r).catch(()=>undefined));
  const token=Notifications.addPushTokenListener(()=>{if(active) void registerDevicePushTokenIfPermitted();});
  void Notifications.getLastNotificationResponseAsync().then(handle).catch(()=>undefined);
  return ()=>{active=false;response.remove();token.remove();};
}
