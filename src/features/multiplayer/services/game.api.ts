import type { CurrentQuestionData, LeaderboardPlayer } from '../domain/models';
import { calculateSpeedPoints } from '../domain/shapes';
import { useMultiplayerStore } from '../state/useMultiplayerStore';
import { liveRooms, persistKahootRoomSnapshot, roomApi, type LiveKahootRoomState } from './room.api';
import { socket, SOCKET_EVENTS } from './socket';

export const BACKEND_URL = 'supabase-realtime';

const activeTimers = new Map<string, ReturnType<typeof setTimeout>>();

function clearRoomTimer(code: string) {
  const t = activeTimers.get(code);
  if (t) {
    clearTimeout(t);
    activeTimers.delete(code);
  }
}

function buildLeaderboard(code: string): LeaderboardPlayer[] {
  const room = liveRooms.get(code);
  if (!room) return [];
  return [...room.players]
    .sort((a, b) => b.score - a.score || a.playerId.localeCompare(b.playerId, 'en'))
    .map((p, idx) => ({
      playerId: p.playerId,
      nickname: p.nickname,
      score: p.score,
      rank: idx + 1,
    }));
}

function scheduleRoundClose(code: string) {
  clearRoomTimer(code);
  const room = liveRooms.get(code);
  if (!room || !room.isHostInstance) return;

  const timer = setTimeout(() => {
    closeCurrentRound(code);
  }, Math.max(0, room.questionStartedAt + room.secondsPerQuestion * 1000 - Date.now()));
  activeTimers.set(code, timer);
}

function closeCurrentRound(code: string) {
  clearRoomTimer(code);
  const room = liveRooms.get(code);
  if (!room?.isHostInstance || room.roundClosed || room.status !== 'live') return;
  room.roundClosed = true;
  room.revision++;
  const q = room.quizId.questions?.[room.currentQuestionIndex];
  if (!q) return;

  const lb = buildLeaderboard(code);
  useMultiplayerStore.getState().setLeaderboard(lb);
  void persistKahootRoomSnapshot(room);

  socket.broadcast(code, SOCKET_EVENTS.QUESTION_ENDED, {
    roundIndex: room.currentQuestionIndex,
    correctAnswer: q.correctAnswer ?? 0,
    explanation: q.explanation,
    leaderboard: lb,
    gains: Object.fromEntries(Object.entries(room.answersByPlayer).map(([id, result]) =>
      [id, calculateSpeedPoints(result.answer === q.correctAnswer, result.elapsedSec, room.secondsPerQuestion)])),
  });
  socket.broadcast(code, SOCKET_EVENTS.LEADERBOARD_UPDATED, { leaderboard: lb });

  const { autoAdvance, autoAdvanceDelaySec } = useMultiplayerStore.getState();
  const delayMs = (autoAdvance ? autoAdvanceDelaySec : 5) * 1000;
  const nextIdx = room.currentQuestionIndex + 1;
  const total = room.quizId.questions?.length ?? 0;

  const advanceTimer = setTimeout(() => {
    activeTimers.delete(code);
    if (room !== liveRooms.get(code) || room.status !== 'live') return;
    room.revision++;
    if (nextIdx >= total) {
      room.status = 'ended';
      const finalLb = buildLeaderboard(code);
      useMultiplayerStore.getState().setFinalResults(finalLb);
      void persistKahootRoomSnapshot(room);
      socket.broadcast(code, SOCKET_EVENTS.QUIZ_FINISHED, { leaderboard: finalLb });
    } else {
      room.roundClosed = false;
      room.currentQuestionIndex = nextIdx;
      useMultiplayerStore.getState().setCurrentRoom({...room});
      room.questionStartedAt = Date.now();
      room.answersByPlayer = {};
      void persistKahootRoomSnapshot(room);
      socket.broadcast(code, SOCKET_EVENTS.ROOM_SYNC_STATE, {
        room: { ...room, isHostInstance: false },
      });
      socket.broadcast(code, SOCKET_EVENTS.NEXT_QUESTION, {
        index: nextIdx,
        room: { ...room, isHostInstance: false },
      });
      scheduleRoundClose(code);
    }
  }, delayMs);
  activeTimers.set(code, advanceTimer);
}

