import { useAuthStore } from '@/core/state/useAuthStore';
import * as studio from '@/features/moments/data/musicStudio';
export { readFile, type Media } from '@/features/moments/data/musicStudio';

function checkOwner(owner: string) {
  if (useAuthStore.getState().user?.id !== owner) throw Error('account');
}

export async function studioAction(owner: string, ...args: Parameters<typeof studio.studioAction>) {
  checkOwner(owner);
  const result = await studio.studioAction(...args);
  checkOwner(owner);
  return result;
}

export async function uploadStudioFile(owner: string, ...args: Parameters<typeof studio.uploadStudioFile>) {
  checkOwner(owner);
  await studio.uploadStudioFile(...args);
  checkOwner(owner);
}
