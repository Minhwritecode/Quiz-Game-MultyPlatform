import {seedQuestionSets} from '@/composition/preferences';

type Endpoint = {
  code:string;
  deliver:(event:string,data:unknown)=>void;
  status:(online:boolean)=>void;
  online:boolean;
};
const mockNetwork = new Set<Endpoint>();
const mockPackets:{type:string;data:Record<string,unknown>}[]=[];
jest.mock('expo-crypto',()=>({randomUUID:jest.requireActual('node:crypto').randomUUID}));
jest.mock('@/composition/platform',()=>({
  createRealtimeKahootChannel(code:string,deliver:Endpoint['deliver'],status:Endpoint['status']){
    const channel={code,deliver,status,online:true,send:async({payload}:{payload:typeof mockPackets[number]})=>{
      mockPackets.push(payload);
      if(channel.online) for(const peer of mockNetwork){
        if(peer!==channel && peer.code===code && peer.online) peer.deliver(payload.type,JSON.parse(JSON.stringify(payload.data)));
      }
      return 'ok';
    }};
    mockNetwork.add(channel);
    queueMicrotask(()=>status(true));
    return channel;
  },
  removeRealtimeKahootChannel(channel:Endpoint){mockNetwork.delete(channel);},
}));

function device(){
  let services!: typeof import('./room.api') & typeof import('./game.api') & typeof import('./socket') &
    typeof import('../state/useMultiplayerStore');
  jest.isolateModules(()=>{
    services={...jest.requireActual('./room.api'),...jest.requireActual('./game.api'),
      ...jest.requireActual('./socket'),...jest.requireActual('../state/useMultiplayerStore')};
  });
  return services;
}

it('runs a two-client match, drops a round, resyncs, rejects stale packets and resets on replay', async()=>{
  jest.useFakeTimers({doNotFake:['queueMicrotask']});
  const a=device(), b=device();
  try {
    const quiz=seedQuestionSets.find(s=>s.questions.length>=2)!;
    const options={questionSet:quiz,questionCount:2,secondsPerQuestion:45};
    const {roomCode:code}=await a.roomApi.create(quiz.id,'A',options);
    const {playerId}=await b.roomApi.join(code,'B');
    const room=a.liveRooms.get(code)!;
    const session=room.sessionId;
    expect(room.players).toHaveLength(2);
    expect(b.liveRooms.get(code)?.quizId.questions[0]?.options).toEqual([]);
    a.gameApi.startQuiz(code);
    expect((await b.gameApi.getCurrentQuestion(code)).index).toBe(0);
    expect(b.liveRooms.get(code)?.quizId.questions[0]?.correctAnswer).toBeUndefined();
    expect(b.liveRooms.get(code)?.quizId.questions[1]?.question).toBe('');
    const correct=room.quizId.questions[0]!.correctAnswer!;
    const ack=jest.fn();
    b.socket.on(b.SOCKET_EVENTS.ANSWER_ACCEPTED,ack);
    b.gameApi.submitAnswer(code,correct);
    b.gameApi.submitAnswer(code,correct);
    expect(ack).toHaveBeenCalledTimes(1);
    const score=room.players.find(p=>p.playerId===playerId)!.score;
    expect(score).toBeGreaterThan(0);
    const old=[...mockNetwork][1]!;
    old.online=false;
    old.status(false);
    expect(b.socket.connected).toBe(false);
    a.gameApi.submitAnswer(code,correct);
    await jest.advanceTimersByTimeAsync(1200);
    expect(b.socket.connected).toBe(true);
    expect((await b.gameApi.getCurrentQuestion(code)).confirmed).toBe(true);
    expect(room.players).toHaveLength(2);
    b.socket.disconnect();
    jest.advanceTimersByTime(10000);
    expect(room.currentQuestionIndex).toBe(1);
    b.socket.ensureChannel(code);
    await Promise.resolve();
    const current=await b.gameApi.getCurrentQuestion(code);
    expect(current.index).toBe(1);
    expect(current.remainingTime).toBeLessThan(45);
    expect(current.confirmed).toBe(false);
    const stale=mockPackets.find(p=>p.type==='quiz-started')!;
    const peer=[...mockNetwork][1]!;
    peer.deliver(stale.type,stale.data);
    for (const leaderboard of [[], [{playerId:'unknown',nickname:'B',score:123,rank:1}],
      [{playerId,nickname:'B',score:Infinity,rank:1}]]) {
      peer.deliver('quiz-finished', {roomCode:code,sessionId:session,revision:999,currentQuestionIndex:1,leaderboard});
      expect(b.useMultiplayerStore.getState().finalResults).toEqual([]);
      expect(b.liveRooms.get(code)?.status).toBe('live');
    }
    old.status(false);
    expect(b.socket.connected).toBe(true);
    expect(b.liveRooms.get(code)?.currentQuestionIndex).toBe(1);
    a.gameApi.endQuiz(code);
    expect(b.useMultiplayerStore.getState().finalResults).toEqual(a.useMultiplayerStore.getState().finalResults);
    expect(b.useMultiplayerStore.getState().finalResults.find(p=>p.playerId===playerId)?.score).toBe(score);
    a.gameApi.resetSession();
    b.gameApi.resetSession();
    expect(mockNetwork.size).toBe(0);
    expect(jest.getTimerCount()).toBe(0);
    const replay=await a.roomApi.create(quiz.id,'A',options);
    expect(a.liveRooms.get(replay.roomCode)?.sessionId).not.toBe(session);
    expect(replay.room.players.map(p=>p.score)).toEqual([0]);
    expect(a.useMultiplayerStore.getState().finalResults).toEqual([]);
  } finally {
    a.gameApi.resetSession(); b.gameApi.resetSession(); jest.useRealTimers();
  }
});

it('rejects concurrent admission and releases a missing host channel after timeout', async () => {
  jest.useFakeTimers({doNotFake:['queueMicrotask']});
  const client = device();
  try {
    const first = client.roomApi.join('ABCDEF','Alice');
    await expect(client.roomApi.join('ABCDEF','Alice')).rejects.toThrow();
    expect(mockNetwork.size).toBe(1);
    jest.advanceTimersByTime(4001);
    await expect(first).rejects.toThrow('confirm');
    expect(mockNetwork.size).toBe(0);
    expect(client.liveRooms.size).toBe(0);
    await expect(client.roomApi.join('bad','Alice')).rejects.toThrow('Invalid');
  } finally {
    client.gameApi.resetSession();
    jest.useRealTimers();
  }
});
