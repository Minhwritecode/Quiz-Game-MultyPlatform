import type { QuestionSet } from '@/core/domain/models';
import { brew, brewScore, mastered } from './recipe';

test('the shortest subject determines the balanced draw and later questions are eligible', () => {
  const groups = [8, 3, 5, 2].map(
    (length, i) =>
      ({
        subject: String(i),
        questions: Array.from({ length }, (_, n) => ({
          content: String(n),
          options: ['a'],
          correctIndex: 0,
        })),
      }) as QuestionSet,
  );
  const round = brew(groups, 0, () => 0);
  expect(round.target).toBe(3);
  expect(round.deck).toHaveLength(9);
  for (const i of [0, 1, 2]) expect(round.deck.filter((q) => q.bucket === i)).toHaveLength(3);
  expect(round.deck.some((q) => q.statement === '3')).toBe(true);
  expect(groups[0]?.questions[0]?.content).toBe('0');
  expect(brew(groups, 2).target).toBe(2);
  expect(brew(groups.slice(1, 3), 0).deck).toHaveLength(0);
});

test('mastery requires survival, all three vessels and two thirds accuracy', () => {
  expect(mastered([4, 4, 0], 4, 5)).toBe(false);
  expect(mastered([4, 2, 1], 4, 5)).toBe(false);
  expect(mastered([4, 3, 1], 4, 0)).toBe(false);
  expect(mastered([4, 3, 1], 4, 1)).toBe(true);
  expect(brewScore(3, true)).toBe(brewScore(3, false) - 60);
  expect(brewScore(12, false)).toBe(brewScore(4, false));
});
