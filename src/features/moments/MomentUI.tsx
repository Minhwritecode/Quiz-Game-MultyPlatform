import { useEffect, useMemo, useState, type ReactNode } from 'react';
import {
  Linking,
  Animated,
  Image,
  KeyboardAvoidingView,
  Modal,
  PanResponder,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useAudioPlayer, useAudioPlayerStatus } from 'expo-audio';
import { BlurView } from 'expo-blur';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { usePapyrusStore } from '@/core/state/usePapyrusStore';
import { AppIcon, type IconName } from '@/shared/AppIcon';
import { useIsDarkTheme } from '@/shared/ui';
import { supabase } from '@/core/network/supabase';
import { colors, type LocalTrack, type Track } from './moments';

export const tracks = {
  dawn: { name: 'Nắng sớm', file: require('../../../assets/notes/dawn.mp3') },
  tide: { name: 'Thủy triều', file: require('../../../assets/notes/tide.mp3') },
  luna: { name: 'Trăng non', file: require('../../../assets/notes/luna.mp3') },
};
export function useInk() {
  const dark = useIsDarkTheme();
  return {
    dark,
    bg: dark ? '#101016' : '#F8F8FC',
    ink: dark ? '#FCFCFF' : '#1C192D',
    muted: dark ? '#BBBACB' : '#63617A',
    tile: dark ? '#262630' : '#EAEAF4',
    accent: dark ? '#BCA9FF' : '#5538C4',
  };
}
export function Face({ name, avatar, size = 52 }: { name: string; avatar: string | null; size?: number }) {
  const [broken, setBroken] = useState('');
  const dim = { width: size, height: size, borderRadius: size / 2 };
  if (avatar && broken !== avatar)
    return <Image source={{ uri: avatar }} style={dim} onError={() => setBroken(avatar)} />;
  return (
    <View style={[dim, { backgroundColor: '#7663C7', alignItems: 'center', justifyContent: 'center' }]}>
      <Text style={{ color: 'white', fontWeight: '800', fontSize: size * 0.38 }}>
        {Array.from(name.trim())[0]?.toUpperCase() || 'P'}
      </Text>
    </View>
  );
}
export function Pill({
  label,
  icon,
  action,
  disabled,
  primary,
  danger,
  small,
}: {
  label: string;
  icon?: IconName;
  action: () => void;
  disabled?: boolean;
  primary?: boolean;
  danger?: boolean;
  small?: boolean;
}) {
  const c = useInk(),
    color = primary ? 'white' : danger ? (c.dark ? '#FF9AA6' : '#B01C39') : c.ink;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      disabled={disabled}
      onPress={action}
      style={({ pressed }) => [
        s.pill,
        {
          opacity: disabled ? 0.45 : pressed ? 0.68 : 1,
          backgroundColor: primary ? '#6345DA' : c.tile,
          paddingHorizontal: small ? 11 : 16,
        },
      ]}
    >
      {icon && <AppIcon name={icon} color={color} size={19} />}
      {!small && <Text style={{ color, fontWeight: '700', fontSize: 14, flexShrink: 1 }}>{label}</Text>}
    </Pressable>
  );
}
export function Bubble({
  theme,
  children,
  mini = false,
}: {
  theme: number;
  children: ReactNode;
  mini?: boolean;
}) {
  const backgroundColor = colors[theme];
  return (
    <View style={{ alignItems: 'center', zIndex: 2, maxWidth: '100%', marginBottom: mini ? -5 : 12 }}>
      <View
        style={{
          borderRadius: mini ? 15 : 25,
          backgroundColor,
          paddingHorizontal: mini ? 9 : 20,
          paddingVertical: mini ? 6 : 16,
          maxWidth: '100%',
          minWidth: mini ? 52 : 180,
        }}
      >
        {children}
      </View>
      <View
        style={{
          width: mini ? 9 : 15,
          height: mini ? 9 : 15,
          borderRadius: 3,
          backgroundColor,
          marginTop: mini ? -6 : -9,
          transform: [{ rotate: '45deg' }],
        }}
      />
    </View>
  );
}
export function Glass({ children }: { children: ReactNode }) {
  const c = useInk();
  return (
    <BlurView
      tint={c.dark ? 'dark' : 'light'}
      intensity={62}
      style={[
        s.row,
        {
          padding: 9,
          borderRadius: 28,
          overflow: 'hidden',
          backgroundColor: c.dark ? '#35353EAD' : '#FFFFFFC0',
          borderWidth: 1,
          borderColor: c.dark ? '#FFFFFF26' : '#E4E1F5',
        },
      ]}
    >
      {children}
    </BlurView>
  );
}
export function songName(track: Track, song?: string | null) {
  return (
    tracks[track as LocalTrack]?.name ??
    (track.startsWith('spotify:') ? 'Spotify' : song || 'Bài hát tạm ngừng')
  );
}
export function Music({ track, song }: { track: Track; song?: string | null }) {
  const [url, setUrl] = useState('');
  const [error, setError] = useState(false);
  if (track.startsWith('spotify:'))
    return (
      <Pill
        label={error ? 'Thử lại' : 'Mở bài hát trên Spotify'}
        action={() =>
          void Linking.openURL('https://open.spotify.com/track/' + track.slice(8)).catch(() => setError(true))
        }
      />
    );
  if (track.startsWith('catalog:')) {
    if (!song) return null;
    if (!url)
      return (
        <Pill
          label={error ? 'Thử tải lại' : 'Tải đoạn nghe thử'}
          action={async () => {
            try {
              const link = await supabase?.storage
                .from('note-music')
                .createSignedUrl(track.slice(8) + '.mp3', 120);
              if (!link?.data?.signedUrl) throw Error();
              setUrl(link.data.signedUrl);
            } catch {
              setError(true);
            }
          }}
        />
      );
    return <Player source={url} name={song} />;
  }
  const local = tracks[track as LocalTrack];
  return local ? <Player source={local.file} name={local.name} /> : null;
}
function Player({ source, name }: { source: number | string; name: string }) {
  const player = useAudioPlayer(source);
  const status = useAudioPlayerStatus(player);
  const [error, setError] = useState(false);
  async function toggle() {
    try {
      setError(false);
      if (status.playing) player.pause();
      else {
        if (status.didJustFinish || (status.duration > 0 && status.currentTime >= status.duration - 0.05))
          await player.seekTo(0);
        player.play();
      }
    } catch {
      setError(true);
    }
  }
  return (
    <Pill
      icon={status.playing ? 'pause' : 'play'}
      label={error ? 'Thử lại' : (status.playing ? 'Dừng · ' : 'Nghe · ') + name}
      action={() => void toggle()}
    />
  );
}

