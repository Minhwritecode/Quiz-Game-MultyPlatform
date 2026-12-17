import { useMultiplayerStore } from '../state/useMultiplayerStore';
import { socket, SOCKET_EVENTS } from './socket';
import { usePapyrusStore } from '@/core/state/usePapyrusStore';
import { seedQuestionSets } from '@/composition/preferences';
import { gameApi } from './game.api';
import { liveRooms, roomApi } from './room.api';

jest.mock('expo-crypto', () => ({ randomUUID: jest.requireActual('node:crypto').randomUUID }));
jest.mock('@/composition/platform', () => ({
  createRealtimeKahootChannel: jest.fn(() => null),
  removeRealtimeKahootChannel: jest.fn(),
}));

describe('Kahoot Live Room Creation & Study Set Data Sync', () => {
  beforeEach(() => {
    usePapyrusStore.setState({ questionSets: [] });
  });

  it('opens any seed academic set even when user also has custom question sets in store', async () => {
    usePapyrusStore.setState({
      questionSets: [
        {
          id: 'custom-user-set-1',
          title: 'Bộ đề riêng của tôi',
          subject: 'CNTT',
          updatedAt: '2026-11-26T10:00:00.000Z',
          syncStatus: 'pending',
          questions: [
            {
              id: 'cq-1',
              content: 'Câu hỏi riêng 1?',
              options: ['A', 'B', 'C', 'D'],
              correctIndex: 1,
              explanation: 'Giải thích câu riêng 1',
              position: 0,
            },
          ],
        },
      ],
    });

    const targetSeed = seedQuestionSets.find((s) => s.id !== 'custom-user-set-1')!;
    const created = await roomApi.create(targetSeed.id, 'Michael', {
      questionSet: targetSeed,
      questionCount: 5,
      secondsPerQuestion: 30,
      maxPlayers: 8,
    });

    expect(created.roomCode).toHaveLength(6);
    expect(created.room.quizId.title).toBe(targetSeed.title);
    expect(created.room.quizId.questions.length).toBe(
      Math.min(5, targetSeed.questions.length)
    );
    expect(created.room.maxPlayers).toBe(8);
    expect(created.room.timeLimit).toBe(30);

    // Host updates time per question and max players in lobby -> synced into live question
    const updated = roomApi.updateConfig(created.roomCode, {
      secondsPerQuestion: 45,
      maxPlayers: 10,
      readTimeSec: 5,
    });
    expect(updated?.maxPlayers).toBe(10);
    expect(updated?.timeLimit).toBe(45);
    expect(updated?.readTimeSec).toBe(5);

    gameApi.startQuiz(created.roomCode);
    const currentQ = await gameApi.getCurrentQuestion(created.roomCode);
    expect(currentQ.index).toBe(0);
    expect(currentQ.totalQuestions).toBe(Math.min(5, targetSeed.questions.length));
    expect(currentQ.question).toBe(targetSeed.questions[0]!.content);
    expect(currentQ.remainingTime).toBeGreaterThanOrEqual(40);
    gameApi.endQuiz(created.roomCode);
  });
});

describe('room isolation', () => {
  it('clears stale results, deduplicates scores and resets on replay', () => {
    const store = useMultiplayerStore;
    const player = { playerId: 'one', score: 2, nickname: 'Minh' };
    store.getState().setLeaderboard([player,player]);
    expect(store.getState().leaderboard).toEqual([player]);
    store.getState().setFinalResults([player]);
    store.getState().setPlayerInfo('NEW123','User');
    expect(store.getState().leaderboard).toEqual([]);
    expect(store.getState().finalResults).toEqual([]);
    store.getState().reset();
    expect(store.getState().roomCode).toBe('');
  });

  it('does not dispatch twice and removes a disconnected listener', () => {
    const callback = jest.fn();
    socket.on(SOCKET_EVENTS.DISCONNECT,callback).on(SOCKET_EVENTS.DISCONNECT,callback);
    socket.disconnect();
    expect(socket.connected).toBe(false);
    socket.off(SOCKET_EVENTS.DISCONNECT,callback);
    socket.disconnect();
    expect(callback).toHaveBeenCalledTimes(1);
    socket.connect();
  });

  it('does not invent a host for an unknown PIN', async () => {
    jest.useFakeTimers();
    try {
      const pending = expect(roomApi.join('NOTPIN','Lan')).rejects.toThrow('confirm');
      await jest.advanceTimersByTimeAsync(4100);
      await pending;
    } finally { jest.useRealTimers(); }
  });
});

