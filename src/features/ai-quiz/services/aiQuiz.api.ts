import { supabase } from '@/core/network/supabase';
import type {
  GeneratedQuestion,
  GeneratedQuiz,
  GenerateRagPayload,
  GenerateTopicPayload,
  QuestionCitation,
  QuizDifficulty,
} from '../domain/models';
import { readDocumentPayload } from './documentTextExtractor';
import { buildDocumentGenerationPayload } from './documentGenerationPayload';
import { AppError } from '@/core/domain/failure';

export const BACKEND_URL = process.env.EXPO_PUBLIC_BACKEND_URL || 'http://localhost:5000';

type EdgeQuestionRow = {
  content?: string;
  question?: string;
  options?: string[];
  correct_index?: number;
  correctAnswer?: number;
  explanation?: string;
  code_snippet?: string;
  codeSnippet?: string;
  citations?: {
    label?: string;
    documentName?: string;
    headingPath?: string;
    pageNumber?: number;
    excerpt?: string;
  }[];
};

function mapEdgeQuestions(rows: EdgeQuestionRow[]): GeneratedQuestion[] {
  return rows.map((q) => {
    const citations: QuestionCitation[] | undefined = Array.isArray(q.citations)
      ? q.citations
          .filter((c) => Boolean(c?.documentName))
          .map((c) => ({
            label: String(c.label ?? 'S1'),
            documentName: String(c.documentName ?? ''),
            headingPath: c.headingPath ? String(c.headingPath) : undefined,
            pageNumber: typeof c.pageNumber === 'number' ? c.pageNumber : undefined,
            excerpt: c.excerpt ? String(c.excerpt) : undefined,
          }))
      : undefined;

    return {
      question: String(q.content ?? q.question ?? ''),
      options: Array.isArray(q.options) ? q.options.map(String) : [],
      correctAnswer: typeof q.correct_index === 'number' ? q.correct_index : Number(q.correctAnswer ?? 0),
      ...(q.explanation ? { explanation: String(q.explanation) } : {}),
      ...(q.code_snippet || q.codeSnippet ? { codeSnippet: String(q.code_snippet ?? q.codeSnippet) } : {}),
      ...(citations && citations.length > 0 ? { citations } : {}),
    };
  });
}

function generateFallbackQuestions(topic: string, count: number, includeCodeSnippet = false): GeneratedQuiz {
  const diffLabels = ['Cơ bản', 'Nâng cao', 'Chuyên sâu'];
  const questions = Array.from({ length: count }, (_, i) => ({
    question: `Câu hỏi ${i + 1} về chủ đề "${topic}": Khái niệm hoặc ứng dụng trọng tâm là gì?`,
    ...(includeCodeSnippet
      ? {
          codeSnippet: `// Ví dụ minh hoạ #${i + 1} — ${topic}\nconst sample = { topic: "${topic}", step: ${i + 1} };\nconsole.log(sample.step * 2);`,
        }
      : {}),
    options: [
      `Nguyên lý nền tảng của ${topic} và cách vận hành`,
      `Phương pháp áp dụng thực tiễn trong trường hợp đặc biệt`,
      `Quy chuẩn mở rộng theo tiêu chuẩn hiện đại`,
      `Tất cả các phương án trên đều đúng`,
    ],
    correctAnswer: 3,
  }));

  return {
    id: `quiz-ai-${Date.now()}`,
    title: `Trắc nghiệm: ${topic}`,
    description: `Bộ câu hỏi AI tự động tổng hợp từ chủ đề "${topic}". Gồm ${count} câu hỏi ${diffLabels[0]}.`,
    difficulty: 'medium',
    source: 'topic',
    provider: 'offline-fallback',
    questions,
    createdAt: new Date().toISOString(),
  };
}

function generateRagFallback(payload: GenerateRagPayload): GeneratedQuiz {
  const docs =
    payload.documents.length > 0
      ? payload.documents
      : [{ name: `${payload.spaceName}.md`, content: payload.spaceName }];

  const questions: GeneratedQuestion[] = Array.from({ length: payload.questions }, (_, idx) => {
    const src = docs[idx % docs.length]!;
    return {
      question: `[${src.name}] Dựa trên tài liệu "${src.name}" trong kho "${payload.spaceName}", nội dung cốt lõi số ${idx + 1} nào dưới đây là chính xác?`,
      ...(payload.includeCodeSnippet
        ? {
            codeSnippet: `// Trích dẫn từ: ${src.name}\nconst ref = "${src.name}";\nconsole.log("Source verified:", ref);`,
          }
        : {}),
      options: [
        `Trọng tâm nêu trong ${src.name}: ${src.content.slice(0, 62)}${src.content.length > 62 ? '...' : ''}`,
        `Khái niệm đối lập không xuất hiện trong ${src.name}`,
        `Quy ước cũ đã bị thay thế ở phần phụ lục`,
        `Chưa có dữ liệu liên quan trong kho ${payload.spaceName}`,
      ],
      correctAnswer: 0,
      citations: [
        {
          label: `S${(idx % docs.length) + 1}`,
          documentName: src.name,
          pageNumber: 1,
          excerpt: src.content.slice(0, 120),
        },
      ],
    };
  });

  return {
    id: `quiz-rag-${Date.now()}`,
    title: `RAG Quiz: ${payload.spaceName}`,
    description: `Sinh có trích dẫn nguồn từ ${docs.length} tài liệu trong kho "${payload.spaceName}".`,
    difficulty: payload.difficulty,
    source: 'rag',
    provider: 'offline-fallback',
    questions,
    createdAt: new Date().toISOString(),
  };
}

