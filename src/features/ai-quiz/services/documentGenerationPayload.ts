import type { QuizDifficulty } from '../domain/models';

export type DocumentGenerationSource = {
  kind: 'pdf' | 'docx' | 'md' | 'txt';
  extractedText: string;
  fileBase64: string;
};

/** Prefer compact extracted text; send binary only when the client found no text. */
export function buildDocumentGenerationPayload(input: {
  source: DocumentGenerationSource;
  fileName: string;
  difficulty: QuizDifficulty;
  questionCount: number;
}) {
  const text = input.source.extractedText.trim().slice(0, 30_000);
  return {
    mode: 'rag' as const,
    file_name: input.fileName,
    ...(text
      ? { documents: [{ name: input.fileName, content: text }] }
      : input.source.fileBase64
        ? { file_base64: input.source.fileBase64 }
        : {}),
    question_count: input.questionCount,
    difficulty: input.difficulty,
    language: 'vi' as const,
  };
}
