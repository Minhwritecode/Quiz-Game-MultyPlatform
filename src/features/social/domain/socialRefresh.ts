// Broadcasts carry invalidations only. An explicit directory refresh subsumes
// both feed queries and is still used for login, room membership and retries.
export type SocialRefresh = 'directory' | 'posts' | 'stories' | 'feed';

export function combineRefresh(previous: SocialRefresh | undefined, next: SocialRefresh): SocialRefresh {
  if (previous === 'directory' || next === 'directory') return 'directory';
  return !previous || previous === next ? next : 'feed';
}

/** Batch synchronous requests and serialize delayed refreshes for one session. */
export function createSocialRefreshQueue(read: (requested: SocialRefresh) => Promise<void>) {
  let pending: SocialRefresh | undefined;
  let running: Promise<void> | undefined;
  let disposed = false;

  async function drain() {
    try {
      while (!disposed && pending) {
        const batch = pending;
        pending = undefined;
        await read(batch);
      }
    } finally {
      running = undefined;
    }
  }

  return {
    request(next: SocialRefresh = 'directory') {
      if (disposed) return Promise.resolve();
      pending = combineRefresh(pending, next);
      running ??= Promise.resolve().then(drain);
      return running;
    },
    dispose() {
      pending = undefined;
      disposed = true;
    },
  };
}