describe('host authority', () => {
  beforeEach(() => { jest.useFakeTimers(); });
  afterEach(() => { jest.clearAllTimers(); jest.useRealTimers(); socket.disconnect(); liveRooms.clear(); });

  it('rejects invalid quiz and configuration', async () => {
    await expect(roomApi.create('missing', 'Host')).rejects.toThrow();
    await expect(roomApi.create(seedQuestionSets[0]!.id, 'Host', {secondsPerQuestion: -1})).rejects.toThrow();
  });

  it('keeps admission unique, caps players and restricts host controls', async () => {
    const {roomCode} = await roomApi.create(seedQuestionSets[0]!.id, 'Host', {maxPlayers: 3});
    const room = liveRooms.get(roomCode)!;
    for (const [playerId,nickname] of [['1','Lan'],['1','Other'],['2','lan'],['3','Mai'],['4','Hung']]) {
      socket.dispatchLocal(SOCKET_EVENTS.ROOM_SYNC_REQUEST, {roomCode, joinPlayer:{playerId,nickname,score:900}});
    }
    expect(room.players.map(p=>p.nickname)).toEqual(['Host','Lan','Mai']);
    expect(room.players[1]?.score).toBe(0);
    room.isHostInstance = false;
    gameApi.startQuiz(roomCode);
    expect(room.status).toBe('waiting');
    expect(roomApi.kickPlayer(roomCode,'1')).toBeNull();
  });

  it('freezes a 45s deadline, scores once and rejects stale events', async () => {
    const {roomCode} = await roomApi.create(seedQuestionSets[0]!.id, 'Host', {secondsPerQuestion:45});
    const room = liveRooms.get(roomCode)!;
    room.players.push({playerId:'other',nickname:'Lan',score:0});
    gameApi.startQuiz(roomCode);
    jest.advanceTimersByTime(9000);
    gameApi.startQuiz(roomCode);
    gameApi.pauseQuiz(roomCode);
    jest.advanceTimersByTime(60000);
    gameApi.submitAnswer(roomCode,0);
    expect(room.answersByPlayer).toEqual({});
    gameApi.resumeQuiz(roomCode);
    expect((await gameApi.getCurrentQuestion(roomCode)).remainingTime).toBe(36);
    const answer = room.quizId.questions[0]!.correctAnswer!;
    const packet = {roomCode,playerId:'other',sessionId:room.sessionId,index:0,answer};
    for (const change of [{roomCode:'0000000'},{index:1},{sessionId:'old'},{playerId:'unknown'},{answer:-1},{answer:99}]) {
      socket.dispatchLocal(SOCKET_EVENTS.SUBMIT_ANSWER,{...packet,...change});
    }
    expect(room.answersByPlayer).toEqual({});
    gameApi.submitAnswer(roomCode,answer);
    const score = room.players[0]!.score;
    expect(score).toBeGreaterThan(0);
    gameApi.submitAnswer(roomCode,answer);
    expect(room.players[0]!.score).toBe(score);
    jest.advanceTimersByTime(36000);
    socket.dispatchLocal(SOCKET_EVENTS.SUBMIT_ANSWER,packet);
    expect(room.players[1]?.score).toBe(0);
    gameApi.endQuiz(roomCode);
    jest.advanceTimersByTime(60000);
    expect(room.currentQuestionIndex).toBe(0);
    expect(room.status).toBe('ended');
  });
});

it('settles a battle only once for its owner', () => {
  usePapyrusStore.setState({ activeUserId:'lan', gamesPlayed:0 });
  const record = usePapyrusStore.getState().recordGameResult;
  for (const owner of ['other','lan','lan']) record(300,true,undefined,{owner,id:'battle-1'});
  record(Number.NaN,true);
  expect(usePapyrusStore.getState().gamesPlayed).toBe(1);
});
