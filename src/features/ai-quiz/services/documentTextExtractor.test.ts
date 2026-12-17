import { readDocumentPayload } from './documentTextExtractor';

const original = Object.getOwnPropertyDescriptor(globalThis, 'fetch');
const fakeFetch = jest.fn();
beforeEach(() => Object.defineProperty(globalThis, 'fetch', { configurable: true, value: fakeFetch }));
afterEach(() => {
  if (original) Object.defineProperty(globalThis, 'fetch', original);
  else Reflect.deleteProperty(globalThis, 'fetch');
});
test('review mode returns the complete excerpt including accents and code indentation', async () => {
  const content = 'Tiếng Việt\n    x = a + b\n' + 'A'.repeat(31000);
  const bytes = new TextEncoder().encode(content);
  fakeFetch.mockResolvedValue({arrayBuffer: async () => bytes.buffer} as Response);
  expect(await readDocumentPayload('file:test','notes.md',true)).toMatchObject({extractedText: content, fileBase64: ''});
});
test('rejects damaged PDF instead of treating it as an image-only scan', async () => {
  fakeFetch.mockResolvedValue({arrayBuffer: async () => new ArrayBuffer(9)} as Response);
  await expect(readDocumentPayload('file:test','notes.pdf',true)).rejects.toThrow(/PDF/);
});
