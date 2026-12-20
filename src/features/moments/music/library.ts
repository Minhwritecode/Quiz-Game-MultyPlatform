import { Platform } from 'react-native';
import { supabase } from '@/core/network/supabase';
import type { CatalogRow, Song, Shelf } from './catalog';
import { songLabel } from './catalog';

export async function catalog() {
  if (!supabase) throw Error();
  const songs: Song[] = [];
  for (let i = 0; ; i += 200) {
    const { data, error } = await supabase
      .from('note_music')
      .select('*')
      .order('created_at', { ascending: false })
      .order('id')
      .range(i, i + 199);
    if (error) throw error;
    for (const row of data as CatalogRow[])
      songs.push({
        track: `catalog:${row.id}`,
        title: row.title,
        artist: row.artist,
        genre: row.genre,
        region: row.region,
        tone: row.tone ?? 5,
        cover: row.has_cover ? row.id + '.jpg' : undefined,
        peaks: row.peaks,
      });
    if (data.length < 200) return songs;
  }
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
  const base =
    Platform.OS === 'web' && typeof window !== 'undefined'
      ? window.location.origin
      : process.env.EXPO_PUBLIC_MUSIC_API_ORIGIN;
  if (!base || (Platform.OS !== 'web' && !base.startsWith('https://'))) throw Error();
  const response = await fetch(base + '/api/music', {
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
