import {
  classifyUpstreamStatus,
  normalizeGeminiModel,
  parseGeminiErrorBody,
  QuestionObjectStream,
  shouldDisableThinking,
} from '../../../../supabase/functions/_shared/gemini-stream';

test('server tokenizer emits finished JSON question objects before the array closes', () => {
  const stream = new QuestionObjectStream();
  const payload = JSON.stringify({ questions: [
    { content: 'A brace } in a string', options: ['one','two','three','four'], correct_index: 0, explanation: 'nested { text }' },
    { content: 'Second', options: ['a','b','c','d'], correct_index: 2, explanation: 'Because' },
  ] });
  const result: unknown[] = [];
  for (let index = 0; index < payload.length; index += 5) result.push(...stream.push(payload.slice(index,index+5)));
  expect(result).toHaveLength(2);
  expect(result[0]).toMatchObject({ content: 'A brace } in a string' });
  expect(result[1]).toMatchObject({ content: 'Second' });
});

test('server tokenizer handles a questions key split across chunks', () => {
  const stream = new QuestionObjectStream();
  const payload = '{"que' + 'stions":[' + JSON.stringify({ content: 'Split marker' }) + ']}';
  const result: unknown[] = [];
  for (const char of payload) result.push(...stream.push(char));
  expect(result).toEqual([{ content: 'Split marker' }]);
});

test('normalizes Gemini model names and disables thinking only on supported flash models', () => {
  expect(normalizeGeminiModel(' "models/gemini-2.5-flash" ')).toBe('gemini-2.5-flash');
  expect(normalizeGeminiModel('models/gemini-2.5-flash-lite')).toBe('gemini-2.5-flash-lite');
  expect(shouldDisableThinking('gemini-2.5-flash')).toBe(true);
  expect(shouldDisableThinking('gemini-2.5-flash-preview-05-20')).toBe(true);
  expect(shouldDisableThinking('gemini-2.5-flash-lite')).toBe(false);
  expect(shouldDisableThinking('gemini-2.5-pro')).toBe(false);
});

test('parses upstream error bodies safely without leaking API keys', () => {
  const parsed = parseGeminiErrorBody(JSON.stringify({
    error: { code: 404, status: 'NOT_FOUND', message: 'Model missing for key=secretValue123 AIzaSyFakeKeyValue123456789012345' },
  }));
  expect(parsed.errorCode).toBe('NOT_FOUND');
  expect(parsed.detail).not.toContain('secretValue123');
  expect(parsed.detail).not.toContain('AIzaSyFakeKeyValue');
  expect(classifyUpstreamStatus(404, parsed.errorCode)).toMatchObject({ errorCode: 'model_not_found', httpStatus: 502 });
  expect(classifyUpstreamStatus(429, 'RESOURCE_EXHAUSTED')).toMatchObject({ errorCode: 'provider_rate_limited', httpStatus: 429 });
});
