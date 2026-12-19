import { z } from 'zod';

export const battleSchema = z.object({
  id: z.string().uuid(),
  code: z.string(),
  winnerId: z.string().uuid().nullable().optional(),
  hostId: z.string().uuid(),
  mode: z.enum(['speed', 'survival']).optional().default('speed'),
  maxPlayers: z.number().optional().default(4),
  phase: z.enum(['waiting', 'countdown', 'question_open', 'question_result', 'finished']),
  serverTime: z.string(),
  answered: z.boolean(),
  players: z.array(
    z.object({
      userId: z.string(),
      name: z.string(),
      score: z.number(),
      hp: z.number().int().min(0).max(100).optional(),
      damage: z.number().int().min(0).max(100).optional(),
      critical: z.boolean().optional(),
      lives: z.number().optional().default(3),
      ready: z.boolean(),
      connected: z.boolean(),
      forfeited: z.boolean().optional().default(false),
      connectionState: z.enum(['connected', 'reconnecting', 'forfeited']).optional(),
    })
  ),
  question: z
    .object({
      position: z.number(),
      closesAt: z.string(),
      content: z.string(),
      options: z.array(z.string()),
      correctIndex: z.number().optional(),
      explanation: z.string().optional(),
      codeSnippet: z.string().optional(),
    })
    .nullable(),
});
export type Battle = z.infer<typeof battleSchema>;

export function battleHp(player: Battle['players'][number]) {
  return player.hp ?? Math.round(player.lives * 100 / 3);
}

export function battleWinner(battle: Battle) {
  if (battle.phase !== 'finished') return undefined;
  if (battle.mode === 'survival' && battle.winnerId !== undefined) return battle.winnerId;
  return battle.players[0]?.userId;
}