export const aiQuizApi = {
  async fetchTokenBalance(): Promise<number | null> {
    if (!supabase) return null;
    try {
      const { data: sessionData } = await supabase.auth.getSession();
      if (!sessionData.session) return null;
      const { data, error } = await supabase.rpc('get_ai_token_balance');
      if (!error && typeof data === 'number') return data;
    } catch {
      // Offline / unconfigured
    }
    return null;
  },

  async generateFromTopic(payload: GenerateTopicPayload): Promise<GeneratedQuiz> {
    // 1. Primary path: Supabase Edge Function (Gemini / OpenAI-compatible + token wallet + generation_runs)
    if (supabase) {
      try {
        const { data: sessionData } = await supabase.auth.getSession();
        if (sessionData.session) {
          const { data, error } = await supabase.functions.invoke('generate-questions', {
            body: {
              mode: 'topic',
              topic: payload.topic,
              question_count: payload.questions,
              difficulty: payload.difficulty,
              language: payload.language ?? 'vi',
              include_code_snippet: Boolean(payload.includeCodeSnippet),
            },
          });

          if (!error && Array.isArray(data?.questions) && data.questions.length > 0) {
            return {
              id: `quiz-sb-${Date.now()}`,
              title: `Trắc nghiệm: ${payload.topic}`,
              description: `Sinh trực tiếp bởi Supabase AI (${String(data.provider ?? 'gemini')}) · ${data.questions.length} câu hỏi.`,
              difficulty: payload.difficulty,
              source: 'topic',
              provider: String(data.provider ?? 'gemini'),
              runId: data.run_id ? String(data.run_id) : undefined,
              tokenBalance: typeof data.token_balance === 'number' ? data.token_balance : undefined,
              questions: mapEdgeQuestions(data.questions as EdgeQuestionRow[]),
              createdAt: new Date().toISOString(),
            };
          }
        }
      } catch {
        // Fall through to secondary backend or offline fallback
      }
    }

    // 2. Secondary path: Optional external backend URL
    try {
      const response = await fetch(`${BACKEND_URL}/api/ai/generate/topic`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });

      if (response.ok) {
        const data = await response.json();
        if (data?.quiz) {
          return {
            id: data.quiz._id || `quiz-${Date.now()}`,
            title: data.quiz.title,
            description: data.quiz.description,
            difficulty: data.quiz.difficulty || payload.difficulty,
            source: 'topic',
            questions: data.quiz.questions || [],
            createdAt: new Date().toISOString(),
          };
        }
      }
    } catch {
      // Fallback for offline or local dev without active backend server
    }

    return generateFallbackQuestions(payload.topic, payload.questions, payload.includeCodeSnippet);
  },

  async generateFromSpace(payload: GenerateRagPayload): Promise<GeneratedQuiz> {
    if (supabase) {
      try {
        const { data: sessionData } = await supabase.auth.getSession();
        if (sessionData.session) {
          const { data, error } = await supabase.functions.invoke('generate-questions', {
            body: {
              mode: 'rag',
              space_id: payload.spaceId,
              documents: payload.documents,
              prompt: payload.prompt?.trim() || undefined,
              question_count: payload.questions,
              difficulty: payload.difficulty,
              language: payload.language ?? 'vi',
              include_code_snippet: Boolean(payload.includeCodeSnippet),
            },
          });

          if (!error && Array.isArray(data?.questions) && data.questions.length > 0) {
            return {
              id: `quiz-rag-${Date.now()}`,
              title: `RAG Quiz: ${payload.spaceName}`,
              description: `Truy xuất pgvector + MMR từ kho "${payload.spaceName}" (${String(data.provider ?? 'gemini')}) kèm trích dẫn nguồn đã xác thực.`,
              difficulty: payload.difficulty,
              source: 'rag',
              provider: String(data.provider ?? 'gemini'),
              runId: data.run_id ? String(data.run_id) : undefined,
              tokenBalance: typeof data.token_balance === 'number' ? data.token_balance : undefined,
              questions: mapEdgeQuestions(data.questions as EdgeQuestionRow[]),
              createdAt: new Date().toISOString(),
            };
          }
        }
      } catch {
        // Offline / fallback
      }
    }

    return generateRagFallback(payload);
  },

  async generateFromPdf(
    fileUri: string,
    fileName: string,
    difficulty: 'easy' | 'medium' | 'hard',
    questionsCount: number
  ): Promise<GeneratedQuiz> {
    const cleanName = fileName.replace(/\.[^/.]+$/, '');
    const docPayload = await readDocumentPayload(fileUri, fileName);
    const requestBody = buildDocumentGenerationPayload({
      source: docPayload,
      fileName,
      difficulty,
      questionCount: questionsCount,
    });

    if (!docPayload.extractedText.trim() && !docPayload.fileBase64) {
      throw new AppError('validation', 'Không tìm thấy văn bản đọc được trong tài liệu. Hãy chạy OCR hoặc chọn tệp khác.');
    }

    // Send extracted text when available. Binary is reserved for image-only PDFs so
    // ordinary one-page files do not expand into a large base64 JSON request.
    if (supabase) {
      const { data: sessionData, error: sessionError } = await supabase.auth.getSession();
      if (sessionError) throw new AppError('authentication', 'Không kiểm tra được phiên đăng nhập. Hãy đăng nhập lại.');
      if (sessionData.session) {
        let data: Record<string, unknown> | null = null;
        let invokeError: unknown;
        try {
          const result = await supabase.functions.invoke('generate-questions', { body: requestBody });
          data = result.data as Record<string, unknown> | null;
          invokeError = result.error;
        } catch (error) {
          invokeError = error;
        }
        if (invokeError) {
          const status = (invokeError as { context?: { status?: number } })?.context?.status;
          const message = status === 402
            ? 'Bạn chưa đủ AI Token để tạo đề từ tài liệu.'
            : status === 429
              ? 'Đã hết lượt tạo đề AI hôm nay. Hãy thử lại sau.'
              : status === 413
                ? 'Tệp quá lớn để xử lý. Hãy dùng OCR hoặc chọn tài liệu nhỏ hơn.'
                : status === 503
                  ? 'Dịch vụ AI đang tạm thời không khả dụng. Hãy thử lại sau.'
                  : 'Không thể tạo đề từ tài liệu. Hãy kiểm tra nội dung và thử lại.';
          throw new AppError('unavailable', message);
        }
        const rows = data?.questions;
        if (!Array.isArray(rows) || rows.length === 0) {
          throw new AppError('unavailable', 'AI không tạo được câu hỏi hợp lệ từ tài liệu này. Hãy kiểm tra tệp hoặc thử nội dung rõ hơn.');
        }
        return {
          id: `quiz-document-${Date.now()}`,
          title: `Trắc nghiệm tài liệu: ${cleanName}`,
          description: `Tạo từ file ${docPayload.kind.toUpperCase()} \"${fileName}\" qua Supabase AI.`,
          difficulty,
          source: 'pdf',
          provider: String(data?.provider ?? 'gemini'),
          runId: data?.run_id ? String(data.run_id) : undefined,
          tokenBalance: typeof data?.token_balance === 'number' ? data.token_balance : undefined,
          questions: mapEdgeQuestions(rows as EdgeQuestionRow[]),
          createdAt: new Date().toISOString(),
        };
      }
    }

    throw new AppError('authentication', 'Đăng nhập để tạo đề AI từ tài liệu.');
  },

  async fetchGenerationRuns(): Promise<GeneratedQuiz[]> {
    if (!supabase) return [];
    try {
      const { data: sessionData } = await supabase.auth.getSession();
      if (!sessionData.session) return [];
      const { data, error } = await supabase
        .from('generation_runs')
        .select('id, mode, prompt, difficulty, provider, questions, created_at')
        .eq('status', 'completed')
        .order('created_at', { ascending: false })
        .limit(15);

      if (error || !Array.isArray(data)) return [];
      return data
        .filter((row) => Array.isArray(row.questions) && row.questions.length > 0)
        .map((row) => ({
          id: `run-${row.id}`,
          runId: String(row.id),
          title: row.prompt
            ? `Run: ${String(row.prompt).slice(0, 48)}`
            : `Lần sinh AI (${String(row.mode ?? 'rag').toUpperCase()})`,
          description: `Lịch sử Generation Run · Provider: ${String(row.provider ?? 'gemini')}`,
          difficulty: (['easy', 'medium', 'hard'].includes(String(row.difficulty))
            ? row.difficulty
            : 'medium') as QuizDifficulty,
          source: (row.mode === 'rag' ? 'rag' : row.mode === 'pdf' ? 'pdf' : 'topic') as GeneratedQuiz['source'],
          provider: String(row.provider ?? 'gemini'),
          questions: mapEdgeQuestions(row.questions as EdgeQuestionRow[]),
          createdAt: String(row.created_at ?? new Date().toISOString()),
        }));
    } catch {
      return [];
    }
  },

  async syncRunQuestions(runId: string, questions: GeneratedQuestion[]): Promise<void> {
    if (!supabase || !runId) return;
    try {
      const { data: sessionData } = await supabase.auth.getSession();
      if (!sessionData.session) return;
      await supabase.rpc('update_generation_run_questions', {
        p_run_id: runId,
        p_questions: questions.map((q, idx) => ({
          content: q.question,
          options: q.options,
          correct_index: q.correctAnswer,
          explanation: q.explanation ?? '',
          code_snippet: q.codeSnippet,
          citations: q.citations,
          position: idx,
        })),
      });
    } catch {
      // Best-effort sync
    }
  },
};
