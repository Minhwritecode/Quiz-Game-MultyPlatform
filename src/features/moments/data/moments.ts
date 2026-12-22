import { supabase } from '@/core/network/supabase';

export type MomentAction =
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

export async function inboxRequest<T>(op: MomentAction, input: object): Promise<T> {
  if (!supabase) throw Error('account');
  const { data, error } = await supabase.rpc('inbox_moments', { p_action: op, p_input: input });
  if (error) throw Error(error.message);
  return data;
}

export function watchMoments(
  me: string,
  onRevision: (revision?: string) => void,
  connection: (online: boolean) => void,
) {
  const client = supabase;
  if (!client) return () => {};
  const channel = client
    .channel('moments:' + me)
    .on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'moment_signals', filter: 'user_id=eq.' + me },
      (payload) => onRevision('revision' in payload.new ? String(payload.new.revision) : undefined),
    )
    .subscribe((status) => connection(status === 'SUBSCRIBED'));
  return () => {
    void client.removeChannel(channel);
  };
}
