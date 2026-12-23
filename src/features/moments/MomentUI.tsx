import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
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
  StatusBar,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { usePlaybackWindow } from './music/usePlaybackWindow';
import { useAudiusSong } from './music/useAudius';
import { streamUrl, type AudiusSong } from './music/audius';
import { BlurView } from 'expo-blur';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { usePapyrusStore } from '@/core/state/usePapyrusStore';
import { AppIcon, type IconName } from '@/shared/AppIcon';
import { useIsDarkTheme } from '@/shared/ui';
import { shelfAction, songAudio } from '@/composition/momentsMusic';
import { formatTime, selections, spotifyUrl } from './music/catalog';
import { Wash } from './MomentArt';
import { themes, type LocalTrack, type Track } from './moments';

export const tracks = {
  bloom: { name: 'Vườn hạ', file: require('../../../assets/notes/bloom.mp3') },
  rain: { name: 'Mưa bên hiên', file: require('../../../assets/notes/rain.mp3') },
  metro: { name: 'Chuyến tàu đêm', file: require('../../../assets/notes/metro.mp3') },
  dawn: { name: 'Nắng sớm', file: require('../../../assets/notes/dawn.mp3') },
  tide: { name: 'Thủy triều', file: require('../../../assets/notes/tide.mp3') },
  luna: { name: 'Trăng non', file: require('../../../assets/notes/luna.mp3') },
};
export function useInk() {
  const dark = useIsDarkTheme();
  return {
    dark,
    bg: dark ? '#000000' : '#FFFFFF',
    ink: dark ? '#FAFAFA' : '#151517',
    muted: dark ? '#ACACB3' : '#686870',
    tile: dark ? '#29292C' : '#F0F1F4',
    accent: dark ? '#66ACFF' : '#095BC9',
  };
}
export function Face({ name, avatar, size = 52 }: { name: string; avatar: string | null; size?: number }) {
  const [broken, setBroken] = useState('');
  const dim = { width: size, height: size, borderRadius: size / 2 };
  if (avatar && broken !== avatar)
    return <Image source={{ uri: avatar }} style={dim} onError={() => setBroken(avatar)} />;
  return (
    <View
      style={[
        dim,
        { backgroundColor: '#415EC8', overflow: 'hidden', alignItems: 'center', justifyContent: 'center' },
      ]}
    >
      <Wash from="#839BFF" to="#4C39B1" />
      <Text numberOfLines={1} style={{ color: 'white', fontWeight: '700', fontSize: size * 0.38 }}>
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
          backgroundColor: primary ? '#0866DD' : c.tile,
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
  focused = false,
}: {
  theme: number;
  children: ReactNode;
  mini?: boolean;
  focused?: boolean;
}) {
  const [, top, bottom] = themes[theme] ?? themes[5];
  return (
    <View style={{ alignItems: 'center', zIndex: 2, maxWidth: '100%', marginBottom: mini ? -5 : 8 }}>
      <View
        style={{
          maxWidth: '100%',
          minWidth: mini ? 52 : 158,
          paddingHorizontal: mini ? 10 : 16,
          borderWidth: mini ? 0 : 1,
          borderColor: focused ? '#ffffff6b' : 'transparent',
          paddingVertical: mini ? 8 : 11,
          backgroundColor: bottom,
          borderRadius: mini ? 17 : 26,
          overflow: 'hidden',
          gap: 5,
        }}
      >
        <Wash from={top} to={bottom} />
        <View style={{ gap: 5, zIndex: 1 }}>{children}</View>
      </View>
      <View
        style={{
          width: mini ? 10 : 17,
          height: mini ? 10 : 17,
          borderRadius: 4,
          backgroundColor: bottom,
          marginTop: mini ? -7 : -10,
          transform: [{ rotate: '45deg' }],
        }}
      />
    </View>
  );
}
export function Portrait({
  theme,
  size,
  name,
  avatar,
}: {
  theme: number;
  size: number;
  name: string;
  avatar: string | null;
}) {
  const c = useInk();
  const tone = themes[theme] ?? themes[5];
  return (
    <View style={{ alignItems: 'center', justifyContent: 'center', width: size, height: size }}>
      <View pointerEvents="none" style={{ position: 'absolute', height: size * 2.35, width: size * 2.35 }}>
        <Wash from={tone[3]} to={tone[1]} halo />
      </View>
      <View style={{ padding: 3, borderRadius: size, backgroundColor: c.bg }}>
        <Face name={name} avatar={avatar} size={size - 6} />
      </View>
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
    (track.startsWith('spotify:')
      ? (selections.find((s) => s.track === track)?.title ?? song ?? 'Spotify')
      : song || 'Bài hát tạm ngừng')
  );
}
export function AudiusCredit({ song }: { song: AudiusSong }) {
  const c = useInk();
  const [failed, setFailed] = useState(false);
  return (
    <Pressable
      accessibilityRole="link"
      onPress={() => void Linking.openURL(song.permalink).catch(() => setFailed(true))}
      style={[s.row, { minHeight: 44 }]}
    >
      <Text
        style={{ fontWeight: '600', color: c.accent, flexShrink: 1, textAlign: 'center' }}
        numberOfLines={2}
      >
        {failed ? 'Thử mở lại Audius' : song.artist + ' · Audius ↗'}
      </Text>
    </Pressable>
  );
}
function AudiusNote({
  track,
  start = 0,
  seconds,
}: {
  track: Track;
  start?: number;
  seconds?: number | null;
}) {
  const { song, retry } = useAudiusSong(track);
  const c = useInk();
  if (
    !Number.isInteger(start) ||
    start < 0 ||
    !seconds ||
    !Number.isInteger(seconds) ||
    seconds < 15 ||
    seconds > 30 ||
    (song && start + seconds > song.duration + 1)
  )
    return <Text style={{ color: c.muted }}>Đoạn nhạc không còn khả dụng.</Text>;
  if (!song)
    return (
      <Pill
        label={song === null ? 'Thử tải lại Audius' : 'Đang tải Audius…'}
        disabled={song !== null}
        action={retry}
      />
    );
  return (
    <View style={{ alignItems: 'center', maxWidth: '100%' }}>
      <Player
        source={streamUrl(song.track)}
        name={song.title}
        start={start}
        seconds={seconds}
        retry={retry}
        logPlay={() => void shelfAction('listen', song).catch(() => undefined)}
      />
      <AudiusCredit song={song} />
    </View>
  );
}
export function Music({
  track,
  song,
  start = 0,
  seconds,
}: {
  track: Track;
  song?: string | null;
  start?: number;
  seconds?: number | null;
}) {
  function logPlay() {
    void shelfAction('listen', { track, title: song || songName(track, song), artist: '', tone: 5 }).catch(
      () => undefined,
    );
  }
  const [url, setUrl] = useState('');
  const [error, setError] = useState(false);
  useEffect(() => {
    if (!track.startsWith('catalog:') || !song || url) return;
    let active = true;
    void songAudio(track)
      .then((audioUrl) => {
        if (active) {
          setUrl(audioUrl);
          setError(false);
        }
      })
      .catch(() => {
        if (active) setError(true);
      });
    return () => {
      active = false;
    };
  }, [track, song, url]);
  const retryCatalog = () => {
    setError(false);
    void songAudio(track)
      .then(setUrl)
      .catch(() => setError(true));
  };
  if (track.startsWith('audius:')) return <AudiusNote track={track} start={start} seconds={seconds} />;
  if (track.startsWith('spotify:'))
    return (
      <Pill
        icon="logo-spotify"
        label={error ? 'Thử lại' : 'Mở bài hát trên Spotify'}
        action={() =>
          void Linking.openURL(spotifyUrl(track))
            .then(logPlay)
            .catch(() => setError(true))
        }
      />
    );
  if (track.startsWith('catalog:')) {
    if (!song) return null;
    if (!url)
      return (
        <Pill
          disabled={!error}
          label={error ? 'Thử tải lại đoạn nhạc' : 'Đang tải đoạn nhạc…'}
          action={retryCatalog}
        />
      );
    return <Player source={url} name={song} start={start} seconds={seconds} logPlay={logPlay} retry={retryCatalog} />;
  }
  const local = tracks[track as LocalTrack];
  return local ? <Player source={local.file} name={local.name} logPlay={logPlay} /> : null;
}
function Player({
  source,
  name,
  start = 0,
  seconds,
  logPlay,
  retry,
}: {
  source: number | string;
  name: string;
  start?: number;
  seconds?: number | null;
  logPlay: () => void;
  retry?: () => void;
}) {
  const { status, ready, duration, failed, toggle, unavailable } = usePlaybackWindow(source, start, seconds);
  const logged = useRef(false);
  useEffect(() => {
    if (status.playing && !logged.current) {
      logged.current = true;
      logPlay();
    }
  }, [status.playing, logPlay]);
  if (unavailable || (ready && duration <= start))
    return (
      <Pill
        disabled={!retry}
        label={retry ? 'Thử tải lại bản nhạc' : 'Không phát được bản thu'}
        action={() => retry?.()}
      />
    );
  const position = Math.max(0, Math.min(seconds ?? duration, status.currentTime - start));
  return (
    <Pill
      icon={status.playing ? 'pause' : 'play'}
      disabled={!ready}
      label={
        failed
          ? (retry ? 'Thử tải lại bản nhạc' : 'Thử lại')
          : !ready
            ? 'Đang tải nhạc…'
            : retry
              ? (status.playing ? 'Tạm dừng' : 'Nghe') +
                ' · ' +
                formatTime(position) +
                ' / ' +
                formatTime(seconds!)
              : (status.playing ? 'Dừng · ' : 'Nghe · ') + name
      }
      action={() => (failed && retry ? retry() : void toggle())}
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
  footer,
  subtitle,
  overlay,
}: {
  title: string;
  close: () => void;
  children: ReactNode;
  full?: boolean;
  busy?: boolean;
  error: string;
  action?: ReactNode;
  footer?: ReactNode;
  subtitle?: string;
  overlay?: ReactNode;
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
            overflow: 'hidden',
            flex: full ? 1 : undefined,
            backgroundColor: c.bg,
            paddingTop: full
              ? Math.max(insets.top, StatusBar.currentHeight ?? (Platform.OS === 'ios' ? 44 : 24)) + 5
              : 6,
            paddingBottom: Math.max(insets.bottom, 12),
            borderTopLeftRadius: full ? 0 : 30,
            borderTopRightRadius: full ? 0 : 30,
            transform: [{ translateY: slide }],
          }}
        >
          <View {...gesture.panHandlers} style={{ alignItems: 'center', padding: 8 }}>
            {!full && (
              <View
                style={{ width: 38, height: 4, borderRadius: 4, backgroundColor: c.muted, opacity: 0.4 }}
              />
            )}
            <View style={{ flexDirection: 'row', alignItems: 'center', width: '100%', marginTop: 4 }}>
              <View style={{ width: action ? 74 : 48, alignItems: 'flex-start' }}>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Đóng"
                  disabled={busy}
                  onPress={close}
                  style={({ pressed }) => ({
                    height: 46,
                    width: 46,
                    alignItems: 'center',
                    justifyContent: 'center',
                    opacity: pressed ? 0.5 : 1,
                  })}
                >
                  <AppIcon name="close" color={c.ink} size={26} />
                </Pressable>
              </View>
              <View style={{ flex: 1, alignItems: 'center', gap: 2 }}>
                <Text numberOfLines={1} style={[s.title, { color: c.ink }]}>
                  {title}
                </Text>
                {subtitle && (
                  <Text numberOfLines={1} style={{ color: c.muted, fontSize: 13, fontWeight: '500' }}>
                    {subtitle}
                  </Text>
                )}
              </View>
              <View style={{ width: action ? 74 : 48, alignItems: 'flex-end' }}>{action}</View>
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
            style={{ flex: full ? 1 : undefined, flexShrink: 1 }}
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
          {footer}
          {overlay}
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
