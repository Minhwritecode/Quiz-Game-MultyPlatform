import { deviceLearning } from './deviceLearning';

test('a delayed offline progress update cannot roll back the active attempt or cross accounts', async () => {
  const p = { questionSetId: 'demo', attemptId: 'a1', currentIndex: 3, selectedIndex: null, revealed: false,
    answers: [], startedAt: '2026-01-01T00:00:00Z', updatedAt: '2026-01-01T00:03:00Z' };
  await deviceLearning.saveProgress('alice',p);
  await deviceLearning.saveProgress('alice',{...p,currentIndex: 0, updatedAt:p.startedAt});
  expect(await deviceLearning.progress('bob')).toEqual([]);
  await deviceLearning.clearProgress('bob','demo');
  expect(await deviceLearning.progress('alice')).toEqual([p]);
  await deviceLearning.clearProgress('alice','demo');
  expect(await deviceLearning.progress('alice')).toEqual([]);
});
