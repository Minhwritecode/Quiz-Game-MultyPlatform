import { restoreSeedOptionOrder, seedQuestionSets } from './seed';
import type { StudyProgress } from '../domain/models';

const set = seedQuestionSets.find(item => item.id === 'set-software-architecture')!;

it('distributes correct answers and preserves the selected answer in an older draft', () => {
  expect(new Set(set.questions.map(q => q.correctIndex))).toEqual(new Set([0, 1, 2, 3]));
  const first = set.questions[0]!;
  expect(first.options[first.correctIndex]).toContain('Abstractions');
  const old: StudyProgress = {
    questionSetId: set.id, currentIndex: 0, selectedIndex: 0, revealed: true,
    startedAt: '', updatedAt: '',
    answers: [{ questionId: first.id, chosenIndex: 0, isCorrect: true, timeMs: 50 }],
  };
  const resumed = restoreSeedOptionOrder(old, set);
  expect(resumed.selectedIndex).toBe(first.correctIndex);
  expect(resumed.answers[0]?.chosenIndex).toBe(first.correctIndex);
  expect(restoreSeedOptionOrder(resumed, set)).toBe(resumed);
  expect(restoreSeedOptionOrder(old, { ...set, title: 'Edited set' })).toBe(old);
});
