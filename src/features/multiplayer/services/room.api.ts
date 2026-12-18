import * as Crypto from 'expo-crypto';
import type { QuestionSet } from '@/core/domain/models';
import type { RoomData, RoomPlayer } from '../domain/models';
import { usePapyrusStore } from '@/core/state/usePapyrusStore';
import { preferenceStorage, seedQuestionSets } from '@/composition/preferences';
import { useMultiplayerStore } from '../state/useMultiplayerStore';
import { socket, SOCKET_EVENTS } from './socket';

export const BACKEND_URL = 'supabase-realtime';
const KAHOOT_ROOM_STORAGE_PREFIX = 'papyrus.kahoot.room.';

export interface LiveKahootRoomState extends RoomData {
  sessionId: string;
  roundClosed?: boolean;
  acceptedIds?: string[];
  pausedAt?: number;
  revision: number;
  secondsPerQuestion: number;
  questionStartedAt: number;
  answersByPlayer: Record<string, { answer: number; elapsedSec: number }>;
  isHostInstance?: boolean;
}

export interface CreateKahootRoomOptions {
  questionSet?: QuestionSet | null;
  questionCount?: number;
  secondsPerQuestion?: number;
  maxPlayers?: number;
}

export const liveRooms = new Map<string, LiveKahootRoomState>();

function makeShortId(prefix: string): string {
  try {
    return `${prefix}-${Crypto.randomUUID().slice(0, 8)}`;
  } catch {
    return `${prefix}-${Math.random().toString(36).slice(2, 10)}`;
  }
}

export async function persistKahootRoomSnapshot(room: LiveKahootRoomState): Promise<void> {
  try {
    await preferenceStorage.setItem(
      `${KAHOOT_ROOM_STORAGE_PREFIX}${usePapyrusStore.getState().activeUserId}.${room.roomCode}`,
      JSON.stringify(room)
    );
  } catch {
    // Ignore storage quota errors
  }
}

