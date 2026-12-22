import type { Track } from '../moments';
import type { Song, Shelf, Section } from './catalog';

// Kept within a single account-keyed picker. Group the covers rendered in one frame
// and reuse the promises while the 120-second signatures are safely valid.
export function coverLoader(sign: (paths: string[]) => Promise<Map<string, string>>) {
  const cache = new Map<string, { expires: number; pending: Promise<string | undefined> }>();
  const queue = new Map<string, (url?: string) => void>();
  async function flush() {
    const batch = new Map(queue);
    queue.clear();
    const urls = await sign([...batch.keys()]).catch(() => new Map<string, string>());
    for (const [path, done] of batch) {
      const url = urls.get(path);
      if (!url) cache.delete(path);
      done(url);
    }
  }
  return (path: string) => {
    const entry = cache.get(path);
    if (entry && entry.expires > Date.now()) return entry.pending;
    const pending = new Promise<string | undefined>((done) => {
      if (!queue.size) setTimeout(() => void flush(), 10);
      queue.set(path, done);
    });
    if (cache.size >= 64) cache.delete(cache.keys().next().value!);
    cache.set(path, { pending, expires: Date.now() + 90000 });
    return pending;
  };
}

export function shelfTracks(shelf: Shelf, section: Section) {
  if (section === 'Thịnh hành') return shelf.popular;
  if (section === 'Đã lưu') return shelf.mine.filter((x) => x.saved).map((x) => x.track);
  if (section === 'Gần đây') return shelf.mine.filter((x) => x.listened).map((x) => x.track);
  return [];
}

export function mergeSongs(songs: Song[], shelf: Shelf, section: Section) {
  const byId = new Map<Track, Song>(songs.map((song) => [song.track, song]));
  for (const p of shelf.mine) {
    if (byId.has(p.track) || (!p.track.startsWith('spotify:') && !p.track.startsWith('audius:'))) continue;
    // Keep a saved track removable even when a service is unavailable. A shared chart
    // uses only tracks currently returned by Audius.
    if (section === 'Thịnh hành' && p.track.startsWith('audius:')) continue;
    const [title, ...artist] = p.label?.split(' · ') ?? [];
    byId.set(p.track, {
      track: p.track,
      title: title || (p.track.startsWith('audius:') ? 'Audius' : 'Spotify'),
      artist: artist.join(' · '),
      tone: 2,
    });
  }
  if (section === 'Thịnh hành') {
    for (const id of shelf.popular) {
      if (!byId.has(id) && /^spotify:[a-zA-Z0-9]{22}$/.test(id)) {
        byId.set(id, { track: id, title: 'Bài hát Spotify', artist: 'Mở để xác nhận bài', tone: 2 });
      }
    }
  }
  return [...byId.values()];
}
