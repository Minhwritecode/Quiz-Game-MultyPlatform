import {
  createRealtimeKahootChannel,
  removeRealtimeKahootChannel,
  type RealtimeBroadcastChannel,
} from '@/composition/platform';

export const BACKEND_URL = process.env.EXPO_PUBLIC_BACKEND_URL || 'supabase-realtime';

export const SOCKET_EVENTS = {
  CONNECT: 'connect',
  DISCONNECT: 'disconnect',

  // Room
  JOIN_ROOM: 'join-room',
  PARTICIPANTS_UPDATED: 'participants-updated',

  // Quiz Control
  START_QUIZ: 'start-quiz',
  QUIZ_STARTED: 'quiz-started',
  PAUSE_QUIZ: 'pause-quiz',
  QUIZ_PAUSED: 'quiz-paused',
  RESUME_QUIZ: 'resume-quiz',
  QUIZ_RESUMED: 'quiz-resumed',
  END_QUIZ: 'end-quiz',

  // Game Play
  ANSWER_ACCEPTED: 'answer-accepted',
  SUBMIT_ANSWER: 'submit-answer',
  NEXT_QUESTION: 'next-question',
  QUESTION_ENDED: 'question-ended',
  SHOW_LEADERBOARD: 'show-leaderboard',
  LEADERBOARD_UPDATED: 'leaderboard-updated',
  QUIZ_FINISHED: 'quiz-finished',

  // Internal Realtime Sync
  ROOM_SYNC_REQUEST: 'room-sync-request',
  ROOM_SYNC_STATE: 'room-sync-state',
  QUIZ_ERROR: 'quiz-error',
} as const;

type Listener = (...args: any[]) => void;

/**
 * Cross-device Realtime Kahoot Event Bus backed by Supabase Realtime Broadcast Channels.
 * Works across mobile & desktop browsers worldwide without needing any separate localhost:5000 server,
 * and falls back cleanly to in-memory pub/sub when offline.
 */
class SupabaseRealtimeSocket {
  public connected = false;
  private generation = 0;
  private retry?: ReturnType<typeof setTimeout>;
  private failures = 0;
  private listeners = new Map<string, Set<Listener>>();
  private channels = new Map<string, RealtimeBroadcastChannel>();
  private activeRoomCode: string | null = null;

  connect() {
    if (!this.connected && this.activeRoomCode) this.ensureChannel(this.activeRoomCode);
    return this;
  }

  disconnect() {
    ++this.generation;
    clearTimeout(this.retry);
    this.failures = 0;
    this.connected = false;
    this.dispatchLocal(SOCKET_EVENTS.DISCONNECT);
    this.channels.forEach((ch) => {
      removeRealtimeKahootChannel(ch);
    });
    this.channels.clear();
    this.activeRoomCode = null;
    return this;
  }

  on(event: string, fn: Listener) {
    if (!this.listeners.has(event)) {
      this.listeners.set(event, new Set());
    }
    this.listeners.get(event)!.add(fn);
    return this;
  }

  off(event: string, fn?: Listener) {
    if (!fn) {
      this.listeners.delete(event);
      return this;
    }
    this.listeners.get(event)?.delete(fn);
    return this;
  }

  dispatchLocal(event: string, payload?: any) {
    const set = this.listeners.get(event);
    if (!set) return;
    set.forEach((fn) => {
      try {
        fn(payload);
      } catch {
        // Ignore listener errors
      }
    });
  }

  ensureChannel(roomCode: string) {
    const code = roomCode.trim().toUpperCase();
    if (!code) return null;
    if (this.activeRoomCode && this.activeRoomCode !== code) this.disconnect();
    this.activeRoomCode = code;
    if (this.channels.has(code)) return this.channels.get(code)!;

    const generation = ++this.generation;
    const current = () => generation === this.generation && this.activeRoomCode === code;
    const ch = createRealtimeKahootChannel(code, (type, data) => {
      if (!current() || !data || typeof data !== 'object') return;
      if ('roomCode' in data && data.roomCode !== code) return;
      if ('room' in data && (data.room as {roomCode?:string})?.roomCode !== code) return;
      if (type !== SOCKET_EVENTS.CONNECT && type !== SOCKET_EVENTS.DISCONNECT) this.dispatchLocal(type, data);
    }, online => {
      if (!current()) return;
      clearTimeout(this.retry);
      this.connected = online;
      this.dispatchLocal(online ? SOCKET_EVENTS.CONNECT : SOCKET_EVENTS.DISCONNECT);
      if (online) {
        this.failures = 0;
        this.broadcast(code, SOCKET_EVENTS.ROOM_SYNC_REQUEST, { roomCode: code }, false);
      } else if (this.failures < 4) {
        this.retry = setTimeout(() => {
          if (!current() || this.connected) return;
          ++this.generation;
          removeRealtimeKahootChannel(this.channels.get(code));
          this.channels.delete(code);
          this.ensureChannel(code);
        }, 1000 * 2 ** this.failures++);
      }
    });
    if (ch) {
      this.channels.set(code, ch);
    }
    return ch;
  }

  broadcast(roomCode: string, type: string, data?: any, includeSelf = true) {
    const code = (roomCode || this.activeRoomCode || '').trim().toUpperCase();
    if (!code || this.activeRoomCode !== code) return;
    if (includeSelf) {
      if (this.activeRoomCode === code) this.dispatchLocal(type, data);
    }
    if (!code) return;
    const ch = this.ensureChannel(code);
    if (ch) {
      void ch.send({
        type: 'broadcast',
        event: 'kahoot-msg',
        payload: { type, data: { ...data, roomCode: code } },
      }).catch(() => this.dispatchLocal(SOCKET_EVENTS.QUIZ_ERROR));
    }
  }

  emit(event: string, payload?: any) {
    if (event === SOCKET_EVENTS.JOIN_ROOM && typeof payload === 'string') {
      const code = payload.trim().toUpperCase();
      this.ensureChannel(code);
      this.broadcast(code, SOCKET_EVENTS.ROOM_SYNC_REQUEST, { roomCode: code }, false);
      return this;
    }
    const code =
      (typeof payload === 'string' ? payload : payload?.roomCode) ||
      this.activeRoomCode ||
      '';
    this.broadcast(code, event, payload, true);
    return this;
  }
}

const realtimeBus = new SupabaseRealtimeSocket();

export function getSocket() {
  return realtimeBus;
}

export const socket = realtimeBus;
