import { useEffect, useState } from 'react';
import { Pressable, Text, TextInput, View } from 'react-native';
import { Image } from 'expo-image';
import { supabase } from '@/core/network/supabase';
import { usePapyrusStore } from '@/core/state/usePapyrusStore';
import { searchGifsAndStickers } from '@/composition/social';
import { Pill, s, useInk } from './MomentUI';
import { spotifyTrack, type Track } from './moments';

const gifs = {
  love: require('../../../assets/notes/love.gif'),
  star: require('../../../assets/notes/star.gif'),
  moon: require('../../../assets/notes/moon.gif'),
  mint: require('../../../assets/notes/mint.gif'),
};
export function Gif({ id, size = 90 }: { id: string; size?: number }) {
  const reduced = usePapyrusStore((state) => state.reduceMotion);
  const [failed, setFailed] = useState(false);
  const remote = id.startsWith('giphy:');
  const source = remote
    ? { uri: 'https://media.giphy.com/media/' + id.slice(6) + '/giphy.gif' }
    : gifs[id as keyof typeof gifs];
  if (failed || !source) return <Text style={{ color: 'white' }}>GIF</Text>;
  return (
    <Image
      source={source}
      autoplay={!reduced}
      onError={() => setFailed(true)}
      contentFit="cover"
      style={{ width: size, height: size, borderRadius: size * 0.24, alignSelf: 'center' }}
    />
  );
}
type Song = { id: string; title: string; artist: string };
export function NoteMedia({
  gif,
  onGif,
  onSong,
}: {
  gif: string | null;
  onGif: (id: string | null) => void;
  onSong: (id: Track, label: string) => void;
}) {
  const c = useInk();
  const [tab, select] = useState<'gif' | 'music' | null>(null);
  const [query, setQuery] = useState('');
  const [extra, setExtra] = useState<string[]>([]);
  const [songs, setSongs] = useState<Song[]>([]);
  const [notice, setNotice] = useState('');
  const spotify = tab === 'music' ? spotifyTrack(query) : null;
  useEffect(() => {
    if (!tab || spotify) return;
    let alive = true;
    const timer = setTimeout(async () => {
      try {
        if (tab === 'gif') {
          const data = await searchGifsAndStickers({ query, kind: 'gif', limit: 8 });
          if (!alive) return;
          const ids = data.items
            .filter((x) => /^giphy-gif-[A-Za-z0-9]{1,80}$/.test(x.id))
            .map((x) => 'giphy:' + x.id.slice(10));
          setExtra(ids);
          setNotice(ids.length ? 'Powered by GIPHY' : 'Dùng GIF có sẵn của Papyrus');
        } else {
          const db = supabase;
          if (!db) throw Error();
          const term = query
            .trim()
            .replace(/[^\p{L}\p{M}\p{N} ]/gu, '')
            .slice(0, 80);
          let q = db
            .from('note_music')
            .select('id,title,artist')
            .order('created_at', { ascending: false })
            .limit(12);
          if (term) q = q.or('title.ilike.*' + term + '*,artist.ilike.*' + term + '*');
          const { data, error } = await q;
          if (!alive) return;
          if (error) throw Error();
          setSongs(data);
          setNotice(data.length ? '' : 'Chưa có bài phù hợp. Bạn có thể dán liên kết bài hát Spotify.');
        }
      } catch {
        if (alive) setNotice('Chưa tải được thư viện. Hãy thử lại.');
      }
    }, 320);
    return () => {
      alive = false;
      clearTimeout(timer);
    };
  }, [tab, query, spotify]);
  function toggle(t: 'gif' | 'music') {
    setQuery('');
    setNotice('');
    setExtra([]);
    setSongs([]);
    select(tab === t ? null : t);
  }
  return (
    <>
      <View style={s.row}>
        <Pill label="GIF" primary={tab === 'gif'} action={() => toggle('gif')} />
        <Pill label="Thư viện nhạc" primary={tab === 'music'} action={() => toggle('music')} />
        {gif && <Pill label="Gỡ GIF" action={() => onGif(null)} />}
      </View>
      {tab && (
        <>
          <TextInput
            placeholder={tab === 'gif' ? 'Tìm GIF trên GIPHY' : 'Tên bài, nghệ sĩ hoặc link Spotify'}
            value={query}
            autoCapitalize="none"
            autoCorrect={false}
            onChangeText={setQuery}
            placeholderTextColor={c.muted}
            style={[s.field, { width: '100%', color: c.ink, backgroundColor: c.tile }]}
          />
          {tab === 'gif' ? (
            <View style={s.row}>
              {[...Object.keys(gifs), ...extra].map((id) => (
                <Pressable
                  key={id}
                  accessibilityRole="button"
                  accessibilityLabel={'GIF ' + id}
                  onPress={() => {
                    onGif(id);
                    select(null);
                  }}
                >
                  <Gif id={id} size={56} />
                </Pressable>
              ))}
            </View>
          ) : spotify ? (
            <Pill
              label="Gắn liên kết Spotify"
              action={() => {
                onSong(spotify, 'Spotify');
                select(null);
              }}
            />
          ) : (
            songs.map((song) => (
              <Pill
                key={song.id}
                label={song.title + ' · ' + song.artist}
                action={() => {
                  onSong(('catalog:' + song.id) as Track, song.title + ' · ' + song.artist);
                  select(null);
                }}
              />
            ))
          )}
          {!spotify && !!notice && <Text style={[s.small, { color: c.muted }]}>{notice}</Text>}
        </>
      )}
    </>
  );
}
