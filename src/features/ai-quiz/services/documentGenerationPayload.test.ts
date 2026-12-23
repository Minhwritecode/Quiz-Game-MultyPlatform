import { buildDocumentGenerationPayload } from './documentGenerationPayload';

const source = {
  kind: 'docx' as const,
  extractedText: '  Nội dung của một trang.  ',
  fileBase64: 'large-binary-payload',
};

test('sends extracted text without duplicating it as base64', () => {
  expect(buildDocumentGenerationPayload({ source, fileName: 'bai.docx', difficulty: 'easy', questionCount: 5 }))
    .toEqual({
      mode: 'rag',
      file_name: 'bai.docx',
      documents: [{ name: 'bai.docx', content: 'Nội dung của một trang.' }],
      question_count: 5,
      difficulty: 'easy',
      language: 'vi',
    });
});

test('keeps bounded binary fallback for image-only documents', () => {
  const body = buildDocumentGenerationPayload({
    source: { ...source, extractedText: '' },
    fileName: 'scan.pdf',
    difficulty: 'hard',
    questionCount: 10,
  });
  expect('file_base64' in body ? body.file_base64 : undefined).toBe('large-binary-payload');
  expect('documents' in body).toBe(false);
});

test('limits extracted document context to the generation contract', () => {
  const body = buildDocumentGenerationPayload({
    source: { ...source, extractedText: 'x'.repeat(40_000) },
    fileName: 'long.txt',
    difficulty: 'medium',
    questionCount: 3,
  });
  expect('documents' in body ? body.documents[0]?.content : undefined).toHaveLength(30_000);
  expect('file_base64' in body).toBe(false);
});
