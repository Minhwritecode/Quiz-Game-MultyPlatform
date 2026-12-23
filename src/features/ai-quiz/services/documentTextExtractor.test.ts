import { deflateSync, strToU8, zipSync } from 'fflate';
import { readDocumentPayload } from './documentTextExtractor';

const original = Object.getOwnPropertyDescriptor(globalThis, 'fetch');
const fakeFetch = jest.fn();

function bytesResponse(bytes: Uint8Array) {
  const copy = new Uint8Array(bytes);
  return { arrayBuffer: async () => copy.buffer } as Response;
}

function pdfWithCompressedText(text: string) {
  const content = deflateSync(strToU8(`BT (${text}) Tj ET`));
  const prefix = strToU8('%PDF-1.4\n1 0 obj << /Filter /FlateDecode >> stream\n');
  const suffix = strToU8('\nendstream\nendobj\n%%EOF');
  const bytes = new Uint8Array(prefix.length + content.length + suffix.length);
  bytes.set(prefix, 0);
  bytes.set(content, prefix.length);
  bytes.set(suffix, prefix.length + content.length);
  return bytes;
}

beforeEach(() => Object.defineProperty(globalThis, 'fetch', { configurable: true, value: fakeFetch }));
afterEach(() => {
  if (original) Object.defineProperty(globalThis, 'fetch', original);
  else Reflect.deleteProperty(globalThis, 'fetch');
  jest.clearAllMocks();
});

test('extracts UTF-8 text from a one-page TXT and Markdown file', async () => {
  const content = 'Tiếng Việt\n- Cấu trúc tế bào';
  fakeFetch.mockResolvedValue(bytesResponse(new TextEncoder().encode(`\uFEFF${content}`)));
  expect(await readDocumentPayload('file:test', 'notes.txt', true)).toMatchObject({
    kind: 'txt', extractedText: content, fileBase64: '',
  });
  expect(await readDocumentPayload('file:test', 'notes.md', true)).toMatchObject({ kind: 'md', extractedText: content });
});

test('extracts a one-page DOCX including numeric XML entities and paragraph breaks', async () => {
  const docx = zipSync({
    'word/document.xml': strToU8('<w:document><w:body><w:p><w:r><w:t>Quang &#273;i&#7875;m</w:t></w:r></w:p><w:p><w:r><w:t>Ti&#7871;p theo</w:t></w:r></w:p></w:body></w:document>'),
  });
  fakeFetch.mockResolvedValue(bytesResponse(docx));
  const result = await readDocumentPayload('file:test', 'lesson.docx', true);
  expect(result.kind).toBe('docx');
  expect(result.extractedText).toBe('Quang điểm\nTiếp theo');
});

test('extracts a one-page PDF with Flate-compressed text', async () => {
  fakeFetch.mockResolvedValue(bytesResponse(pdfWithCompressedText('Papyrus PDF lesson')));
  const result = await readDocumentPayload('file:test', 'lesson.pdf', true);
  expect(result.kind).toBe('pdf');
  expect(result.extractedText).toContain('Papyrus PDF lesson');
});

test('rejects damaged PDF instead of treating it as an image-only scan', async () => {
  fakeFetch.mockResolvedValue(bytesResponse(new Uint8Array(9)));
  await expect(readDocumentPayload('file:test', 'notes.pdf', true)).rejects.toThrow(/PDF/);
});
