import type { alchemyGroups } from '@/features/study/domain/gameDeck';

export const metals = ['#58F2B9', '#69CDFF', '#FFBE5D'];
export const names = ['Ngọc bích', 'Lam tinh', 'Hoàng kim'];

function shuffle<T>(items: T[], random: () => number) {
  const result = [...items];
  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [result[i], result[j]] = [result[j]!, result[i]!];
  }
  return result;
}

export function brew(groups: ReturnType<typeof alchemyGroups>, offset: number, random = Math.random) {
  const triad = groups.length < 3 ? [] : [0, 1, 2].map((i) => groups[(offset + i) % groups.length]!);
  const target = triad.length ? Math.min(4, ...triad.map((group) => group.questions.length)) : 0;
  const deck = shuffle(
    triad.flatMap((group, bucket) =>
      shuffle(group.questions, random)
        .slice(0, target)
        .map((q) => ({
          bucket,
          statement: q.content,
          hint: q.options[q.correctIndex]?.trim(),
        })),
    ),
    random,
  );
  return { triad, deck, target, offset };
}

export function brewScore(combo: number, hint: boolean) {
  return 120 + Math.min(5, combo + 1) * 30 - (hint ? 60 : 0);
}

export function mastered(fills: number[], target: number, hp: number) {
  return hp > 0 && fills.every((n) => n > 0) && fills.reduce((a, b) => a + b, 0) >= target * 2;
}
