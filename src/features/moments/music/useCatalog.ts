import { useEffect, useState } from 'react';
import { catalogPage, catalogByTrack } from '@/composition/momentsMusic';
import { popularAudius } from './audius';
import { shelfTracks } from './library';
import { selectSongs, type Section, type Shelf, type Song } from './catalog';

export function useCatalog(shelf: Shelf, section: Section, input: string, limit: number, linked: boolean) {
  const [page, setPage] = useState<{ rows: Song[]; more: boolean }>({ rows: [], more: true });
  const [pageFailed, setPageFailed] = useState(false);
  const [special, setSpecial] = useState<{ key: string; rows: Song[]; failed: boolean }>();
  const [retry, setRetry] = useState(0);
  const shelfOnly = section === 'Đã lưu' || section === 'Gần đây' || section === 'Thịnh hành';
  const browse = !linked && !shelfOnly && section !== 'Audius';
  const offset = page.rows.length;
  const more = browse && page.more;
  // Keep accent-insensitive searches across the entire library, reading pages only
  // until enough matching rows are available for the current viewport.
  const pending = more && !pageFailed && selectSongs(page.rows, shelf, section, input).length < limit;
  useEffect(() => {
    if (!pending) return;
    const controller = new AbortController();
    const timer = setTimeout(
      () => {
        void catalogPage(offset, controller.signal)
          .then((result) => {
            if (!controller.signal.aborted)
              setPage((old) => ({ rows: [...old.rows, ...result.rows], more: result.more }));
          })
          .catch(() => {
            if (!controller.signal.aborted) setPageFailed(true);
          });
      },
      input ? 250 : 0,
    );
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [pending, offset, input]);

  // Favorites and recent listens can refer to rows far beyond the first catalog page.
  // Popular tracks have no owner-specific labels, so hydrate them by public ID.
  const ids = shelfTracks(shelf, section)
    .filter((t) => t.startsWith('catalog:') || (section === 'Thịnh hành' && t.startsWith('audius:')))
    .join(',');
  useEffect(() => {
    if (!ids) return;
    let live = true;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 12000);
    const tracks = ids.split(',') as Shelf['popular'];
    void Promise.allSettled([
      catalogByTrack(tracks, controller.signal),
      popularAudius(tracks, controller.signal),
    ]).then((entries) => {
      if (!live) return;
      clearTimeout(timer);
      setSpecial({
        key: ids,
        rows: entries.flatMap((entry) => (entry.status === 'fulfilled' ? entry.value : [])),
        failed: entries.some((entry) => entry.status === 'rejected'),
      });
    });
    return () => {
      live = false;
      clearTimeout(timer);
      controller.abort();
    };
  }, [ids, retry]);
  const current = special?.key === ids ? special : undefined;
  return {
    local: page.rows,
    special: current?.rows,
    more,
    loading: pending || (!!ids && !current),
    failed: (browse && pageFailed) || !!current?.failed,
    retry: () => {
      setPageFailed(false);
      setRetry((n) => n + 1);
    },
  };
}