async function loadPersistedKahootRoom(code: string): Promise<LiveKahootRoomState | null> {
  try {
    const raw = await preferenceStorage.getItem(`${KAHOOT_ROOM_STORAGE_PREFIX}${usePapyrusStore.getState().activeUserId}.${code}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as LiveKahootRoomState;
    if (parsed?.sessionId && parsed.roomCode === code && parsed.quizId?.questions?.length && Date.now() - parsed.questionStartedAt < 21600000) {
      return parsed;
    }
    return null;
  } catch {
    return null;
  }
}

function getMergedQuestionSetPool(): QuestionSet[] {
  const storeSets = usePapyrusStore.getState().questionSets;
  const seenIds = new Set(storeSets.map((s) => s.id));
  const seenTitles = new Set(storeSets.map((s) => s.title.trim().toLowerCase()));
  return [
    ...storeSets,
    ...seedQuestionSets.filter(
      (sd) => !seenIds.has(sd.id) && !seenTitles.has(sd.title.trim().toLowerCase())
    ),
  ];
}

let syncWired = false;
function wireRealtimeRoomSync() {
  if (syncWired) return;
  syncWired = true;

  socket.on(SOCKET_EVENTS.PLAYER_LEFT, ({roomCode, playerId}) => {
    if (typeof playerId === 'string') roomApi.kickPlayer(roomCode, playerId);
  });

  // Host responds to join / sync requests with authoritative room snapshot
  socket.on(
    SOCKET_EVENTS.ROOM_SYNC_REQUEST,
    (payload: { roomCode?: string; joinPlayer?: RoomPlayer }) => {
      const code = (payload?.roomCode || '').toUpperCase();
      const room = liveRooms.get(code);
      if (!room || !room.isHostInstance) return;

      if (payload?.joinPlayer) {
        if (typeof payload.joinPlayer.nickname !== 'string' || typeof payload.joinPlayer.playerId!=='string' ||
          !payload.joinPlayer.playerId || payload.joinPlayer.nickname.trim().length>40) return;
        const cap = room.maxPlayers ?? 10;
        const exists = room.players.some(
          (p) =>
            p.playerId === payload.joinPlayer!.playerId ||
            p.nickname.normalize('NFC').toLowerCase() === payload.joinPlayer!.nickname.trim().normalize('NFC').toLowerCase()
        );
        if (!exists && room.status === 'waiting' && room.players.length < cap && payload.joinPlayer.nickname.trim()) {
          room.revision++;
          room.players = [...room.players, { playerId: payload.joinPlayer.playerId, nickname: payload.joinPlayer.nickname.trim(), score: 0 }];
          void persistKahootRoomSnapshot(room);
        }
      }

      socket.broadcast(code, SOCKET_EVENTS.ROOM_SYNC_STATE, {
        room: { ...room, isHostInstance: false },
      });
      socket.broadcast(code, SOCKET_EVENTS.PARTICIPANTS_UPDATED, { players: room.players });
    }
  );

  // Players receive authoritative snapshot from Host
  socket.on(SOCKET_EVENTS.ROOM_SYNC_STATE, (payload: { room?: LiveKahootRoomState }) => {
    const incoming = payload?.room;
    if (!incoming?.roomCode) return;
    const code = incoming.roomCode.toUpperCase();
    const existing = liveRooms.get(code);
    if (existing?.isHostInstance || !incoming.sessionId || !Array.isArray(incoming.players)
      || (existing && (existing.sessionId !== incoming.sessionId || existing.revision > incoming.revision))) return;
    const synced: LiveKahootRoomState = { ...incoming, isHostInstance: false };
    liveRooms.set(code, synced);
    socket.bind(synced);
    useMultiplayerStore.getState().setCurrentRoom(synced);
    void persistKahootRoomSnapshot(synced);
    socket.dispatchLocal(SOCKET_EVENTS.PARTICIPANTS_UPDATED, { players: incoming.players });
  });
}

function generatePin(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let out = '';
  for (let i = 0; i < 6; i++) {
    out += chars[Math.floor(Math.random() * chars.length)];
  }
  return out;
}

let admissionPending = false;

function singleAdmission<Args extends unknown[], Result>(action: (...args: Args) => Promise<Result>) {
  return async (...args: Args): Promise<Result> => {
    if (admissionPending) throw new Error('Đang kết nối với phòng.');
    admissionPending = true;
    try {
      return await action(...args);
    } finally {
      admissionPending = false;
    }
  };
}

export const roomApi = {
  create: singleAdmission(async function create(
    quizId: string,
    hostName: string = 'Chủ phòng',
    options?: CreateKahootRoomOptions
  ): Promise<{ roomCode: string; room: RoomData }> {
    wireRealtimeRoomSync();
    const mergedPool = getMergedQuestionSetPool();
    const chosen = options?.questionSet ?? mergedPool.find(s => s.id === quizId);
    if (!chosen || chosen.id !== quizId || !chosen.questions.length || !quizId) throw new Error('Không tìm thấy bộ đề có thể thi đấu.');
    const requested = options?.questionCount ?? chosen.questions.length;
    const secs = options?.secondsPerQuestion ?? 20;
    const maxP = options?.maxPlayers ?? 6;
    if (![requested, secs, maxP].every(Number.isSafeInteger) || requested < 1 || secs < 5 || secs > 300 || maxP < 2 || maxP > 10) {
      throw new Error('Cấu hình phòng không hợp lệ.');
    }
    const mappedQuestions = chosen.questions.slice(0, requested).map(q => {
      const answers = q.options.map(o => o.trim());
      if (!q.content.trim() || answers.length < 2 || answers.length > 4 || answers.some(o => !o)
        || new Set(answers.map(o => o.normalize('NFC').toLowerCase())).size !== answers.length
        || !Number.isInteger(q.correctIndex) || !answers[q.correctIndex] || q.multiSelect
        || (q.questionType && !['true_false','multiple_choice'].includes(q.questionType))) {
        throw new Error('Hãy chọn bộ câu hỏi trắc nghiệm có một đáp án đúng.');
      }
      return { question: q.content.trim(), options: answers, correctAnswer: q.correctIndex,
        explanation: q.explanation, codeSnippet: q.codeSnippet };
    });
    let code = generatePin();
    for (let n = 0; n < 8 && liveRooms.has(code); n++) code = generatePin();
    if (liveRooms.has(code)) throw new Error('Chưa tạo được mã phòng. Hãy thử lại.');

    const cleanHost = hostName.trim() || 'Chủ phòng';
    const room: LiveKahootRoomState = {
      roomCode: code, sessionId: Crypto.randomUUID(), revision: 0,
      quizId: {
        id: chosen.id,
        title: chosen.title,
        description: chosen.subject || 'Đấu trường Kahoot Live',
        questions: mappedQuestions,
      },
      status: 'waiting',
      currentQuestionIndex: 0,
      secondsPerQuestion: secs,
      timeLimit: secs,
      maxPlayers: maxP,
      readTimeSec: 3,
      reactionsEnabled: true,
      questionStartedAt: Date.now(),
      answersByPlayer: {},
      isHostInstance: true,
      players: [
        {
          playerId: makeShortId('host'),
          nickname: cleanHost,
          score: 0,
          isHost: true,
        },
      ],
    };

    liveRooms.set(code, room);
    socket.ensureChannel(code);
    socket.bind(room);
    useMultiplayerStore.getState().setPlayerInfo(code, cleanHost, room.players[0]!.playerId);
    useMultiplayerStore.getState().setCurrentRoom(room);
    await persistKahootRoomSnapshot(room);
    if (liveRooms.get(code) !== room) throw new Error("Session changed");
    return { roomCode: code, room };
  }),

  updateConfig(
    roomCode: string,
    patch: {
      maxPlayers?: number;
      secondsPerQuestion?: number;
      readTimeSec?: 0 | 3 | 5 | 10;
      reactionsEnabled?: boolean;
    }
  ): RoomData | null {
    wireRealtimeRoomSync();
    const code = (roomCode || '').trim().toUpperCase();
    const room = liveRooms.get(code);
    if (!room?.isHostInstance || room.status !== 'waiting') return null;
    if (patch.maxPlayers!==undefined && (!Number.isInteger(patch.maxPlayers) || patch.maxPlayers<2 || patch.maxPlayers>10)) return null;
    if (patch.secondsPerQuestion!==undefined && (!Number.isInteger(patch.secondsPerQuestion) || patch.secondsPerQuestion<5 || patch.secondsPerQuestion>300)) return null;
    room.revision++;
    if (typeof patch.maxPlayers === 'number') {
      room.maxPlayers = Math.min(10, Math.max(2, room.players.length, patch.maxPlayers));
    }
    if (typeof patch.secondsPerQuestion === 'number') {
      room.secondsPerQuestion = Math.max(5, patch.secondsPerQuestion);
      room.timeLimit = room.secondsPerQuestion;
    }
    if (patch.readTimeSec !== undefined) {
      room.readTimeSec = patch.readTimeSec;
    }
    if (typeof patch.reactionsEnabled === 'boolean') {
      room.reactionsEnabled = patch.reactionsEnabled;
    }
    useMultiplayerStore.getState().setCurrentRoom({ ...room });
    void persistKahootRoomSnapshot(room);
    socket.broadcast(code, SOCKET_EVENTS.ROOM_SYNC_STATE, {
      room: { ...room, isHostInstance: false },
    });
    return { ...room };
  },

  kickPlayer(roomCode: string, playerId: string): RoomData | null {
    const code = (roomCode || '').trim().toUpperCase();
    const room = liveRooms.get(code);
    if (!room?.isHostInstance || room.status !== 'waiting') return null;
    if (!room.players.some(p => p.playerId === playerId && !p.isHost)) return null;
    room.revision++;
    room.players = room.players.filter((p) => p.playerId !== playerId);
    useMultiplayerStore.getState().setCurrentRoom({ ...room });
    void persistKahootRoomSnapshot(room);
    socket.broadcast(code, SOCKET_EVENTS.ROOM_SYNC_STATE, {
      room: { ...room, isHostInstance: false },
    });
    socket.broadcast(code, SOCKET_EVENTS.PARTICIPANTS_UPDATED, { players: room.players });
    return { ...room };
  },

  join: singleAdmission(async function join(roomCode: string, nickname: string): Promise<{ playerId: string; room: RoomData }> {
    wireRealtimeRoomSync();
    const code = roomCode.trim().toUpperCase();
    if (!/^[A-Z0-9]{6}$/.test(code) || !nickname.trim()) throw new Error('Invalid room or nickname');
    const owner=usePapyrusStore.getState().activeUserId;
    const playerId = makeShortId('p');
    const player: RoomPlayer = { playerId, nickname: nickname.trim() || 'Học giả', score: 0 };

    socket.ensureChannel(code);

    // A cached room alone is not proof of admission. Wait for this player's host snapshot.
    await new Promise<void>((resolve) => {
      const request = () => socket.broadcast(code, SOCKET_EVENTS.ROOM_SYNC_REQUEST,
        { roomCode: code, joinPlayer: player }, true);
      const finish = () => {
        clearTimeout(timeout);
        clearInterval(retry);
        socket.off(SOCKET_EVENTS.ROOM_SYNC_STATE, onSync);
        socket.off(SOCKET_EVENTS.DISCONNECT, finish);
        resolve();
      };
      const onSync = (event?: { room?: RoomData }) => {
        if (event?.room?.roomCode === code && Array.isArray(event.room.players) && event.room.players.some(p => p.playerId === playerId)) finish();
      };
      const timeout = setTimeout(finish, 4000);
      const retry = setInterval(request, 1250);
      socket.on(SOCKET_EVENTS.ROOM_SYNC_STATE, onSync);
      socket.on(SOCKET_EVENTS.DISCONNECT, finish);
      request();
    });

    const room = liveRooms.get(code);
    if (owner!==usePapyrusStore.getState().activeUserId) throw new Error('Session changed');
    if (!room || room.status === 'ended' || !room.players.some(p => p.playerId === playerId)) {
      if (!room?.isHostInstance) {
        socket.disconnectIfActive(code);
        liveRooms.delete(code);
        const state = useMultiplayerStore.getState();
        if (state.currentRoom?.roomCode === code) state.setCurrentRoom(null);
      }
      if (room?.status === 'ended' || room?.status === 'live' || room?.status === 'paused') throw new Error('Trận đã bắt đầu hoặc kết thúc.');
      if (room && room.players.length >= (room.maxPlayers ?? 10)) throw new Error('Phòng đã đầy.');
      if (room?.players.some(p=>p.nickname.toLowerCase() === player.nickname.toLowerCase())) throw new Error('Biệt danh đã được sử dụng.');
      throw new Error('Room did not confirm this player');
    }

    useMultiplayerStore.getState().setPlayerInfo(code, player.nickname, playerId);
    useMultiplayerStore.getState().setCurrentRoom(room);
    await persistKahootRoomSnapshot(room);
    if (liveRooms.get(code)!==room && useMultiplayerStore.getState().playerId!==playerId) throw new Error('Session changed');
    return { playerId, room };
  }),

  async get(roomCode: string): Promise<RoomData> {
    wireRealtimeRoomSync();
    const code = (roomCode || '').trim().toUpperCase();
    const found = liveRooms.get(code);
    if (found) return found;

    const scope = usePapyrusStore.getState().activeUserId;
    const persisted = await loadPersistedKahootRoom(code);
    if (scope !== usePapyrusStore.getState().activeUserId) throw new Error("Session changed");
    if (persisted?.status === 'ended') {
      liveRooms.set(code, persisted);
      useMultiplayerStore.getState().setCurrentRoom(persisted);
      return persisted;
    }

    // Request live state from remote Host over Supabase Realtime
    socket.ensureChannel(code);
    await new Promise<void>((resolve) => {
      let settled = false;
      const finish = () => {
        if (settled) return;
        settled = true;
        socket.off(SOCKET_EVENTS.ROOM_SYNC_STATE, onSync);
        socket.off(SOCKET_EVENTS.DISCONNECT, finish);
        resolve();
      };
      const onSync = (event?: { room?: RoomData }) => {
        if (event?.room?.roomCode.toUpperCase() === code) finish();
      };
      socket.on(SOCKET_EVENTS.ROOM_SYNC_STATE, onSync);
      socket.on(SOCKET_EVENTS.DISCONNECT, finish);
      socket.broadcast(code, SOCKET_EVENTS.ROOM_SYNC_REQUEST, { roomCode: code }, false);
      setTimeout(finish, 650);
    });

    const syncedAfterWait = liveRooms.get(code);
    if (syncedAfterWait) return syncedAfterWait;

    const storeCurrent = useMultiplayerStore.getState().currentRoom;
    if (storeCurrent && storeCurrent.roomCode.toUpperCase() === code) {
      return storeCurrent;
    }

    throw new Error('Room unavailable');
  },
};
