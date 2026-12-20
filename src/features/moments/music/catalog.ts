import { mediaSearchKey, type Track } from '../moments';
import vn from './vn.json';
import international from './global.json';

export type Clip = { start: number; seconds: number };
export type Song = {
  track: Track;
  title: string;
  artist: string;
  tone: number;
  region?: 'vn' | 'global';
  genre?: string;
  cover?: string;
  peaks?: number[];
};
export type CatalogRow = {
  id: string;
  title: string;
  artist: string;
  genre: string;
  region: 'vn' | 'global';
  has_cover: boolean;
  tone: number;
  peaks?: number[];
};
export type Preference = { track: Track; saved: boolean; label?: string; listened?: string };
export type Shelf = { mine: Preference[]; popular: Track[] };
export const sections = [
  'Dành cho bạn',
  'Audius',
  'Việt Nam',
  'Quốc tế',
  'Nghe tại đây',
  'Đã lưu',
  'Gần đây',
  'Thịnh hành',
] as const;
export type Section = (typeof sections)[number];

function links(rows: string[][], region: Song['region']): Song[] {
  return rows.map(([id, title, artist], i) => ({
    track: ('spotify:' + id) as Track,
    title: title!,
    artist: artist!,
    region,
    tone: [6, 7, 9, 8, 10, 3, 11, 1, 2, 4][(i + (region === 'vn' ? 2 : 5)) % 10]!,
  }));
}
export const selections = [...links(vn, 'vn'), ...links(international, 'global')];
export const songLabel = (s: Song) => [s.title, s.artist].filter(Boolean).join(' · ').slice(0, 202);
export const spotifyUrl = (id: Track) => 'https://open.spotify.com/track/' + id.slice(8);
export const formatTime = (n: number) =>
  Math.floor(n / 60) + ':' + String(Math.floor(n % 60)).padStart(2, '0');
export function clipStart(start: number, duration: number, length: number, maxStart = 3600) {
  return Math.max(0, Math.min(maxStart, Math.floor(duration - length), Math.round(start)));
}
export function selectSongs(songs: Song[], shelf: Shelf, section: Section, query: string) {
  const byId = new Map(songs.map((s) => [s.track, s]));
  const mine = new Map(shelf.mine.map((p) => [p.track, p]));
  const regions = new Map<string, number>();
  const genres = new Set<string>();
  for (const { track } of shelf.mine) {
    const entry = byId.get(track);
    if (entry?.region) regions.set(entry.region, (regions.get(entry.region) ?? 0) + 1);
    if (entry?.genre) genres.add(entry.genre);
  }
  const favoriteRegion = (regions.get('global') ?? 0) > (regions.get('vn') ?? 0) ? 'global' : 'vn';
  const ordered = (ids: Track[]) => ids.flatMap((id) => byId.get(id) ?? []);
  const normalize = (text: string) => mediaSearchKey(text).replace(/[^\p{L}\p{N}]+/gu, '');
  const term = mediaSearchKey(query).split(/\s+/).map(normalize).filter(Boolean);
  let result: Song[];
  switch (section) {
    case 'Đã lưu':
      result = ordered(shelf.mine.filter((x) => x.saved).map((x) => x.track));
      break;
    case 'Gần đây':
      result = ordered(
        shelf.mine
          .filter((x) => x.listened)
          .slice(0, 30)
          .map((x) => x.track),
      );
      break;
    case 'Thịnh hành':
      result = ordered(shelf.popular);
      break;
    case 'Nghe tại đây':
      result = songs.filter((s) => !s.track.startsWith('spotify:'));
      break;
    case 'Việt Nam':
    case 'Quốc tế':
      result = songs.filter((s) => s.region === (section === 'Việt Nam' ? 'vn' : 'global'));
      break;
    default: {
      const audio = songs
        .filter((s) => !s.track.startsWith('spotify:'))
        .sort((a, b) => Number(genres.has(b.genre ?? '')) - Number(genres.has(a.genre ?? '')));
      const external = songs.filter((s) => s.track.startsWith('spotify:'));
      const a = external.filter((s) => s.region === favoriteRegion);
      const b = external.filter((s) => s.region !== favoriteRegion);
      result = [];
      for (let i = 0; i < Math.max(audio.length, a.length, b.length); i++) {
        for (const s of [audio[i], a[i], b[i]]) if (s) result.push(s);
      }
      if (!query.trim())
        result.sort((a, b) => Number(!!mine.get(a.track)?.saved) - Number(!!mine.get(b.track)?.saved));
    }
  }
  return result.filter((s) => {
    const haystack = normalize([s.title, s.artist, s.genre].join(' '));
    return term.every((t) => haystack.includes(t));
  });
}

// The Audius metadata and the decoded media duration can differ by a fraction of a second.
export function editorRange(actual: number, from: number, requested: number, audiusDuration?: number) {
  const duration = audiusDuration ? Math.min(actual, audiusDuration, 86400) : actual;
  const maxStart = audiusDuration ? 86400 : 3600;
  const seconds = Math.max(15, Math.min(requested, Math.floor(duration), 30));
  const length = Math.min(seconds, duration);
  const start = clipStart(from, duration, length, maxStart);
  return { duration, maxStart, seconds, length, start };
}
