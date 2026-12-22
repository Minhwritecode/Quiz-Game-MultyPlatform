import type { Track } from '../moments';
import { requestAudius as request } from '@/composition/momentsAudius';
import type { Song } from './catalog';

const api = 'https://api.audius.co/v1/tracks';
const idPattern = /^[a-zA-Z0-9]{5,16}$/;
const pageSize = 18;
export const genres = [
  'Nhạc Việt',
  'Top thế giới',
  'V-Pop',
  'Vinahouse',
  'Rap Việt',
  'K-Pop',
  'Lo-fi',
  'EDM',
  'R&B',
  'Indie',
] as const;
export type Genre = (typeof genres)[number];
export type AudiusSong = Song & { duration: number; permalink: string };

type Entry = {
  id?: string;
  title?: string;
  genre?: string;
  user?: { name?: string };
  artwork?: { '150x150'?: string };
  duration?: number;
  permalink?: string;
  access?: { stream?: boolean };
  allowed_api_keys?: string[];
  is_stream_gated?: boolean;
  is_available?: boolean;
  is_streamable?: boolean;
  is_delete?: boolean;
  is_unlisted?: boolean;
  tags?: string;
};
function clean(value: unknown) {
  return typeof value === 'string' ? value.trim().replace(/\s+/g, ' ') : '';
}
export function parseTrack(t: Entry): AudiusSong | null {
  const id = clean(t?.id),
    title = clean(t?.title),
    artist = clean(t?.user?.name);
  const path = clean(t?.permalink),
    duration = t?.duration;
  if (
    !idPattern.test(id) ||
    !title ||
    !artist ||
    !duration ||
    !Number.isFinite(duration) ||
    duration < 15 ||
    !/^\/[\w.-]+\/[^/?#\\\s]+$/.test(path) ||
    path.split('/').some((s) => /^\.{1,2}$/.test(s)) ||
    t.access?.stream !== true ||
    t.is_stream_gated ||
    t.allowed_api_keys?.length ||
    t.is_available === false ||
    t.is_streamable === false ||
    t.is_delete ||
    t.is_unlisted
  )
    return null;
  const cover = clean(t.artwork?.['150x150']);
  return {
    track: ('audius:' + id) as Track,
    title,
    artist,
    tone: id.charCodeAt(0) % 12,
    duration,
    permalink: 'https://audius.co' + path,
    genre: clean(t.genre),
    cover: /^https:\/\/[\w.-]+\/content\/[\w./-]+$/.test(cover) ? cover : undefined,
  };
}
function trackUrl(track: Track) {
  const id = track.slice(7);
  if (!track.startsWith('audius:') || !idPattern.test(id)) throw Error('Invalid Audius ID');
  return api + '/' + id;
}
export const streamUrl = (track: Track) => trackUrl(track) + '/stream?app_name=Papyrus';
export async function resolveSong(track: Track, signal: AbortSignal) {
  const song = parseTrack(await request(trackUrl(track), signal));
  if (song?.track !== track) throw Error('Unavailable');
  return song;
}

// Only public IDs go to Audius. Re-check playback access for every selection in resolveSong.
export async function popularAudius(tracks: Track[], signal: AbortSignal): Promise<Song[]> {
  const ids = [
    ...new Set(tracks.filter((track) => track.startsWith('audius:') && idPattern.test(track.slice(7)))),
  ];
  if (!ids.length) return [];
  const data = await request(api + '?' + ids.map((id) => 'id=' + id.slice(7)).join('&'), signal);
  if (!Array.isArray(data)) throw Error('Audius unavailable');
  const available = new Map<Track, Song>();
  for (const entry of data) {
    const song = parseTrack(entry);
    if (song) available.set(song.track, song);
  }
  return ids.flatMap((id) => available.get(id) ?? []);
}

export async function discover(genre: Genre, query: string, page: number, signal: AbortSignal) {
  const vietnamese =
    genre === 'Nhạc Việt' || genre === 'V-Pop' || genre === 'Vinahouse' || genre === 'Rap Việt';
  const terms = query
    ? [query]
    : genre === 'Nhạc Việt'
      ? ['Vietnamese Music', 'Vpop', 'Vinahouse']
      : genre === 'Top thế giới'
        ? ['']
        : [genre === 'V-Pop' ? 'Vpop' : genre];
  const limit = pageSize / terms.length;
  const batches = await Promise.allSettled(
    terms.map(async (term) => {
      const route = term ? '/search?query=' + encodeURIComponent(term) : '/trending?time=week';
      const data = await request(api + route + '&limit=' + limit + '&offset=' + page * limit, signal);
      if (!Array.isArray(data)) throw Error();
      return data as Entry[];
    }),
  );
  const groups = batches.flatMap((b) => (b.status === 'fulfilled' ? [b.value] : []));
  if (!groups.length) throw Error('Audius unavailable');
  const rows = new Map<Track, Song>();
  for (let i = 0; i < limit; i++)
    for (const group of groups) {
      const raw = group[i];
      if (!raw) continue;
      const song = parseTrack(raw);
      if (!song) continue;
      // Audius fuzzy search for Vpop also returns unrelated VSOP tracks.
      if (
        ((!query && vietnamese) || /^v[ -]?pop$/i.test(query)) &&
        !/v[ -]?pop|viet|việt|vinahouse|[\u1ea0-\u1ef9đĐ]/i.test(
          [song.title, song.artist, raw.tags].join(' '),
        )
      )
        continue;
      rows.set(song.track, song);
    }
  return { rows: [...rows.values()], more: groups.some((g) => g.length === limit) };
}
