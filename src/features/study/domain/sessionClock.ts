export const FOCUS_REWARD = 40;
const durations = { focus: 25 * 60_000, break: 5 * 60_000 };
type Mode = keyof typeof durations;

export function createPomodoro(onReward: (xp: number) => void) {
  let remaining = durations.focus;
  let deadline: number | null = null;
  let snapshot = { mode: 'focus' as Mode, seconds: remaining / 1000, running: false };
  const listeners = new Set<() => void>();

  function update(mode: Mode, ms: number, endsAt: number | null) {
    deadline = endsAt;
    remaining = ms;
    const seconds = Math.ceil(ms / 1000);
    const running = endsAt !== null;
    if (mode === snapshot.mode && seconds === snapshot.seconds && running === snapshot.running) return;
    snapshot = { mode, seconds, running };
    listeners.forEach(listener => listener());
  }

  // Callbacks may be throttled for minutes while a tab is hidden. A completed
  // phase moves to a paused next phase before any external reward is issued.
  function tick(now: number, pause = false) {
    if (deadline === null) return;
    const left = Math.min(remaining, deadline - now);
    if (left > 0) {
      update(snapshot.mode, left, pause ? null : deadline);
      return;
    }
    const next = snapshot.mode === 'focus' ? 'break' : 'focus';
    update(next, durations[next], null);
    if (next === 'break') onReward(FOCUS_REWARD);
  }
  return {
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => { listeners.delete(listener); };
    },
    getSnapshot: () => snapshot,
    reset: () => update('focus', durations.focus, null),
    toggle(now: number) {
      if (deadline === null) update(snapshot.mode, remaining, now + remaining);
      else tick(now, true);
    },
    tick,
  };
}

export function elapsedSeconds(start: number, now: number) {
  return Math.max(0, Math.floor((now - start) / 1000));
}

export function matchReward(pairs: number, seconds: number, combo: number, vip: boolean) {
  const speedBonus = Math.max(0, 50 - Math.floor(seconds / 2));
  return (pairs * 20 + speedBonus + combo * 10) * (vip ? 2 : 1);
}
