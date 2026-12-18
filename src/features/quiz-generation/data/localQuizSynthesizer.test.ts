import { synthesizeQuestionsFromSource as make } from './localQuizSynthesizer';
const sourceText = ['Mèo', 'Chim', 'Cá', 'Hươu'].map((t,i) => t + ' nhà: Đây là mô tả loài vật số ' + i).join('\n');
const request = { languageCode: 'vi', difficulty: 'medium', questionCount: 15, sourceText } as const;
test('uses only available unique sources, respects exclusions and cancellation', () => {
  const items = make(request);
  expect(items).toHaveLength(4);
  expect(make({ ...request, excludeQuestions: items.map(q => q.content) })).toEqual([]);
  expect(make({ ...request, sourceText: 'Quá ngắn' })).toEqual([]);
  const stop = new AbortController();
  stop.abort();
  expect(make(request, stop.signal)).toEqual([]);
});