// Listen for remote player answers + incoming room state on all instances
let answerListenerWired = false;
function ensureHostAnswerListener() {
  if (answerListenerWired) return;
  answerListenerWired = true;

  socket.on(SOCKET_EVENTS.QUIZ_FINISHED, ({leaderboard,roomCode})=>{
    const room=liveRooms.get(roomCode);
    if (!room || room.isHostInstance || !Array.isArray(leaderboard)) return;
    room.status='ended';
    room.players=leaderboard;
    useMultiplayerStore.getState().setCurrentRoom({...room});
    useMultiplayerStore.getState().setFinalResults(leaderboard);
    void persistKahootRoomSnapshot(room);
  });
  socket.on(
    SOCKET_EVENTS.QUIZ_STARTED,
    (payload?: { roomCode?: string; room?: LiveKahootRoomState }) => {
      const incoming = payload?.room;
      if (!incoming?.roomCode) return;
      const code = incoming.roomCode.toUpperCase();
      const existing = liveRooms.get(code);
      if (existing?.isHostInstance || (existing && (existing.sessionId !== incoming.sessionId || existing.revision > incoming.revision))) return;
      const synced: LiveKahootRoomState = { ...incoming, isHostInstance: false };
      liveRooms.set(code, synced);
      socket.bind(synced);
      useMultiplayerStore.getState().setCurrentRoom(synced);
    }
  );

  socket.on(
    SOCKET_EVENTS.NEXT_QUESTION,
    (payload?: { index?: number; room?: LiveKahootRoomState }) => {
      const incoming = payload?.room;
      if (!incoming?.roomCode) return;
      const code = incoming.roomCode.toUpperCase();
      const existing = liveRooms.get(code);
      if (existing?.isHostInstance || (existing && (existing.sessionId !== incoming.sessionId || existing.revision > incoming.revision))) return;
      const synced: LiveKahootRoomState = { ...incoming, isHostInstance: false };
      liveRooms.set(code, synced);
      socket.bind(synced);
      useMultiplayerStore.getState().setCurrentRoom(synced);
    }
  );

  socket.on(
    SOCKET_EVENTS.SUBMIT_ANSWER,
    (payload: { roomCode?: string; answer?: number; playerId?: string; sessionId?: string; index?: number }) => {
      const code = (payload?.roomCode || '').toUpperCase();
      const room = liveRooms.get(code);
      if (!room || !room.isHostInstance || typeof payload?.answer !== 'number') return;

      const id = payload.playerId;
      if (!id || room.roundClosed || room.sessionId !== payload.sessionId || payload.index !== room.currentQuestionIndex) return;
      const options = room.quizId.questions[room.currentQuestionIndex]?.options;
      if (room.status !== 'live' ||
          !options || !Number.isInteger(payload.answer) || payload.answer < 0 || payload.answer >= options.length ||
          !room.players.some(p => p.playerId === id) || room.answersByPlayer[id] ||
          Date.now() - room.questionStartedAt >= room.secondsPerQuestion * 1000) return;
      const elapsedSec = Math.max(0.2, (Date.now() - room.questionStartedAt) / 1000);
      room.answersByPlayer[id] = { answer: payload.answer, elapsedSec };

      const q = room.quizId.questions?.[room.currentQuestionIndex];
      const isRight = q ? payload.answer === (q.correctAnswer ?? 0) : false;
      const pts = calculateSpeedPoints(isRight, elapsedSec, room.secondsPerQuestion);

      room.players = room.players.map(p => p.playerId === id ? { ...p, score: p.score + pts } : p);

      room.revision++;
      void persistKahootRoomSnapshot(room);
      socket.broadcast(code, SOCKET_EVENTS.ANSWER_ACCEPTED, {
        playerId: id, sessionId: room.sessionId, index: room.currentQuestionIndex,
      });
      const expectedPlayers = Math.max(1, room.players.length);
      if (Object.keys(room.answersByPlayer).length >= expectedPlayers) {
        closeCurrentRound(code);
      }
    }
  );
}

