import { battleHp, battleSchema, battleWinner } from './battle';

const host = '11111111-1111-4111-8111-111111111111';
const guest = '22222222-2222-4222-8222-222222222222';
const player = { userId: host, name: 'Host', ready: true, connected: true, score: 1200 };
const snapshot = {
  id: '33333333-3333-4333-8333-333333333333', code: 'ABCDEF', hostId: host,
  phase: 'finished', serverTime: '2026-12-19T00:00:00Z', answered: true, question: null,
  mode: 'survival', winnerId: guest,
  players: [{ ...player, hp: 0, damage: 45, critical: true }, { ...player, userId: guest, hp: 9, score: 0 }],
};

it('uses the server HP, critical and winner even if the eliminated player scored more', () => {
  const battle = battleSchema.parse(snapshot);
  expect(battleHp(battle.players[0]!)).toBe(0);
  expect(battle.players[0]).toMatchObject({ damage: 45, critical: true });
  expect(battleWinner(battle)).toBe(guest);
  expect(battleWinner({ ...battle, phase: 'question_open' })).toBeUndefined();
  expect(battleWinner({ ...battle, winnerId: null })).toBeNull();
});

it('supports legacy rooms and rejects invalid health', () => {
  const legacy = battleSchema.parse({ ...snapshot, mode: undefined, players: [{ ...player, lives: 2 }] });
  expect(battleWinner(legacy)).toBe(host);
  expect(battleHp(legacy.players[0]!)).toBe(67);
  for (const hp of [-1, 101, 1.5]) {
    expect(battleSchema.safeParse({ ...snapshot, players: [{ ...player, hp }] }).success).toBe(false);
  }
});
