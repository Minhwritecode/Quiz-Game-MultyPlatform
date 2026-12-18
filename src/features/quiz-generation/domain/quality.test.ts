import { hasUnverifiedQuote, validGenerated, duplicatePrompt } from './quality';
const q = { id: '1', content: 'Học gì?', options: ['Đề', 'Sách', 'Vở', 'Bút'], explanation: 'Theo tài liệu.', correctIndex: 0, position: 0 };
test('Vietnamese normalization and quality checks', () => {
  expect(validGenerated(q)).toBe(true);
  for (const bad of ['Đề'.normalize('NFD'), 'Phương án nhiễu 1', '  ', '<b>A</b>']) {
    expect(validGenerated({ ...q, options: [...q.options.slice(0, 3), bad] })).toBe(false);
  }
  expect(validGenerated({ ...q, correctIndex: 4 })).toBe(false);
  expect(duplicatePrompt('Đề số 1?', ' ĐỀ số 1!'.normalize('NFD'))).toBe(true);
  expect(duplicatePrompt('Đề số 1?', 'Đề số 2?')).toBe(false);
});
test('compares quoted evidence after normalization, not paraphrases', () => {
  expect(hasUnverifiedQuote('Dẫn chứng “Nước bốc hơi ở đây”', 'Nước bốc hơi ở đây'.normalize('NFD'))).toBe(false);
  expect(hasUnverifiedQuote('Theo “A totally different source”', 'Review notes')).toBe(true);
  expect(hasUnverifiedQuote('Giải thích theo ý hiểu', 'Review notes')).toBe(false);
});
