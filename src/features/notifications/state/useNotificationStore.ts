import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import { preferenceStorage } from '@/composition/preferences';
import type { QuestionSet } from '@/core/domain/models';
import {
  broadcastAdminNotificationToCloud,
  dispatchExternalNotification,
  fetchCloudGiftsForCurrentUser,
  fetchCloudNotificationsForCurrentUser,
  markCloudNotificationsRead,
  sendAdminGiftToCloud,
  type CloudNotification,
} from '@/composition/platform';

export type AppNotificationKind =
  | 'system'
  | 'gift'
  | 'friend'
  | 'follow'
  | 'follow_request'
  | 'friend_request'
  | 'friend_accepted'
  | 'reaction'
  | 'comment'
  | 'reply'
  | 'mention'
  | 'repost'
  | 'quote'
  | 'community'
  | 'poll'
  | 'event'
  | 'message'
  | 'moderation'
  | 'appeal'
  | 'duel'
  | 'streak'
  | 'update';

export interface AppNotificationItem {
  id: string;
  recipientId: string | 'all';
  actorId?: string;
  kind: AppNotificationKind;
  title: string;
  body: string;
  actionRoute?: string;
  groupKey?: string;
  groupedCount?: number;
  isSpoilerMasked?: boolean;
  read: boolean;
  readByUserIds?: string[];
  dismissedByUserIds?: string[];
  fromAdminConsole?: boolean;
  createdAt: string;
}

export function isNotificationReadForViewer(item: AppNotificationItem, viewerId: string): boolean {
  if (Array.isArray(item.readByUserIds)) {
    return item.readByUserIds.includes(viewerId);
  }
  return Boolean(item.read);
}

export interface AdminGiftItem {
  id: string;
  recipientId: string; // specific userId or 'all'
  recipientName: string;
  giftType: 'question_set' | 'study_document' | 'vip_days' | 'streak_freeze';
  title: string;
  message: string;
  questionSet?: QuestionSet;
  documentText?: string;
  claimedByIds: string[];
  createdAt: string;
  pushDeliveryError?: string;
}

interface NotificationState {
  notifications: AppNotificationItem[];
  gifts: AdminGiftItem[];
  quietModeEnabled: boolean;
  groupSimilar: boolean;
  toggleQuietMode: () => void;
  toggleGroupSimilar: () => void;
  pushNotification: (
    item: Omit<AppNotificationItem, 'id' | 'read' | 'createdAt'> &
      Partial<Pick<AppNotificationItem, 'id' | 'read' | 'createdAt'>>,
    alsoSendExternal?: boolean
  ) => void;
  hydrateCloudNotifications: (userId: string) => Promise<void>;
  markRead: (id: string, viewerId?: string) => void;
  markAllRead: (userId?: string | null) => void;
  dismissNotification: (id: string, viewerId?: string) => void;
  clearNotifications: () => void;
  sendGift: (input: {
    recipientId: string;
    recipientName: string;
    giftType: AdminGiftItem['giftType'];
    title: string;
    message: string;
    questionSet?: QuestionSet;
    documentText?: string;
    fromAdminConsole?: boolean;
  }) => Promise<AdminGiftItem>;
  claimGift: (giftId: string, userId: string) => AdminGiftItem | null;
  syncCloudGifts: (userId?: string | null) => Promise<void>;
}

const INITIAL_NOTIFICATIONS: AppNotificationItem[] = [
  {
    id: 'welcome-papyrus-v25',
    recipientId: 'all',
    kind: 'system',
    title: 'Chào mừng đến với Papyrus 2.5!',
    body: 'Khám phá Cộng đồng Học thuật (Threads + Messenger/Zalo + Tra cứu tin mới mỗi ngày) và Đấu trường Nhập vai 3D!',
    actionRoute: '/community',
    read: false,
    readByUserIds: [],
    createdAt: '2026-11-25T00:00:00.000Z',
  },
];

