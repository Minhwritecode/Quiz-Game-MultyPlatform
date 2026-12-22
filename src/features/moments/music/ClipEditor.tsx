import { useState, useEffect, useRef } from 'react';
import { ActivityIndicator, Pressable, Text, View } from 'react-native';
import { useAudiusSong } from './useAudius';
import { streamUrl } from './audius';
import { usePlaybackWindow } from './usePlaybackWindow';
import { songAudio, songPeaks } from '@/composition/momentsMusic';
import { AudiusCredit, Pill, s, tracks, useInk } from '../MomentUI';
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
  choose: (clip?: Clip, verified?: Song) => void;
  onPlay: (verified?: Song) => void;
}) {
  const c = useInk();
  const [peaks, setPeaks] = useState<number[]>();
  const [url, setUrl] = useState<string>();
  const [retry, setRetry] = useState(0);
  const audius = song.track.startsWith('audius:');
  const verified = useAudiusSong(song.track);
  const local = tracks[song.track as LocalTrack];
  useEffect(() => {
    if (audius || local) return;
    let alive = true;
    void songPeaks(song.track)
      .then((value) => {
        if (alive) setPeaks(value);
      })
      .catch(() => undefined);
    void songAudio(song.track)
      .then((value) => {
        if (alive) setUrl(value);
      })
      .catch(() => {
        if (alive) setUrl('');
      });
    return () => {
      alive = false;
    };
  }, [song, local, retry, audius]);
  if (audius) {
    const current = verified.song;
    if (!current)
      return current === null ? (
        <Pill label="Thử tải lại Audius" action={verified.retry} />
      ) : (
        <ActivityIndicator color={c.accent} />
      );
    return (
      <>
        <AudiusCredit song={current} />
        <Segment
          source={streamUrl(current.track)}
          initial={initial}
          adjustable
          audiusDuration={current.duration}
          retry={verified.retry}
          choose={(clip) => choose(clip, current)}
          onPlay={() => onPlay(current)}
        />
      </>
    );
  }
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
      peaks={song.peaks ?? peaks}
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
  audiusDuration,
  retry,
  initial,
  choose,
  onPlay,
}: {
  source: string | number;
  peaks?: number[];
  adjustable: boolean;
  audiusDuration?: number;
  retry?: () => void;
  initial?: Clip;
  choose: (clip?: Clip) => void;
  onPlay: () => void;
}) {
  const [from, setFrom] = useState(initial?.start ?? 0);
  const [requested, setSeconds] = useState(initial?.seconds ?? 15);
  const [width, setWidth] = useState(0);
  const logged = useRef(false);
  const c = useInk();

  const { status, ready, range, failed, toggle, pause, unavailable } = usePlaybackWindow(
    source,
    from,
    requested,
    { audiusDuration },
  );
  const { duration, maxStart, seconds, length, start } = range!;
  const canTrim = adjustable && duration > 15;
  const end = start + length;
  useEffect(() => {
    if (status.playing && !logged.current) {
      logged.current = true;
      onPlay();
    }
  }, [status.playing, onPlay]);
  function move(next: number, len = seconds) {
    pause();
    setFrom(clipStart(next, duration, len, maxStart));
    setSeconds(len);
  }
  const progress = status.playing ? Math.max(start, Math.min(end, status.currentTime)) : start;
  const selectionWidth = Math.min(width, Math.max(8, (width * length) / (duration || 1)));
  if (unavailable || (ready && audiusDuration && duration < 15))
    return retry ? (
      <Pill label="Thử tải lại Audius" action={retry} />
    ) : (
      <Text style={{ color: c.muted }}>Không phát được bản thu này.</Text>
    );
  if (!ready) return <ActivityIndicator color={c.accent} />;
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
          style={{ height: audiusDuration ? 56 : 72, flexDirection: 'row', alignItems: 'center', gap: 2 }}
        >
          <View
            pointerEvents="none"
            style={{
              position: 'absolute',
              top: 0,
              bottom: 0,
              left: Math.min(width - selectionWidth, (width * start) / (duration || 1)),
              width: selectionWidth,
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
        {!!audiusDuration && (
          <View style={{ gap: 5 }}>
            <View style={{ backgroundColor: c.tile, borderRadius: 5, height: 5, overflow: 'hidden' }}>
              <View
                style={{
                  height: 5,
                  width: (Math.max(0, Math.min(100, (100 * (progress - start)) / length)) +
                    '%') as `${number}%`,
                  backgroundColor: c.accent,
                }}
              />
            </View>
            <View style={[s.row, { justifyContent: 'space-between' }]}>
              <Text style={{ color: c.muted, fontSize: 12 }}>{formatTime(progress - start)}</Text>
              <Text style={{ color: c.muted, fontSize: 12 }}>{formatTime(length)}</Text>
            </View>
          </View>
        )}
        {canTrim && (
          <>
            <View style={s.row}>
              <Pill label="−1s" action={() => move(start - 1)} disabled={start === 0} />
              <Text style={{ color: c.ink, fontWeight: '600' }}>
                Từ {formatTime(start)}
                {audiusDuration ? ' / ' + formatTime(duration) : ''}
              </Text>
              <Pill
                label="+1s"
                action={() => move(start + 1)}
                disabled={start >= Math.min(maxStart, Math.floor(duration - length))}
              />
            </View>
            <View style={s.row}>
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
            </View>
            {audiusDuration && (
              <View style={s.row}>
                <Pill label="Ngắn hơn" action={() => move(start, seconds - 1)} disabled={seconds <= 15} />
                <Text style={{ color: c.ink, fontWeight: '700' }}>{seconds} giây</Text>
                <Pill
                  label="Dài hơn"
                  action={() => move(start, seconds + 1)}
                  disabled={seconds >= Math.min(30, Math.floor(duration))}
                />
              </View>
            )}
          </>
        )}
      </View>
      {failed && <Text style={{ color: c.muted }}>Không phát được. Thử lại nhé.</Text>}
      <View style={s.row}>
        <Pill
          icon={status.playing ? 'pause' : 'play'}
          label={status.playing ? 'Tạm dừng' : 'Nghe thử'}
          disabled={!duration}
          action={() => void toggle(true)}
        />
        <Pill
          primary
          label="Thêm vào Note"
          disabled={!duration}
          action={() => {
            pause();
            choose(canTrim || audiusDuration ? { start, seconds } : undefined);
          }}
        />
      </View>
    </>
  );
}
