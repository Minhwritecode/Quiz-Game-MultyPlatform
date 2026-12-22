import { useAuthStore } from '@/core/state/useAuthStore';
import { inboxRequest, type MomentAction } from '@/features/moments/data/moments';

export { pickInstantPhoto, prepareCameraPhoto } from '@/features/moments/data/instantPhoto';
export { watchMoments, type MomentAction } from '@/features/moments/data/moments';

export async function requestMoment<T>(owner: string, op: MomentAction, input: object): Promise<T> {
  if (useAuthStore.getState().user?.id !== owner) throw Error('account');
  const data = await inboxRequest<T>(op, input);
  if (useAuthStore.getState().user?.id !== owner) throw Error('account');
  return data;
}