export const useNotificationStore = create<NotificationState>()(
  persist(
    (set, get) => ({
      notifications: INITIAL_NOTIFICATIONS,
      gifts: [],
      quietModeEnabled: false,
      groupSimilar: true,

      toggleQuietMode: () => set((s) => ({ quietModeEnabled: !s.quietModeEnabled })),
      toggleGroupSimilar: () => set((s) => ({ groupSimilar: !s.groupSimilar })),

      pushNotification: (item, alsoSendExternal = true) => {
        if (item.actorId && item.actorId===item.recipientId) return;
        const safeBody = item.isSpoilerMasked
          ? '⚠️ Nội dung có cảnh báo Spoiler — chạm để mở xem an toàn.'
          : item.body;
        const entry: AppNotificationItem = {
          ...item,
          body: safeBody,
          id: item.id ?? `notif-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          read: item.read ?? false,
          readByUserIds: item.read && item.recipientId !== 'all' ? [item.recipientId] : [],
          dismissedByUserIds: [],
          createdAt: item.createdAt ?? new Date().toISOString(),
        };
        let inserted = false;
        set((state) => {
          if (state.notifications.some((n) => n.id === entry.id)) return state;
          inserted = true;
          return { notifications: [entry, ...state.notifications].slice(0, 120) };
        });
        if (!inserted) return;

        // If sent from Admin Console: broadcast to connected User devices ONLY — NEVER pop toast on the Admin session itself!
        if (item.fromAdminConsole) {
          const cloudKind: 'system' | 'gift' | 'friend' | 'duel' | 'streak' | 'update' =
            item.kind === 'gift' ||
            item.kind === 'friend' ||
            item.kind === 'duel' ||
            item.kind === 'streak' ||
            item.kind === 'update'
              ? item.kind
              : 'system';
          void broadcastAdminNotificationToCloud({
            recipientId: item.recipientId,
            kind: cloudKind,
            title: item.title,
            body: safeBody,
            actionRoute: item.actionRoute,
          });
          return;
        }

        if (alsoSendExternal && !get().quietModeEnabled) {
          void dispatchExternalNotification(entry.title, entry.body);
        }
      },

      hydrateCloudNotifications: async (userId) => {
        if (!userId) return;
        const rows = await fetchCloudNotificationsForCurrentUser(userId);
        if (!rows.length) return;
        const mapped = rows.filter(r=>(!r.userId || r.userId===userId) && r.actorId!==userId).map((row: CloudNotification): AppNotificationItem => ({
          ...row,
          recipientId: row.userId ?? 'all',
          readByUserIds: row.read ? [userId] : [],
          dismissedByUserIds: [],
          read: row.read,
        }));
        set((state) => {
          const byId = new Map(state.notifications.map((item) => [item.id, item]));
          for (const item of mapped) {
            const previous=byId.get(item.id);
            byId.set(item.id, {...item,
              readByUserIds:[...new Set([...(previous?.readByUserIds ?? []),...(item.readByUserIds ?? [])])],
              dismissedByUserIds:previous?.dismissedByUserIds ?? [],
            });
          }
          return { notifications: [...byId.values()].sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, 120) };
        });
      },

      markRead: (id, viewerId = 'guest') => {
        if (!get().notifications.some(n=>n.id===id && (n.recipientId==='all'|| n.recipientId===viewerId))) return;
        if (viewerId !== 'guest' && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id)) {
          void markCloudNotificationsRead([id]);
        }
        set((state) => ({
          notifications: state.notifications.map((n) => {
            if (n.id !== id || (n.recipientId !== 'all' && n.recipientId !== viewerId)) return n;
            const prevIds = n.readByUserIds ?? [];
            const nextIds = prevIds.includes(viewerId) ? prevIds : [...prevIds, viewerId];
            return { ...n, read: true, readByUserIds: nextIds };
          }),
        }));
      },

      markAllRead: (userId) => {
        const viewer = userId || 'guest';
        if (userId && userId !== 'guest') {
          const visibleCloudIds = get().notifications
            .filter((n) => n.recipientId === 'all' || n.recipientId === userId)
            .map((n) => n.id)
            .filter((id) => /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id));
          void markCloudNotificationsRead(visibleCloudIds);
        }
        set((state) => ({
          notifications: state.notifications.map((n) => {
            if (n.recipientId === 'all' || n.recipientId === viewer) {
              const prevIds = n.readByUserIds ?? [];
              const nextIds = prevIds.includes(viewer) ? prevIds : [...prevIds, viewer];
              return { ...n, read: true, readByUserIds: nextIds };
            }
            return n;
          }),
        }));
      },

      dismissNotification: (id, viewerId = 'guest') => {
        set((state) => ({
          notifications: state.notifications.map((n) => {
            if (n.id !== id || (n.recipientId !== 'all' && n.recipientId !== viewerId)) return n;
            const prev = n.dismissedByUserIds ?? [];
            return {
              ...n,
              dismissedByUserIds: prev.includes(viewerId) ? prev : [...prev, viewerId],
            };
          }),
        }));
      },

      clearNotifications: () => set({ notifications: [] }),

      sendGift: async (input) => {
        const gift: AdminGiftItem = {
          id: `gift-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          recipientId: input.recipientId,
          recipientName: input.recipientName,
          giftType: input.giftType,
          title: input.title,
          message: input.message,
          questionSet: input.questionSet,
          documentText: input.documentText,
          claimedByIds: [],
          createdAt: new Date().toISOString(),
        };

        const delivery = await sendAdminGiftToCloud({
          recipientId: input.recipientId,
          recipientName: input.recipientName,
          giftType: input.giftType,
          title: input.title,
          message: input.message,
          questionSet: input.questionSet,
          documentText: input.documentText,
        });
        if (!delivery.stored) throw new Error(delivery.error || 'Không lưu được quà tặng và thông báo trên máy chủ.');
        const completedGift = { ...gift, pushDeliveryError: delivery.push.error };
        set((state) => ({ gifts: [completedGift, ...state.gifts].slice(0, 100) }));

        return completedGift;
      },

      claimGift: (giftId, userId) => {
        const target = get().gifts.find((g) => g.id === giftId);
        if (!target || (target.recipientId!=='all' && target.recipientId!==userId)) return null;
        if (target.claimedByIds.includes(userId)) return target;
        set((state) => ({
          gifts: state.gifts.map((g) =>
            g.id === giftId ? { ...g, claimedByIds: [...g.claimedByIds, userId] } : g
          ),
        }));
        return target;
      },

      syncCloudGifts: async (userId) => {
        if (!userId) return;
        const remote = await fetchCloudGiftsForCurrentUser();
        if (remote.length === 0) return;
        set((state) => {
          const existingIds = new Set(state.gifts.map((g) => g.id));
          const merged = [...state.gifts];
          for (const r of remote) {
            if (!existingIds.has(r.id)) {
              merged.unshift({
                id: r.id,
                recipientId: r.recipientId,
                recipientName: r.recipientName,
                giftType: r.giftType,
                title: r.title,
                message: r.message,
                questionSet: r.questionSet,
                documentText: r.documentText,
                claimedByIds: r.claimed ? [userId] : [],
                createdAt: r.createdAt,
              });
            }
          }
          return { gifts: merged.slice(0, 100) };
        });
      },
    }),
    {
      name: 'papyrus.notifications.v2',
      storage: createJSONStorage(() => preferenceStorage),
    }
  )
);
