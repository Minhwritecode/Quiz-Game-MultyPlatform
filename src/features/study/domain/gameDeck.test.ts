import type { Question, QuestionSet } from '@/core/domain/models';
import { alchemyGroups, playable, uniquePairs } from './gameDeck';

function question(content: string, answer: string): Question {
  return { id: content, content, options: [answer, 'Other'], correctIndex: 0, position: 0, explanation: '' };
}

test('a target must have a single unambiguous answer', () => {
  const q = question('Cost?', 'O(n)');
  expect(playable(q)).toBe(true);
  expect(playable({ ...q, correctIndex: 9 })).toBe(false);
  expect(playable({ ...q, multiSelect: true })).toBe(false);
  expect(playable({ ...q, questionType: 'poll' })).toBe(false);
  expect(playable(question('Cost?', ' OTHER '))).toBe(false);
});

test('matching cards have distinct visible faces', () => {
  const first = question('Linear?', 'O(n)');
  expect(uniquePairs([first, question('Search?', ' o(N) '), question('Linear?', 'A')])).toEqual([first]);
});

test('alchemy merges duplicate subjects and removes ambiguous clues', () => {
  const pack = (subject: string, ...values: string[]) => ({
    subject, questions: values.map(value => question(value, 'A')),
  } as QuestionSet);
  const groups = alchemyGroups([pack('Toán', 'x', 'y'), pack(' TOÁN ', 'z'), pack('Lý', 'x')]);
  expect(groups.map(group => group.questions.map(q => q.content))).toEqual([['y', 'z']]);
});
