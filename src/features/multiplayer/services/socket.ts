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
  PLAYER_LEFT: 'player-left',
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

import type { LiveKahootRoomState } from './room.api';

// Only publish the open question. Keys, explanations and individual responses stay on the host.
export function publicRoom(room: LiveKahootRoomState) {
  return {
    ...room, isHostInstance: false,
    quizId: { ...room.quizId, questions: room.quizId.questions.map((q, i) =>
      i === room.currentQuestionIndex && room.status !== 'waiting'
        ? { question: q.question, options: q.options, codeSnippet: q.codeSnippet }
        : { question: '', options: [] }) },
    answersByPlayer: {},
    acceptedIds: Object.keys(room.answersByPlayer),
  };
}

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

  private session?: LiveKahootRoomState;
  private latest = -1;
  private recent = new Set<string>();

  bind(room: LiveKahootRoomState) {
    if (room.roomCode === this.activeRoomCode) this.session = room;
  }

  reconnect() {
    const code = this.activeRoomCode;
    const session = this.session;
    if (!code || session?.status === 'ended') return;
    this.disconnect();
    this.session = session;
    this.ensureChannel(code);
  }

  connect() {
    if (!this.connected && this.activeRoomCode) this.ensureChannel(this.activeRoomCode);
    return this;
  }

  disconnectIfActive(code: string) {
    if (this.activeRoomCode === code) this.disconnect();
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
    this.session = undefined;
    this.latest = -1;
    this.recent.clear();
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
      if (!('roomCode' in data) || data.roomCode !== code) return;
      if ('room' in data && (data.room as {roomCode?:string})?.roomCode !== code) return;
      const packet = data as Partial<LiveKahootRoomState> & {room?: LiveKahootRoomState};
      const session = this.session;
      if (type !== SOCKET_EVENTS.ROOM_SYNC_REQUEST) {
        if (!packet.sessionId || !Number.isSafeInteger(packet.revision) || !Number.isSafeInteger(packet.currentQuestionIndex)) return;
        if (session?.isHostInstance && type !== SOCKET_EVENTS.SUBMIT_ANSWER && type !== SOCKET_EVENTS.PLAYER_LEFT) return;
        if (!session && !packet.room) return;
        if (session && (session.status === 'ended' || packet.sessionId !== session.sessionId ||
          !Number.isInteger(packet.revision) || packet.revision! < session.revision && type !== SOCKET_EVENTS.SUBMIT_ANSWER)) return;
        if (packet.room && (packet.room.sessionId !== packet.sessionId || packet.room.revision !== packet.revision ||
          !Array.isArray(packet.room.players) || !Array.isArray(packet.room.quizId?.questions))) return;
        if (session && !packet.room && packet.currentQuestionIndex !== session.currentQuestionIndex &&
          type !== SOCKET_EVENTS.QUIZ_FINISHED) return;
      }
      if (type===SOCKET_EVENTS.ROOM_SYNC_REQUEST) {
        if (!session?.isHostInstance || (packet.sessionId && packet.sessionId!==session.sessionId)) return;
      } else if (!session?.isHostInstance) {
        if (packet.revision! < this.latest) return;
        if (type === SOCKET_EVENTS.QUIZ_FINISHED || type === SOCKET_EVENTS.LEADERBOARD_UPDATED ||
            type === SOCKET_EVENTS.QUESTION_ENDED) {
          const rows = 'leaderboard' in data ? data.leaderboard : null;
          if (!session || !Array.isArray(rows) || !rows.length || rows.length > session.players.length) return;
          const seen = new Set<string>();
          for (const [index, row] of rows.entries()) {
            if (!row || !session.players.some(p => p.playerId === row.playerId && p.nickname === row.nickname) ||
                seen.has(row.playerId) || row.rank !== index + 1 || !Number.isSafeInteger(row.score) ||
                row.score < 0 || row.score > session.quizId.questions.length * 1000 ||
                (index > 0 && rows[index - 1].score < row.score)) return;
            seen.add(row.playerId);
          }
        }
        if (packet.room) {
          const room=packet.room;
          if (!['waiting','live','paused','ended'].includes(room.status) ||
            !room.quizId.questions[room.currentQuestionIndex] || !Number.isFinite(room.questionStartedAt) ||
            !Number.isSafeInteger(room.secondsPerQuestion) || room.secondsPerQuestion<5 || room.secondsPerQuestion>300 ||
            !room.players.length || room.players.length > 10 ||
            !room.players.every(p => p && typeof p.playerId === 'string' && p.playerId && typeof p.nickname === 'string' &&
              Number.isSafeInteger(p.score) && p.score >= 0 && p.score <= room.quizId.questions.length * 1000) ||
            new Set(room.players.map(p => p.playerId)).size !== room.players.length) return;
          const timestamp = 'sentAt' in data && typeof data.sentAt==='number' ? data.sentAt : Date.now();
          const skew = Date.now()-timestamp;
          if (Math.abs(skew)>3000) {
            room.questionStartedAt+=skew;
            if (room.pausedAt!==undefined) room.pausedAt+=skew;
          }
        }
        if (packet.revision!>this.latest) this.recent.clear();
        this.latest=packet.revision!;
        if (type!==SOCKET_EVENTS.ROOM_SYNC_STATE && this.recent.has(type)) return;
        this.recent.add(type);
      }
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
    if (this.activeRoomCode !== code) return;
    const ch = this.ensureChannel(code);
    if (ch) {
      const session = this.session;
      const envelope = {
        sessionId: session?.sessionId, revision: session?.revision,
        currentQuestionIndex: session?.currentQuestionIndex, sentAt: Date.now(),
        ...data, roomCode: code, ...(data?.room ? { room: publicRoom(data.room) } : {}),
      };
      void ch.send({
        type: 'broadcast',
        event: 'kahoot-msg',
        payload: { type, data: envelope },
      }).then(result=>{
        if (this.channels.get(code)===ch && (result==='error'||result==='timed out')) this.dispatchLocal(SOCKET_EVENTS.QUIZ_ERROR);
      }).catch(() => { if(this.channels.get(code)===ch) this.dispatchLocal(SOCKET_EVENTS.QUIZ_ERROR); });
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
