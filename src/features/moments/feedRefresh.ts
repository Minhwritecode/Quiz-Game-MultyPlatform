// Realtime invalidations are opaque revisions, not timestamps. A new revision during a
// read requires one trailing read. A poll during the same read does not.
export function feedRefresh(read: () => Promise<void>) {
  let inFlight: Promise<void> | undefined;
  let queued = false,
    closed = false;
  let revision: string | undefined;
  function refresh(changed = true): Promise<void> {
    if (closed) return Promise.resolve();
    if (inFlight) {
      queued ||= changed;
      return inFlight;
    }
    inFlight = (async () => {
      do {
        queued = false;
        await read();
      } while (queued && !closed);
    })().finally(() => {
      inFlight = undefined;
    });
    return inFlight;
  }
  function invalidate(next?: string) {
    if (next && next === revision) return;
    revision = next;
    void refresh();
  }
  return {
    refresh,
    invalidate,
    dispose: () => {
      closed = true;
    },
  };
}
