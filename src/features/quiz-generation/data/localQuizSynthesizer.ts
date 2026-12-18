import { duplicatePrompt, normalize, validGenerated } from '../domain/quality';
import type { GenerationRequest, Question } from '@/core/domain/models';

const STOP_WORDS = new Set([
  'là', 'của', 'và', 'các', 'trong', 'có', 'được', 'cho', 'với', 'một', 'những', 'này', 'đó', 'theo', 'khi',
  'the', 'and', 'for', 'with', 'that', 'this', 'from', 'into', 'are', 'was', 'were', 'have', 'has',
]);

function pickCandidateTerm(sentence: string): string | null {
  // Prefer term after "là" or before ":" or longest meaningful capitalized/technical word
  const colonMatch = sentence.match(/^([^:]{3,42}):\s+/);
  if (colonMatch?.[1]) return colonMatch[1].trim();

  const laMatch = sentence.match(/^([^,.]{3,42})\s+là\s+/i);
  if (laMatch?.[1]) return laMatch[1].trim();

  const words = sentence
    .replace(/[^\p{L}\p{N}\s-]/gu, ' ')
    .split(/\s+/)
    .filter((w) => w.length >= 4 && !STOP_WORDS.has(w.toLowerCase()));
  if (words.length === 0) return null;
  words.sort((a, b) => b.length - a.length);
  return words[0] ?? null;
}

// Basic cloze exercise, only on explicit request. Use one definition per line.
export function synthesizeQuestionsFromSource(request: GenerationRequest, signal?: AbortSignal): Question[] {
  const sentences = request.sourceText.normalize('NFC').split(/\n+|(?<=[.!?])\s+/)
    .map(s => s.trim()).filter(s => s.length >= 24 && s.length <= 350);
  const terms = [...new Map(sentences.map(s => pickCandidateTerm(s)).filter((s): s is string => !!s)
    .map(t => [normalize(t), t])).values()];
  const results: Question[] = [];
  const vi = request.languageCode === 'vi';
  for (const sentence of sentences) {
    if (signal?.aborted || results.length >= Math.min(15, request.questionCount)) break;
    const term = pickCandidateTerm(sentence);
    if (!term || !sentence.includes(term) || sentence.length - term.length < 12) continue;
    const cloze = sentence.replace(term, '________');
    if (normalize(cloze).includes(normalize(term))) continue;
    const content = (vi ? 'Điền vào chỗ trống: ' : 'Fill the blank: ') + cloze;
    if ([...(request.excludeQuestions ?? []), ...results.map(q => q.content)].some(q => duplicatePrompt(q, content))) continue;
    const options = terms.filter(t => normalize(t) !== normalize(term) && !normalize(cloze).includes(normalize(t))).slice(0, 3);
    if (options.length < 3) continue;
    const correctIndex = Math.floor(Math.random() * 4);
    options.splice(correctIndex, 0, term);
    const q: Question = {
      id: 'local-' + Date.now() + '-' + results.length, origin: 'local', content, options, correctIndex,
      explanation: (vi ? 'Trích tài liệu: ' : 'Source: ') + sentence, position: results.length,
    };
    if (validGenerated(q)) results.push(q);
  }
  return results;
}
