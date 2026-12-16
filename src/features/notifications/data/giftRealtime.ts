import { supabase } from '@/core/network/supabase';
import type { QuestionSet } from '@/core/domain/models';
import { mapRealtimeCloudNotification, type CloudNotification } from './pushNotifier';

export function subscribeRealtimeUserNotifications(
  userId: string,
  onNotification: (notification: CloudNotification) => void
): () => void {
  if (!supabase || !userId) return () => undefined;
  const channel = supabase.channel(`user-notifications:${userId}`)
    .on('postgres_changes', {
      event: 'INSERT', schema: 'public', table: 'user_notifications',
    }, (payload: { new?: Record<string, unknown> }) => {
      const row = payload.new;
      if (!row || (row.user_id !== null && row.user_id !== userId)) return;
      onNotification(mapRealtimeCloudNotification(row));
    }).subscribe();
  return () => { void supabase?.removeChannel(channel); };
}

export function subscribeRealtimeAdminGifts(
  userId: string,
  onGift: (giftRow: {
    title: string;
    message: string;
    giftType?: 'question_set' | 'study_document' | 'vip_days' | 'streak_freeze';
    questionSet?: QuestionSet;
    documentText?: string;
  }) => void,
): () => void {
  if (!supabase || !userId) return () => undefined;

  const pgChannel = supabase
    .channel(`user-alerts:${userId}`)
    .on(
      'postgres_changes',
      { event: 'INSERT', schema: 'public', table: 'admin_gifts' },
      (payload: { new?: Record<string, unknown> }) => {
        const rec = String(payload.new?.recipient_id ?? '');
        if (rec === 'all' || rec === userId) {
          onGift({
            title: String(payload.new?.title || 'Học liệu'),
            message: String(payload.new?.message || 'Mở Hồ sơ cá nhân để nhận ngay!'),
          });
        }
      }
    )
    .subscribe();

  const rtChannel = supabase
    .channel('papyrus:admin-broadcasts')
    .on('broadcast', { event: 'admin-gift' }, (msg: { payload?: Record<string, unknown> }) => {
      const p = msg?.payload ?? {};
      const rec = String(p.recipientId ?? '');
      if (rec === 'all' || rec === userId) {
        onGift({
          title: String(p.title || 'Học liệu từ Admin'),
          message: String(p.message || 'Mở Hồ sơ cá nhân để nhận ngay!'),
          giftType: (p.giftType as 'question_set' | 'study_document' | 'vip_days' | 'streak_freeze') ?? 'question_set',
          questionSet: p.questionSet as QuestionSet | undefined,
          documentText: p.documentText as string | undefined,
        });
      }
    })
    .subscribe();

  return () => {
    void supabase?.removeChannel(pgChannel);
    void supabase?.removeChannel(rtChannel);
  };
}
