import { validGenerated, duplicatePrompt } from './quality';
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
