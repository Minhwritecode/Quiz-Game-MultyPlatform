import { useEffect, useRef, useState } from 'react';
import { editorRange } from './catalog';
import { AppState, Platform } from 'react-native';
import { useAudioPlayer, useAudioPlayerStatus } from 'expo-audio';

// A playback boundary, never a downloaded or re-encoded excerpt.
export function usePlaybackWindow(
  source: string | number,
  from: number,
  requested?: number | null,
  editor?: { audiusDuration?: number },
) {
  const player = useAudioPlayer(source, { updateInterval: 100 });
  const status = useAudioPlayerStatus(player);
  const [failed, setFailed] = useState(false);
  const [timeout, setTimeoutError] = useState(false);
  const turn = useRef(0);
  const duration = Number.isFinite(status.duration) ? status.duration : 0;
  const ready = duration > 0 && status.isLoaded;
  const range = editor ? editorRange(duration, from, requested ?? 15, editor.audiusDuration) : undefined;
  const start = range?.start ?? from;
  const seconds = range?.seconds ?? requested;
  const end = seconds ? Math.min(duration, start + seconds) : duration;
  useEffect(() => {
    if (ready) return;
    const timer = setTimeout(() => setTimeoutError(true), 20000);
    return () => clearTimeout(timer);
  }, [ready]);
  useEffect(() => {
    const cancelSeek = () => {
      turn.current++;
    };
    const stop = () => {
      cancelSeek();
      player.pause();
    };
    const sub = AppState.addEventListener('change', (state) => {
      if (state !== 'active') stop();
    });
    const hide = () => {
      if (document.hidden) stop();
    };
    if (Platform.OS === 'web') document.addEventListener('visibilitychange', hide);
    return () => {
      cancelSeek();
      sub.remove();
      if (Platform.OS === 'web') document.removeEventListener('visibilitychange', hide);
    };
  }, [player]);
  useEffect(() => {
    if (!status.playing || !seconds || !end) return;
    // Web timeupdate events can be hundreds of milliseconds apart.
    const check = () => {
      if (player.currentTime >= end) player.pause();
    };
    check();
    const timer = setInterval(check, 60);
    return () => clearInterval(timer);
  }, [status.playing, seconds, end, player]);
  function pause() {
    turn.current++;
    player.pause();
  }
  async function toggle(restart = false) {
    const token = ++turn.current;
    try {
      setFailed(false);
      if (status.playing) player.pause();
      else if (ready && end > start) {
        if (restart || status.didJustFinish || player.currentTime < start || player.currentTime >= end - 0.05)
          await player.seekTo(start, 0, 0);
        if (token === turn.current) player.play();
      }
    } catch {
      if (token === turn.current) setFailed(true);
    }
  }
  return {
    range,
    status,
    duration,
    ready,
    failed,
    pause,
    toggle,
    unavailable: !!status.error || (!ready && timeout),
  };
}