export function FloatingStack({ children }: { children: ReactNode }) {
  const reduced = usePapyrusStore((state) => state.reduceMotion);
  const [offset] = useState(() => new Animated.Value(0));
  useEffect(() => {
    if (reduced) return;
    // A short lift when the front photo changes. Leave the inbox still afterwards.
    const lift = Animated.sequence([
      Animated.timing(offset, { toValue: -5, duration: 180, useNativeDriver: Platform.OS !== 'web' }),
      Animated.spring(offset, {
        toValue: 0,
        damping: 9,
        stiffness: 190,
        useNativeDriver: Platform.OS !== 'web',
      }),
    ]);
    lift.start();
    return () => lift.stop();
  }, [offset, reduced]);
  return (
    <Animated.View
      style={{
        width: 79,
        height: 76,
        alignItems: 'center',
        justifyContent: 'center',
        transform: [{ translateY: offset }],
      }}
    >
      {children}
    </Animated.View>
  );
}

export function Sheet({
  title,
  close,
  children,
  full = false,
  busy = false,
  error,
  swipe,
  action,
}: {
  title: string;
  close: () => void;
  children: ReactNode;
  full?: boolean;
  busy?: boolean;
  error: string;
  action?: ReactNode;
  swipe?: (next: boolean) => void;
}) {
  const c = useInk(),
    insets = useSafeAreaInsets(),
    reduced = usePapyrusStore((state) => state.reduceMotion);
  const [slide] = useState(() => new Animated.Value(reduced ? 0 : 85));
  useEffect(() => {
    if (reduced) {
      slide.setValue(0);
      return;
    }
    const enter = Animated.spring(slide, {
      toValue: 0,
      stiffness: 220,
      damping: 21,
      useNativeDriver: Platform.OS !== 'web',
    });
    enter.start();
    return () => enter.stop();
  }, [reduced, slide]);
  const gesture = useMemo(
    () =>
      PanResponder.create({
        onMoveShouldSetPanResponder: (_, g) => !busy && (g.dy > 7 || (!!swipe && Math.abs(g.dx) > 10)),
        onPanResponderMove: (_, g) => {
          if (!reduced) slide.setValue(Math.max(0, g.dy));
        },
        onPanResponderTerminate: () => slide.setValue(0),
        onPanResponderRelease: (_, g) => {
          if (g.dy > 85 || g.vy > 1.2) close();
          else {
            if (Math.abs(g.dx) > 55) swipe?.(g.dx < 0);
            if (reduced) slide.setValue(0);
            else Animated.spring(slide, { toValue: 0, useNativeDriver: Platform.OS !== 'web' }).start();
          }
        },
      }),
    [busy, close, reduced, slide, swipe],
  );
  return (
    <Modal
      transparent
      visible
      statusBarTranslucent
      animationType={reduced ? 'none' : 'fade'}
      onRequestClose={() => {
        if (!busy) close();
      }}
    >
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : Platform.OS === 'android' ? 'height' : undefined}
        style={{ flex: 1, justifyContent: 'flex-end', backgroundColor: '#09081C85' }}
      >
        <Pressable
          accessibilityLabel="Đóng"
          disabled={busy}
          style={StyleSheet.absoluteFill}
          onPress={close}
        />
        <Animated.View
          style={{
            width: '100%',
            maxWidth: 560,
            alignSelf: 'center',
            maxHeight: full ? '100%' : '92%',
            flex: full ? 1 : undefined,
            backgroundColor: c.bg,
            paddingTop: full ? insets.top + 5 : 6,
            paddingBottom: Math.max(insets.bottom, 12),
            borderTopLeftRadius: full ? 0 : 30,
            borderTopRightRadius: full ? 0 : 30,
            transform: [{ translateY: slide }],
          }}
        >
          <View {...gesture.panHandlers} style={{ alignItems: 'center', padding: 8 }}>
            <View
              style={{ width: 38, height: 4, borderRadius: 4, backgroundColor: c.muted, opacity: 0.48 }}
            />
            <View style={[s.row, { width: '100%', paddingHorizontal: 8, marginTop: 6 }]}>
              <Pill small label="Đóng" action={close} disabled={busy} icon="close" />
              <Text numberOfLines={1} style={[s.title, { color: c.ink, flex: 1 }]}>
                {title}
              </Text>
              {action ?? <View style={{ width: 44 }} />}
            </View>
          </View>
          {!!error && (
            <Text
              accessibilityRole="alert"
              style={{ color: c.dark ? '#FFAEB4' : '#AF203A', textAlign: 'center', padding: 8 }}
            >
              {error}
            </Text>
          )}
          <ScrollView
            bounces={false}
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={{
              alignItems: 'center',
              justifyContent: 'center',
              paddingHorizontal: 16,
              paddingVertical: 14,
              gap: 15,
              flexGrow: 1,
            }}
          >
            {children}
          </ScrollView>
        </Animated.View>
      </KeyboardAvoidingView>
    </Modal>
  );
}
export const s = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', flexWrap: 'wrap', gap: 8 },
  title: { fontSize: 18, textAlign: 'center', fontWeight: '800', flexShrink: 1 },
  pill: {
    minHeight: 44,
    minWidth: 44,
    alignItems: 'center',
    justifyContent: 'center',
    flexDirection: 'row',
    gap: 6,
    borderRadius: 26,
    flexShrink: 1,
  },
  small: { fontSize: 12, fontWeight: '600', flexShrink: 1, textAlign: 'center' },
  field: {
    borderRadius: 24,
    paddingHorizontal: 16,
    paddingVertical: 13,
    fontSize: 16,
    minHeight: 48,
    flexShrink: 1,
  },
  thought: { textAlign: 'center', fontSize: 21, fontWeight: '600', color: 'white', lineHeight: 27 },
});
