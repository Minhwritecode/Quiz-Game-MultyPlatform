import { isValidQuestion, type Question } from '@/core/domain/models';

export const normalize = (s: string) => s.normalize('NFC').toLowerCase().replace(/\s+/g, ' ').trim();
const invalid = /^(?:phương án (?:nhiễu \d+|[a-d])|distractor \d+|option [a-d]|khái niệm không liên quan.*|một khái niệm khác|giả thuyết trái ngược.*|câu trả lời không xác định|unrelated concept|contradictory hypothesis|undefined|null|placeholder|error:.*)[.!]?$/i;
export function validGenerated(q: Question) {
  const options = q.options.map(normalize);
  return isValidQuestion(q) && options.length === 4 && new Set(options).size === 4
    && Number.isInteger(q.correctIndex) && q.correctIndex >= 0 && q.correctIndex < 4
    && !/(?:\.\.\.|…|[:,])$/.test(q.content.trim())
    && [q.content, ...options, q.explanation].every(s => !!s.trim() && !invalid.test(normalize(s)) && !/<\/?[a-z]+(?:\s[^>]*)?>|```/i.test(s));
}

// Ignore punctuation and minor wording changes, but preserve numbers and negation.
export function duplicatePrompt(a: string, b: string) {
  const words = (s: string) => normalize(s).replace(/[.,?!;:"“”]/g, ' ').split(/\s+/).filter(Boolean);
  const x = words(a), y = words(b);
  if (x.join(' ') === y.join(' ')) return true;
  const important = (list: string[]) => list.filter(w => /\d|^(?:not|no|except|không|trừ)$/u.test(w));
  if (x.length < 12 || important(x).join() !== important(y).join()) return false;
  const union = new Set([...x, ...y]);
  return (new Set(x).size + new Set(y).size - union.size) / union.size >= 0.93;
}

// A missing quotation is a review signal, never a verdict on correctness.
export function hasUnverifiedQuote(explanation: string, source: string) {
  const quotes = explanation.matchAll(/[“"]([^”"\n]{12,})[”"]/gu);
  for (const match of quotes) {
    if (match[1] && !normalize(source).includes(normalize(match[1]))) return true;
  }
  return false;
}
