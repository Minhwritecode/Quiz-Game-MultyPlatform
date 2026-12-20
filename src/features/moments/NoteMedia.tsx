import { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, Text, TextInput, View } from 'react-native';
import { Image } from 'expo-image';
import { usePapyrusStore } from '@/core/state/usePapyrusStore';
import { searchGifsAndStickers } from '@/composition/social';
import { Pill, s, useInk } from './MomentUI';
import { mediaSearchKey } from './moments';

import { AppIcon } from '@/shared/AppIcon';

const gifs = {
  sun: require('../../../assets/notes/sun.gif'),
  cloud: require('../../../assets/notes/cloud.gif'),
  bunny: require('../../../assets/notes/bunny.gif'),
  flower: require('../../../assets/notes/flower.gif'),
  love: require('../../../assets/notes/love.gif'),
  star: require('../../../assets/notes/star.gif'),
  moon: require('../../../assets/notes/moon.gif'),
  mint: require('../../../assets/notes/mint.gif'),
};
type Preview = { id: string; uri?: string; still?: string; title?: string };
export function Gif({ id, size = 90, preview }: { id: string; size?: number; preview?: Preview }) {
  const reduced = usePapyrusStore((state) => state.reduceMotion);
  const [failed, setFailed] = useState(false);
  const remote = id.startsWith('giphy:');
  const thumbnail = reduced ? (preview?.still ?? preview?.uri) : preview?.uri;
  const source = remote
    ? { uri: thumbnail ?? 'https://media.giphy.com/media/' + id.slice(6) + '/giphy.gif' }
    : gifs[id as keyof typeof gifs];
  if (failed || !source)
    return (
      <View
        style={{
          width: size,
          height: size,
          borderRadius: size * 0.24,
          alignSelf: 'center',
          alignItems: 'center',
          justifyContent: 'center',
          backgroundColor: '#50505A',
        }}
      >
        <Text style={{ color: 'white', fontSize: 11, textAlign: 'center' }}>Lỗi GIF</Text>
      </View>
    );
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

const keywords: Record<string, string> = {
  sun: 'nắng mặt trời sun',
  cloud: 'mây cloud',
  bunny: 'thỏ bunny',
  flower: 'hoa flower',
  love: 'tim yêu love heart',
  star: 'sao star',
  mint: 'bạc hà mint',
  moon: 'trăng moon',
};
export function GifPicker({ gif, onGif }: { gif: string | null; onGif: (id: string | null) => void }) {
  const c = useInk();
  const [query, setQuery] = useState('');
  const [limit, setLimit] = useState(12);
  const [response, setResponse] = useState<{
    query: string;
    limit: number;
    previews: Preview[];

    more: boolean;
    failed: boolean;
  } | null>(null);

  const current = response?.query === query ? response : null;
  const term = mediaSearchKey(query);
  const localGifs = Object.keys(gifs).filter((id) => mediaSearchKey(keywords[id]!).includes(term));
  const searching = current?.limit !== limit;
  useEffect(() => {
    let alive = true;
    const timer = setTimeout(async () => {
      const result = {
        query,
        limit,
        previews: [] as Preview[],

        more: false,
        failed: false,
      };
      try {
        const data = await searchGifsAndStickers({ query, kind: 'gif', limit });
        // Render small renditions in the grid. Only the selected ID is persisted.
        const previews = new Map<string, Preview>();
        for (const item of data.items) {
          if (!/^giphy-gif-[A-Za-z0-9]{1,80}$/.test(item.id)) continue;
          const id = 'giphy:' + item.id.slice(10);
          previews.set(id, {
            id,
            uri: item.previewUri || item.uri,
            still: item.stillUri,
            title: item.title,
          });
        }
        result.previews = Array.from(previews.values());
        result.more = !!result.previews.length && data.hasMore && limit < 48;
      } catch {
        result.failed = true;
      }
      if (alive) setResponse(result);
    }, 300);
    return () => {
      alive = false;
      clearTimeout(timer);
    };
  }, [query, limit]);
  return (
    <>
      <View
        style={{
          flexDirection: 'row',
          gap: 9,
          alignItems: 'center',
          borderRadius: 14,
          paddingHorizontal: 14,
          width: '100%',
          backgroundColor: c.tile,
        }}
      >
        <AppIcon name="search" size={17} color={c.muted} />
        <TextInput
          accessibilityLabel="Tìm GIF"
          placeholder="Tìm GIF trên GIPHY"
          value={query}
          autoCapitalize="none"
          autoCorrect={false}
          onChangeText={(value) => {
            setQuery(value);
            setLimit(12);
          }}
          placeholderTextColor={c.muted}
          style={{ flex: 1, color: c.ink, minHeight: 45, fontSize: 16 }}
        />
        {searching && <ActivityIndicator color={c.muted} />}
      </View>

      <>
        {gif && <Pill icon="close" label="Gỡ GIF" action={() => onGif(null)} />}
        {!!current?.previews.length && <Text style={[s.small, { color: c.muted }]}>Powered by GIPHY</Text>}
        <View style={[s.row, { gap: 9 }]}>
          {[...localGifs.map((id): Preview => ({ id })), ...(current?.previews ?? [])].map((preview) => (
            <Pressable
              key={preview.id}
              accessibilityRole="button"
              accessibilityLabel={'GIF ' + (preview.title || preview.id)}
              accessibilityState={{ selected: gif === preview.id }}
              onPress={() => onGif(preview.id)}
              style={({ pressed }) => ({
                borderWidth: 2,
                borderColor: preview.id === gif ? c.accent : 'transparent',
                borderRadius: 19,
                opacity: pressed ? 0.6 : 1,
              })}
            >
              <Gif id={preview.id} size={74} preview={preview} />
            </Pressable>
          ))}
        </View>
        {!searching && !current?.previews.length && !localGifs.length && (
          <Text style={{ color: c.muted }}>Chưa tìm thấy GIF. Thử từ khóa khác nhé.</Text>
        )}
      </>
      {current?.failed && (
        <Text style={[s.small, { color: c.muted }]}>Chưa tải được thư viện trực tuyến.</Text>
      )}
      {current?.more && <Pill label="Xem thêm" action={() => setLimit((n) => n + 12)} disabled={searching} />}
    </>
  );
}
