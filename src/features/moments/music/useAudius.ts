import { useEffect, useState } from 'react';
import type { Track } from '../moments';
import type { Song } from './catalog';
import { discover, resolveSong, type AudiusSong, type Genre } from './audius';

export function useDiscovery(active: boolean, input: string) {
  const [genre, setGenre] = useState<Genre>('Nhạc Việt');
  const [page, setPage] = useState(0);
  const [retry, setRetry] = useState(0);
  const [data, setData] = useState<{
    key: string;
    rows: Song[];
    more: boolean;
    busy: boolean;
    failed?: boolean;
  }>();
  const key = input || ':' + genre;
  useEffect(() => {
    if (!active) return;
    const controller = new AbortController();
    let live = true;
    const timeout = setTimeout(() => controller.abort(), 12000);

    const timer = setTimeout(
      () => {
        setData((old) => ({ key, rows: page && old?.key === key ? old.rows : [], more: false, busy: true }));
        void discover(genre, input, page, controller.signal)
          .then((result) => {
            if (live)
              setData((old) => {
                const unique = new Map([...(old?.rows ?? []), ...result.rows].map((row) => [row.track, row]));
                return { key, rows: [...unique.values()], busy: false, more: result.more };
              });
          })
          .catch(() => {
            if (live)
              setData((old) => ({ key, rows: old?.rows ?? [], busy: false, failed: true, more: false }));
          })
          .finally(() => clearTimeout(timeout));
      },
      input ? 420 : 0,
    );
    return () => {
      live = false;
      clearTimeout(timer);
      clearTimeout(timeout);
      controller.abort();
    };
  }, [active, genre, input, key, page, retry]);
  return {
    genre,
    select: (g: Genre) => {
      setGenre(g);
      setPage(0);
    },
    resetPage: () => setPage(0),
    more: () => setPage((p) => p + 1),
    retry: () => setRetry((r) => r + 1),
    data: data?.key === key ? data : undefined,
  };
}

export function useAudiusSong(track: Track) {
  const [song, setSong] = useState<AudiusSong | null>();
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    if (!track.startsWith('audius:')) return;
    let live = true;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 12000);
    void resolveSong(track, controller.signal)
      .then((value) => {
        if (live) setSong(value);
      })
      .catch(() => {
        if (live) setSong(null);
      })
      .finally(() => clearTimeout(timer));
    return () => {
      live = false;
      clearTimeout(timer);
      controller.abort();
    };
  }, [track, attempt]);
  return {
    song,
    retry: () => {
      setSong(undefined);
      setAttempt((n) => n + 1);
    },
  };
}
