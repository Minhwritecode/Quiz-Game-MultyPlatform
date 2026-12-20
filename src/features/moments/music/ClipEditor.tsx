import { useState, useEffect, useRef } from 'react';
import { ActivityIndicator, Pressable, Text, View } from 'react-native';
import { useAudioPlayer, useAudioPlayerStatus } from 'expo-audio';
import { supabase } from '@/core/network/supabase';
import { Pill, s, tracks, useInk } from '../MomentUI';
import { type LocalTrack } from '../moments';
import { clipStart, formatTime, type Clip, type Song } from './catalog';

export function ClipEditor({
  song,
  initial,
  choose,
  onPlay,
}: {
  song: Song;
  initial?: Clip;
  choose: (clip?: Clip) => void;
  onPlay: () => void;
}) {
  const c = useInk();
  const [url, setUrl] = useState<string>();
  const [retry, setRetry] = useState(0);
  const local = tracks[song.track as LocalTrack];
  useEffect(() => {
    if (local || !supabase) return;
    let alive = true;
    void supabase.storage
      .from('note-music')
      .createSignedUrl(song.track.slice(8) + '.mp3', 120)
      .then(({ data }) => {
        if (alive) setUrl(data?.signedUrl ?? '');
      });
    return () => {
      alive = false;
    };
  }, [song, local, retry]);
  if (!local && !url)
    return url === '' ? (
      <Pill
        label="Thử tải lại"
        action={() => {
          setUrl(undefined);
          setRetry((v) => v + 1);
        }}
      />
    ) : (
      <ActivityIndicator color={c.accent} />
    );
  return (
    <Segment
      source={local?.file ?? url!}
      peaks={song.peaks}
      initial={initial}
      adjustable={!local}
      choose={choose}
      onPlay={onPlay}
    />
  );
}

function Segment({
  source,
  peaks,
  adjustable,
  initial,
  choose,
  onPlay,
}: {
  source: string | number;
  peaks?: number[];
  adjustable: boolean;
  initial?: Clip;
  choose: (clip?: Clip) => void;
  onPlay: () => void;
}) {
  const player = useAudioPlayer(source, { updateInterval: 100 });
  const status = useAudioPlayerStatus(player);
  const [from, setFrom] = useState(initial?.start ?? 0);
  const [seconds, setSeconds] = useState(initial?.seconds ?? 15);
  const [width, setWidth] = useState(0);
  const [failed, setFailed] = useState(false);
  const logged = useRef(false);
  const c = useInk();
  const duration = status.duration || 0;
  const canTrim = adjustable && duration > 15;
  const length = canTrim ? Math.min(seconds, duration) : duration;
  const start = clipStart(from, duration, length);
  const end = start + length;
  useEffect(() => {
    if (status.playing && status.currentTime >= end && end > 0) player.pause();
    if (status.playing && !logged.current) {
      logged.current = true;
      onPlay();
    }
  }, [status.currentTime, status.playing, end, player, onPlay]);
  function move(next: number, len = seconds) {
    const value = clipStart(next, duration, len);
    player.pause();
    setFrom(value);
    setSeconds(len);
    void player.seekTo(value).catch(() => setFailed(true));
  }
  async function toggle() {
    try {
      setFailed(false);
      if (status.playing) player.pause();
      else {
        await player.seekTo(start);
        player.play();
      }
    } catch {
      setFailed(true);
    }
  }
  const progress = status.playing ? status.currentTime : start;
  if (status.error) return <Text style={{ color: c.muted }}>Không phát được bản thu này.</Text>;
  return (
    <>
      <View style={{ width: '100%', gap: 8 }}>
        <View style={[s.row, { justifyContent: 'space-between' }]}>
          <Text style={{ color: c.ink, fontWeight: '600' }}>
            {formatTime(start)} – {formatTime(end)}
          </Text>
          <Text style={{ color: c.muted, fontSize: 13 }}>
            {canTrim ? 'Chạm để chọn điểm bắt đầu' : 'Toàn bộ đoạn nhạc'}
          </Text>
        </View>
        <Pressable
          disabled={!canTrim}
          accessibilityRole="adjustable"
          accessibilityLabel="Điểm bắt đầu"
          accessibilityValue={{ text: formatTime(start) }}
          accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
          onAccessibilityAction={(e) => move(start + (e.nativeEvent.actionName === 'increment' ? 1 : -1))}
          onLayout={(e) => setWidth(e.nativeEvent.layout.width)}
          onPress={(e) => move((e.nativeEvent.locationX / Math.max(1, width)) * duration)}
          style={{ height: 72, flexDirection: 'row', alignItems: 'center', gap: 2 }}
        >
          <View
            pointerEvents="none"
            style={{
              position: 'absolute',
              top: 0,
              bottom: 0,
              left: (width * start) / (duration || 1),
              width: (width * length) / (duration || 1),
              borderRadius: 11,
              backgroundColor: c.accent + '1A',
              borderColor: c.accent,
              borderWidth: 2,
            }}
          />
          {Array.from({ length: 64 }, (_, i) => {
            const t = (duration * i) / 64;
            return (
              <View
                key={i}
                pointerEvents="none"
                style={{
                  flex: 1,
                  borderRadius: 3,
                  height: peaks ? Math.min(56, 5 + Number(peaks[i]) * 0.49) : i % 4 ? 16 : 34,
                  backgroundColor: t < start || t > end ? c.muted + '55' : t < progress ? c.accent : c.ink,
                }}
              />
            );
          })}
        </Pressable>
        {canTrim && (
          <View style={s.row}>
            <Pill label="−1s" action={() => move(start - 1)} disabled={start === 0} />
            {[15, 20, 25, 30]
              .filter((n) => n <= duration)
              .map((n) => (
                <Pressable
                  accessibilityRole="button"
                  accessibilityState={{ selected: seconds === n }}
                  onPress={() => move(start, n)}
                  key={n}
                  style={{
                    minWidth: 44,
                    height: 44,
                    borderRadius: 22,
                    alignItems: 'center',
                    justifyContent: 'center',
                    backgroundColor: seconds === n ? c.ink : c.tile,
                  }}
                >
                  <Text style={{ fontWeight: '600', color: seconds === n ? c.bg : c.ink }}>{n}s</Text>
                </Pressable>
              ))}
            <Pill
              label="+1s"
              action={() => move(start + 1)}
              disabled={start >= Math.floor(duration - length)}
            />
          </View>
        )}
      </View>
      {failed && <Text style={{ color: c.muted }}>Không phát được. Thử lại nhé.</Text>}
      <View style={s.row}>
        <Pill
          icon={status.playing ? 'pause' : 'play'}
          label={status.playing ? 'Tạm dừng' : 'Nghe thử'}
          disabled={!duration}
          action={() => void toggle()}
        />
        <Pill
          primary
          label="Thêm vào Note"
          disabled={!duration}
          action={() => {
            player.pause();
            choose(canTrim ? { start, seconds } : undefined);
          }}
        />
      </View>
    </>
  );
}