export const gameApi = {
  resetSession() {
    activeTimers.forEach(clearTimeout);
    activeTimers.clear();
    liveRooms.clear();
    socket.disconnect();
    useMultiplayerStore.getState().reset();
  },
  async getCurrentQuestion(roomCode: string): Promise<CurrentQuestionData> {
    ensureHostAnswerListener();
    const code = (roomCode || '').trim().toUpperCase();
    let room = liveRooms.get(code);
    if (!room) {
      const loaded = await roomApi.get(code);
      room = liveRooms.get(code) ?? ({
        ...loaded,
        secondsPerQuestion: loaded.timeLimit ?? 20,
        questionStartedAt: Date.now(),
        answersByPlayer: {},
      } as LiveKahootRoomState);
    }
    const questions = room?.quizId.questions ?? [];
    const idx = Math.min(Math.max(0, room?.currentQuestionIndex ?? 0), Math.max(0, questions.length - 1));
    const item = questions[idx];

    if (room && item) {
      const secLimit = room.secondsPerQuestion || room.timeLimit || 20;
      const elapsed = Math.floor(((room.pausedAt ?? Date.now()) - (room.questionStartedAt || Date.now())) / 1000);
      return {
        index: idx,
        totalQuestions: questions.length,
        question: item.question,
        options: item.options,
        confirmed: room.acceptedIds?.includes(useMultiplayerStore.getState().playerId) ||
          !!room.answersByPlayer[useMultiplayerStore.getState().playerId],
        deadline: room.questionStartedAt + secLimit * 1000,
        paused: room.status === 'paused',
        submittedAnswer: room.answersByPlayer[useMultiplayerStore.getState().playerId]?.answer,
        remainingTime: room.roundClosed ? 0 : Math.max(0, Math.min(secLimit, secLimit - Math.max(0, elapsed))),
        explanation: item.explanation,
        codeSnippet: item.codeSnippet,
      };
    }

    throw new Error('Waiting for a live question');
  },

  submitAnswer(roomCode: string, answer: number) {
    ensureHostAnswerListener();
    const code = roomCode.trim().toUpperCase();
    const { playerId } = useMultiplayerStore.getState();
    const room = liveRooms.get(code);
    if (!room || (!room.isHostInstance && !socket.connected) || Date.now() >= room.questionStartedAt + room.secondsPerQuestion * 1000 || !playerId || room.status !== 'live' || room.roundClosed) return;
    socket.broadcast(code, SOCKET_EVENTS.SUBMIT_ANSWER, {
      roomCode: code, answer, playerId, sessionId: room.sessionId, index: room.currentQuestionIndex,
    });
  },

  startQuiz(roomCode: string) {
    ensureHostAnswerListener();
    const code = roomCode.trim().toUpperCase();
    const room = liveRooms.get(code);
    if (!room?.isHostInstance || room.status !== 'waiting') return;
    {
      room.revision++;
      room.status = 'live';
      room.currentQuestionIndex = 0;
      room.players = room.players.map(player => ({ ...player, score: 0 }));
      useMultiplayerStore.getState().setLeaderboard([]);
      useMultiplayerStore.getState().setFinalResults([]);
      room.questionStartedAt = Date.now();
      room.answersByPlayer = {};
      useMultiplayerStore.getState().setCurrentRoom({ ...room });
      void persistKahootRoomSnapshot(room);
      socket.broadcast(code, SOCKET_EVENTS.ROOM_SYNC_STATE, {
        room: { ...room, isHostInstance: false },
      });
      socket.broadcast(
        code,
        SOCKET_EVENTS.QUIZ_STARTED,
        { roomCode: code, room: { ...room, isHostInstance: false } },
        true
      );
    }
    scheduleRoundClose(code);
  },

  pauseQuiz(roomCode: string) {
    const code = roomCode.trim().toUpperCase();
    const room = liveRooms.get(code);
    if (!room?.isHostInstance || room.status !== 'live' || room.roundClosed) return;
    const now = Date.now();
    if (now >= room.questionStartedAt + room.secondsPerQuestion * 1000) return;
    clearRoomTimer(code);
    room.pausedAt = now;
    room.status = 'paused';
    room.revision++;
    void persistKahootRoomSnapshot(room);
    socket.broadcast(code, SOCKET_EVENTS.ROOM_SYNC_STATE, { room: { ...room, isHostInstance: false } });
    socket.broadcast(code, SOCKET_EVENTS.QUIZ_PAUSED, { roomCode: code });
  },

  resumeQuiz(roomCode: string) {
    const code = roomCode.trim().toUpperCase();
    const room = liveRooms.get(code);
    if (!room?.isHostInstance || room.status !== 'paused' || room.pausedAt === undefined) return;
    const now = Date.now();
    room.questionStartedAt += now - room.pausedAt;
    room.pausedAt = undefined;
    room.status = 'live';
    room.revision++;
    void persistKahootRoomSnapshot(room);
    const remainingTime = Math.max(0, room.secondsPerQuestion - Math.floor((now - room.questionStartedAt) / 1000));
    socket.broadcast(code, SOCKET_EVENTS.ROOM_SYNC_STATE, { room: { ...room, isHostInstance: false } });
    socket.broadcast(code, SOCKET_EVENTS.QUIZ_RESUMED, { roomCode: code, remainingTime });
    scheduleRoundClose(code);
  },

  endQuiz(roomCode: string) {
    const code = roomCode.trim().toUpperCase();
    const room = liveRooms.get(code);
    if (!room?.isHostInstance || room.status === 'ended') return;
    clearRoomTimer(code);
    room.revision++;
    const finalLb = buildLeaderboard(code);
    useMultiplayerStore.getState().setFinalResults(finalLb);
    if (room) {
      room.status = 'ended';
      void persistKahootRoomSnapshot(room);
    }
    socket.broadcast(code, SOCKET_EVENTS.QUIZ_FINISHED, { leaderboard: finalLb }, true);
  },
};
