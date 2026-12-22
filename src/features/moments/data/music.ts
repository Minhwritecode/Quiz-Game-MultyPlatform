import { supabase } from '@/core/network/supabase';
import { papyrusApi } from '@/core/network/apiOrigin';
import { songLabel, type CatalogRow, type Song, type Shelf } from '../music/catalog';
import type { Track } from '../moments';

// Waveforms belong to the clip editor, not to the browsing payload.
const fields = 'id,title,artist,genre,region,has_cover,tone';
const pageSize = 36;
function fromRow(row: CatalogRow): Song {
  return {
    track: `catalog:${row.id}`,
    title: row.title,
    artist: row.artist,
    genre: row.genre,
    region: row.region,
    tone: row.tone ?? 5,
    cover: row.has_cover ? row.id + '.jpg' : undefined,
  };
}
export async function catalogPage(offset: number, signal: AbortSignal) {
  if (!supabase) throw Error();
  const { data, error } = await supabase
    .from('note_music')
    .select(fields)
    .order('created_at', { ascending: false })
    .order('id')
    .range(offset, offset + pageSize - 1)
    .abortSignal(signal);
  if (error) throw error;
  return { rows: data.map(fromRow), more: data.length === pageSize };
}

export async function catalogByTrack(tracks: Track[], signal: AbortSignal) {
  const ids = [...new Set(tracks.filter((t) => /^catalog:[0-9a-f-]{36}$/.test(t)).map((t) => t.slice(8)))];
  if (!supabase) throw Error();
  const songs: Song[] = [];
  for (let i = 0; i < ids.length; i += 40) {
    const { data, error } = await supabase
      .from('note_music')
      .select(fields)
      .in('id', ids.slice(i, i + 40))
      .abortSignal(signal);
    if (error) throw error;
    songs.push(...data.map(fromRow));
  }
  return songs;
}

export async function signCovers(paths: string[]) {
  if (!supabase) throw Error();
  const { data, error } = await supabase.storage.from('note-covers').createSignedUrls(paths, 120);
  if (error) throw error;
  return new Map(
    data.flatMap((row) => (row.path && row.signedUrl ? [[row.path, row.signedUrl] as const] : [])),
  );
}

export async function songAudio(track: Track) {
  if (!supabase || !track.startsWith('catalog:')) throw Error();
  const { data, error } = await supabase.storage
    .from('note-music')
    .createSignedUrl(track.slice(8) + '.mp3', 120);
  if (error || !data?.signedUrl) throw Error();
  return data.signedUrl;
}

export async function songPeaks(track: Track) {
  if (!supabase || !track.startsWith('catalog:')) return;
  const { data } = await supabase.from('note_music').select('peaks').eq('id', track.slice(8)).maybeSingle();
  return Array.isArray(data?.peaks) ? (data.peaks as number[]) : undefined;
}

export async function shelfAction(op: 'listen' | 'save' | 'unsave' | 'list', song?: Song) {
  if (!supabase) throw Error();
  const { data, error } = await supabase.rpc('note_shelf', {
    p_action: op,
    p_input: song ? { track: song.track, label: songLabel(song) } : {},
  });
  if (error) throw error;
  return data as Shelf;
}
export async function findOnSpotify(query: string, signal: AbortSignal): Promise<Song[]> {
  const session = await supabase?.auth.getSession();
  const token = session?.data.session?.access_token;
  if (!token) throw Error();
  const endpoint = papyrusApi('/api/music', process.env.EXPO_PUBLIC_MUSIC_API_ORIGIN);
  const response = await fetch(endpoint, {
    method: 'POST',
    headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
    body: JSON.stringify({ query }),
    signal,
  });
  if (!response.ok) throw Error();
  const rows = await response.json();
  if (!Array.isArray(rows)) throw Error();
  return rows
    .filter((row) => /^[A-Za-z0-9]{22}$/.test(row.id))
    .map(
      (row, i): Song => ({
        track: `spotify:${row.id}`,
        title: row.title,
        artist: row.artist,
        cover: row.cover,
        tone: i % 12,
      }),
    );
}
