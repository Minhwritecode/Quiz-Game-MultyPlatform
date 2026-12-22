import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Keyboard,
  Platform,
  Linking,
  Pressable,
  ScrollView,
  Text,
  TextInput,
  View,
  useWindowDimensions,
} from 'react-native';
import Bookmark from 'lucide-react-native/icons/bookmark';
import AudioLines from 'lucide-react-native/icons/audio-lines';
import { AppIcon } from '@/shared/AppIcon';
import { Pill, s, tracks, useInk } from '../MomentUI';
import { spotifyTrack, type Track, type LocalTrack } from '../moments';
import {
  selections,
  sections,
  selectSongs,
  songLabel,
  spotifyUrl,
  type Clip,
  type Shelf,
  type Song,
  type Section,
} from './catalog';
import { findOnSpotify, shelfAction, signCovers } from '@/composition/momentsMusic';
import { coverLoader, mergeSongs } from './library';
import { useCatalog } from './useCatalog';
import { genres } from './audius';
import { useDiscovery } from './useAudius';
import { ClipEditor } from './ClipEditor';
import { SongCover } from './SongCover';
import waveforms from './peaks.json';

const bundled: Song[] = (Object.keys(tracks) as LocalTrack[]).map((id, i) => ({
  track: id,
  title: tracks[id].name,
  artist: 'Papyrus',
  tone: 6 + i,
  genre: ['Chill', 'Piano', 'Điện tử', 'Acoustic', 'Thư giãn', 'Lofi'][i],
  peaks: waveforms[id],
}));
export function MusicPicker({
  track,
  initial,
  onSong,
}: {
  track: Track | null;
  initial?: Clip;
  onSong: (id: Track | null, label: string | null, clip?: Clip, tone?: number) => void;
}) {
  const c = useInk(),
    { height } = useWindowDimensions();
  const [focused, setFocused] = useState(false);
  const [query, setQuery] = useState('');
  const [section, setSection] = useState<Section>('Dành cho bạn');
  const [chosen, setChosen] = useState<Song>();
  const [limit, setLimit] = useState(18);
  const [loadCover] = useState(() => coverLoader(signCovers));
  const [shelf, setShelf] = useState<Shelf>({ mine: [], popular: [] });
  const [loaded, setLoaded] = useState(false);
  const [lookup, setLookup] = useState<{ term: string; rows?: Song[]; failed?: boolean }>();
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const request = useRef<AbortController | null>(null);
  const list = useRef<FlatList<Song>>(null);
  const input = query.trim(),
    link = spotifyTrack(input);
  const audius = section === 'Audius' && !link;
  const discovery = useDiscovery(audius, input);
  const results = discovery.data;
  const catalog = useCatalog(shelf, section, input, limit, !!link);
  const { local, special } = catalog;
  const online = lookup?.term === input ? lookup : undefined;
  useEffect(() => {
    let alive = true;
    void shelfAction('list')
      .then((prefs) => {
        if (alive) setShelf(prefs);
      })
      .catch(() => {
        if (alive) setError('Chưa tải đủ thư viện cá nhân. Các bài có sẵn vẫn dùng được.');
      })
      .finally(() => {
        if (alive) setLoaded(true);
      });
    return () => {
      alive = false;
      request.current?.abort();
    };
  }, []);
  const rows = useMemo(() => {
    if (audius) return results?.rows ?? [];
    const songs = mergeSongs([...local, ...(special ?? []), ...bundled, ...selections], shelf, section);
    if (link)
      return [
        songs.find((s) => s.track === link) ?? {
          track: link,
          title: 'Bài hát Spotify',
          artist: 'Mở để xác nhận bài',
          tone: 2,
        },
      ];
    const matches = selectSongs(songs, shelf, section, input);
    const found = new Set(online?.rows?.map((r) => r.track));
    return [...(online?.rows ?? []), ...matches.filter((s) => !found.has(s.track))];
  }, [shelf, local, special, section, input, link, online, audius, results]);
  function reset() {
    discovery.resetPage();
    request.current?.abort();
    setLookup(undefined);
    setLimit(18);
    list.current?.scrollToOffset({ offset: 0, animated: false });
  }
  async function search() {
    if (!input || link) return;
    Keyboard.dismiss();
    reset();
    setSection('Dành cho bạn');
    const controller = new AbortController();
    request.current = controller;
    setLookup({ term: input });
    try {
      const found = await findOnSpotify(input, controller.signal);
      if (!controller.signal.aborted) setLookup({ term: input, rows: found });
    } catch {
      if (!controller.signal.aborted) setLookup({ term: input, failed: true });
    }
  }
  function listen(song: Song) {
    const now = new Date().toISOString();
    setShelf((prev) => ({
      ...prev,
      mine: [
        {
          track: song.track,
          saved: prev.mine.some((p) => p.track === song.track && p.saved),
          label: songLabel(song),
          listened: now,
        },
        ...prev.mine.filter((p) => p.track !== song.track),
      ],
    }));
    void shelfAction('listen', song).catch(() => setError('Chưa đồng bộ được lịch sử.'));
  }
  async function save(song: Song, saved: boolean) {
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      await shelfAction(saved ? 'unsave' : 'save', song);
      setShelf((prev) => {
        const row = prev.mine.find((p) => p.track === song.track);
        const next = { ...row, track: song.track, label: songLabel(song), saved: !saved };
        return { ...prev, mine: row ? prev.mine.map((p) => (p === row ? next : p)) : [...prev.mine, next] };
      });
    } catch {
      setError('Không lưu được bài. Kiểm tra kết nối và giới hạn 200 bài.');
    } finally {
      setBusy(false);
    }
  }
  const external = (uri: string, song?: Song) =>
    void Linking.openURL(uri)
      .then(() => {
        if (song) listen(song);
      })
      .catch(() => setError('Không mở được liên kết Spotify.'));
  const muted = { color: c.muted, fontSize: 13, flexShrink: 1 };
  const center = { alignItems: 'center' as const, justifyContent: 'center' as const };
  const pick = (song: Song, clip?: Clip) => onSong(song.track, songLabel(song), clip, song.tone);
  const notice = error && (
    <Text accessibilityRole="alert" style={[muted, { paddingHorizontal: 16 }]}>
      {error}
    </Text>
  );
  if (chosen)
    return (
      <ScrollView
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{
          padding: 18,
          gap: chosen.track.startsWith('audius:') ? 8 : 16,
          alignItems: 'center',
        }}
      >
        <Pressable
          accessibilityRole="button"
          onPress={() => setChosen(undefined)}
          style={[s.row, { alignSelf: 'flex-start', minHeight: 44 }]}
        >
          <AppIcon name="chevron-back" size={18} color={c.accent} />
          <Text style={{ color: c.accent, fontWeight: '600' }}>Thư viện</Text>
        </Pressable>
        <SongCover
          loadCover={loadCover}
          song={chosen}
          size={height < 580 ? 75 : chosen.track.startsWith('audius:') ? 104 : 126}
        />
        <View style={{ gap: 4, alignItems: 'center' }}>
          <Text numberOfLines={2} style={[s.title, { fontSize: 21, color: c.ink }]}>
            {chosen.title}
          </Text>
          {!chosen.track.startsWith('audius:') && (
            <Text numberOfLines={2} style={{ color: c.muted, fontSize: 15 }}>
              {chosen.artist}
            </Text>
          )}
        </View>
        {chosen.track.startsWith('spotify:') ? (
          <>
            <Text style={muted}>Bạn bè sẽ nghe bài này trên Spotify.</Text>
            <View style={s.row}>
              <Pill
                icon="logo-spotify"
                label="Mở Spotify"
                action={() => external(spotifyUrl(chosen.track), chosen)}
              />
              <Pill primary label="Gắn liên kết Spotify" action={() => pick(chosen)} />
            </View>
          </>
        ) : (
          <ClipEditor
            song={chosen}
            initial={chosen.track === track ? initial : undefined}
            choose={(clip, verified) => pick(verified ?? chosen, clip)}
            onPlay={(verified) => listen(verified ?? chosen)}
          />
        )}
        {notice}
      </ScrollView>
    );
  return (
    <View style={{ height: Math.min(640, height * 0.72), flexShrink: 1, gap: 9 }}>
      <View
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          borderRadius: 14,
          borderWidth: 1,
          borderColor: focused ? c.accent : 'transparent',
          marginHorizontal: 16,
          paddingLeft: 13,
          backgroundColor: c.tile,
          gap: 9,
        }}
      >
        <AppIcon name="search" size={18} color={c.muted} />
        <TextInput
          accessibilityLabel="Tìm nhạc"
          returnKeyType="search"
          placeholder={audius ? 'Tìm bài hát, nghệ sĩ trên Audius' : 'Bài hát, nghệ sĩ hoặc link Spotify'}
          placeholderTextColor={c.muted}
          autoCapitalize="none"
          autoCorrect={false}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          value={query}
          maxLength={300}
          onChangeText={(v) => {
            reset();
            setQuery(v);
          }}
          style={{
            minHeight: 45,
            fontSize: 16,
            color: c.ink,
            flex: 1,
            paddingRight: 5,
            ...(Platform.OS === 'web' ? { outline: 'none' } : {}),
          }}
        />
        {!loaded && <ActivityIndicator style={{ marginRight: 10 }} />}
        {!!query && (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Xóa từ khóa"
            onPress={() => {
              reset();
              setQuery('');
            }}
            style={[center, { width: 44, height: 44 }]}
          >
            <AppIcon name="close" size={18} color={c.muted} />
          </Pressable>
        )}
      </View>
      <ScrollView
        horizontal
        style={{ flexGrow: 0, flexShrink: 0 }}
        showsHorizontalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ gap: 19, paddingHorizontal: 16 }}
      >
        {sections.map((name) => (
          <Pressable
            key={name}
            accessibilityRole="tab"
            accessibilityState={{ selected: name === section }}
            onPress={() => {
              reset();
              setSection(name);
            }}
            style={[
              center,
              {
                minHeight: 44,
                borderBottomWidth: 2,
                borderBottomColor: name === section ? c.ink : 'transparent',
              },
            ]}
          >
            <Text
              style={{
                color: name === section ? c.ink : c.muted,
                fontSize: 15,
                fontWeight: name === section ? '700' : '500',
              }}
            >
              {name}
            </Text>
          </Pressable>
        ))}
      </ScrollView>
      {audius && !input && (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
          style={{ flexGrow: 0, flexShrink: 0 }}
          contentContainerStyle={{ gap: 7, paddingHorizontal: 16 }}
        >
          {genres.map((g) => {
            const active = discovery.genre === g;
            return (
              <Pressable
                key={g}
                accessibilityRole="button"
                accessibilityState={{ selected: active }}
                onPress={() => {
                  reset();
                  discovery.select(g);
                }}
                style={[center, { minHeight: 44 }]}
              >
                <Text
                  style={{
                    backgroundColor: active ? c.ink : c.tile,
                    color: active ? c.bg : c.ink,
                    borderRadius: 18,
                    overflow: 'hidden',
                    fontSize: 14,
                    fontWeight: '600',
                    paddingVertical: 9,
                    paddingHorizontal: 14,
                  }}
                >
                  {g}
                </Text>
              </Pressable>
            );
          })}
        </ScrollView>
      )}
      {notice}
      <FlatList<Song>
        ref={list}
        data={rows.slice(0, limit)}
        initialNumToRender={9}
        windowSize={5}
        maxToRenderPerBatch={8}
        keyExtractor={(song) => song.track}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ paddingHorizontal: 14, paddingBottom: 14 }}
        ListHeaderComponent={
          <>
            {track && <Pill label="Gỡ nhạc" icon="close" action={() => onSong(null, null)} />}
            {!!input && !audius && !link && (
              <Pill
                label="Tìm trên Audius"
                icon="search"
                action={() => {
                  Keyboard.dismiss();
                  reset();
                  setSection('Audius');
                }}
              />
            )}
            {!audius && input.length >= 2 && input.length <= 100 && !link && (
              <>
                {online?.failed || online?.rows?.length === 0 ? (
                  <Pill
                    label="Tìm trong ứng dụng Spotify"
                    icon="logo-spotify"
                    action={() => external('https://open.spotify.com/search/' + encodeURIComponent(input))}
                  />
                ) : !online ? (
                  <Pill label="Tìm thêm trên Spotify" icon="logo-spotify" action={() => void search()} />
                ) : !online.rows ? (
                  <ActivityIndicator color={c.accent} />
                ) : null}
              </>
            )}
            {section === 'Thịnh hành' && (
              <Text style={muted}>Được ít nhất 5 người nghe hoặc mở trong 7 ngày qua.</Text>
            )}
          </>
        }
        renderItem={({ item: song }) => {
          const saved = shelf.mine.some((p) => p.track === song.track && p.saved);
          const remote = song.track.startsWith('spotify:');
          const active = track === song.track;
          return (
            <View
              key={song.track}
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                borderRadius: 13,
                backgroundColor: active ? c.tile : 'transparent',
              }}
            >
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={remote ? 'Mở Spotify · ' + song.title : 'Nghe thử · ' + song.title}
                onPress={() => (remote ? external(spotifyUrl(song.track), song) : setChosen(song))}
                style={{ paddingVertical: 8 }}
              >
                <SongCover loadCover={loadCover} song={song} />
              </Pressable>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={song.title}
                accessibilityState={{ selected: active }}
                onPress={() => {
                  Keyboard.dismiss();
                  setChosen(song);
                }}
                style={({ pressed }) => ({
                  flex: 1,
                  paddingVertical: 10,
                  paddingLeft: 12,
                  gap: 4,
                  opacity: pressed ? 0.6 : 1,
                })}
              >
                <Text
                  numberOfLines={1}
                  style={{ fontSize: 16, fontWeight: '600', color: active ? c.accent : c.ink }}
                >
                  {song.title}
                </Text>
                <Text numberOfLines={1} style={[muted, { fontSize: 14 }]}>
                  {song.artist}
                  {song.track.startsWith('audius:') ? ' · Audius' : song.genre ? ' · ' + song.genre : ''}
                </Text>
              </Pressable>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={
                  remote ? 'Nghe trên Spotify · ' + song.title : 'Chọn đoạn · ' + song.title
                }
                onPress={() => (remote ? external(spotifyUrl(song.track), song) : setChosen(song))}
                style={[center, { width: 44, height: 48 }]}
              >
                {remote ? (
                  <AppIcon name="logo-spotify" color={c.ink} size={22} />
                ) : (
                  <AudioLines color={c.accent} size={21} />
                )}
              </Pressable>
              <Pressable
                accessibilityRole="button"
                disabled={busy || !loaded}
                accessibilityState={{ selected: saved }}
                accessibilityLabel={(saved ? 'Bỏ lưu · ' : 'Lưu · ') + song.title}
                onPress={() => void save(song, saved)}
                style={[center, { width: 44, height: 48 }]}
              >
                <Bookmark size={23} strokeWidth={1.8} fill={saved ? c.ink : 'transparent'} color={c.ink} />
              </Pressable>
            </View>
          );
        }}
        ListFooterComponent={
          <>
            {catalog.loading && <ActivityIndicator color={c.accent} />}
            {catalog.failed && <Pill label="Tải lại danh mục" action={catalog.retry} />}
            {audius && (!results || results.busy) && (
              <ActivityIndicator
                accessibilityLabel="Đang tìm nhạc"
                style={{ marginVertical: 20 }}
                color={c.accent}
              />
            )}
            {audius && results?.failed && <Pill label="Tải lại Audius" action={discovery.retry} />}
            {audius && results?.more && limit >= rows.length && (
              <Pill
                label="Thêm bài từ Audius"
                action={() => {
                  setLimit((l) => l + 18);
                  discovery.more();
                }}
              />
            )}
            {loaded &&
              !catalog.loading &&
              !catalog.failed &&
              !rows.length &&
              (!audius || (results && !results.busy && !results.failed)) && (
                <Text style={[muted, { textAlign: 'center', marginVertical: 30 }]}>
                  {audius
                    ? 'Chưa tìm thấy bài có thể phát. Thử tên khác nhé.'
                    : input
                      ? 'Chưa có kết quả trong mục này.'
                      : section === 'Đã lưu'
                        ? 'Chạm biểu tượng đánh dấu để lưu bài hát.'
                        : section === 'Gần đây'
                          ? 'Bài đã nghe hoặc mở sẽ hiện ở đây.'
                          : 'Chưa đủ lượt nghe để xếp hạng.'}
                </Text>
              )}
            {(limit < rows.length || (catalog.more && !catalog.loading && !catalog.failed)) && (
              <Pill label="Xem thêm" action={() => setLimit((l) => l + 18)} />
            )}
          </>
        }
      />
    </View>
  );
}
