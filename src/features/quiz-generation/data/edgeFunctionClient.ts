import { fetch } from 'expo/fetch';
import { supabase } from '@/core/network/supabase';
import type { GenerationRequest, Question } from '@/core/domain/models';
import { AppError } from '@/core/domain/failure';
import { traceOperation } from '@/core/observability/monitoring';
import { StreamingQuestionParser } from '../domain/streamingQuestionParser';
import { synthesizeQuestionsFromSource } from './localQuizSynthesizer';
import { duplicatePrompt } from '../domain/quality';

export type GenerationProgress = { count: number; complete: boolean };
export type GenerateOptions = {
  requestId: string;
  ownerId?: string;
  signal: AbortSignal;
  onQuestion: (question: Question) => void | Promise<void>;
};

export const isGenerationConfigured = Boolean(supabase);

export async function requestGeneratedQuestions(
  request: GenerationRequest,
  options: GenerateOptions,
): Promise<GenerationProgress> {
  if (request.method === 'local') {
    let count = 0;
    for (const q of synthesizeQuestionsFromSource(request, options.signal)) {
      if (options.signal.aborted) break;
      await options.onQuestion(q);
      count++;
    }
    return { count, complete: !options.signal.aborted && count === request.questionCount };
  }
  const vi = request.languageCode === 'vi';
  const failure = (status: number) => {
    const messages: Record<number, [string, string]> = {
      400: ['Kiểm tra tài liệu và thiết lập tạo đề.', 'Check the source and generation settings.'],
      401: ['Phiên đã hết hạn. Hãy đăng nhập lại.', 'Session expired. Sign in again.'],
      403: ['Bạn không có quyền tạo đề.', 'Permission denied.'],
      429: ['Đã hết lượt tạo AI. Hãy thử lại sau.', 'Daily generation limit reached.'],
      500: ['Máy chủ gặp lỗi. Hãy thử lại.', 'Server error. Retry later.'],
    };
    const label = messages[status]?.[vi ? 0 : 1] ?? (vi ? 'AI chưa khả dụng. Hãy thử lại.' : 'AI unavailable. Retry later.');
    return new AppError(status === 400 ? 'validation' : [401,403].includes(status) ? 'authentication' : 'unavailable', label);
  };
  if (!supabase) throw new AppError('unavailable', 'Supabase is not configured.');
  const { data, error } = await supabase.auth.getSession();
  if (error || !data.session) throw new AppError('authentication', 'Sign in to generate questions. Manual authoring works offline.');
  if (options.ownerId && data.session.user?.id !== options.ownerId) {
    throw new AppError('authentication', 'Account changed. Open this draft from its original account.');
  }
  const url = process.env.EXPO_PUBLIC_SUPABASE_URL;
  const key = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) throw new AppError('unavailable', 'Generation service is not configured.');

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 70_000);
  const cancel = () => controller.abort();
  options.signal.addEventListener('abort', cancel, { once: true });
  if (options.signal.aborted) controller.abort();
  try {
    return await traceOperation('generation', async () => {
      const response = await fetch(url.replace(/\/$/, '') + '/functions/v1/generate-questions', {
        method: 'POST',
        signal: controller.signal,
        headers: {
          'Content-Type': 'application/json',
          apikey: key,
          Authorization: 'Bearer ' + data.session!.access_token,
          Accept: 'text/event-stream',
        },
        body: JSON.stringify({
          request_id: options.requestId,
          source_text: request.sourceText,
          question_count: request.questionCount,
          difficulty: request.difficulty,
          language: request.languageCode,
          exclude_questions: (request.excludeQuestions ?? []).slice(0, 30).map(item => item.slice(0, 500)),
        }),
      });
      if (!response.ok) throw failure(response.status);
      if (!response.body) throw failure(502);
      const accepted: string[] = [];
      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      const parser = new StreamingQuestionParser();
      let completed: GenerationProgress | undefined;
      const consume = async (text: string) => {
        for (const event of parser.addChunk(text)) {
          if (controller.signal.aborted) return;
          if (event.type === 'question') {
            if (accepted.length >= request.questionCount || [...accepted, ...(request.excludeQuestions ?? [])]
              .some(old => duplicatePrompt(old, event.question.content))) continue;
            await options.onQuestion({ ...event.question, origin: 'ai' });
            accepted.push(event.question.content);
          }
          else if (event.type === 'done') completed = { count: event.count, complete: event.complete };
          else if (event.type === 'error') throw failure(502);
        }
      };
      try {
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          await consume(decoder.decode(value, { stream: true }));
        }
        const last = decoder.decode();
        if (last) await consume(last);
      } finally { await reader.cancel().catch(() => undefined); reader.releaseLock(); }
      if (!completed) throw new AppError('unavailable', vi ? 'Kết nối bị gián đoạn. Hãy tạo tiếp.' : 'Stream interrupted. Resume generation.');
      return { count: accepted.length, complete: accepted.length === request.questionCount };
    });
  } catch (error) {
    if (options.signal.aborted) throw new AppError('cancelled', vi ? 'Đã hủy.' : 'Cancelled.');
    if (controller.signal.aborted) throw new AppError('unavailable', vi ? 'AI phản hồi quá lâu. Hãy thử lại.' : 'Generation timed out. Retry.');
    if (error instanceof AppError) throw error;
    throw new AppError('unavailable', vi ? 'Kiểm tra kết nối rồi thử lại.' : 'Check your connection and retry.');
  } finally {
    clearTimeout(timeout);
    options.signal.removeEventListener('abort', cancel);
  }
}
