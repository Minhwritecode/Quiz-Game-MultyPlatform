import { AnswerGate, keepsProgress, canAdvance } from './sessionPolicy';

test('only sequential attempts may write or clear a saved session', () => {
  expect(keepsProgress('sequential')).toBe(true);
  for (const mode of ['timed','wrong_only','shuffled'] as const) expect(keepsProgress(mode)).toBe(false);
});
test('timeout without selection can advance once, failed save can retry without scoring twice', () => {
  const gate = new AnswerGate();
  expect(canAdvance(null,false,false)).toBe(false);
  expect(gate.reveal()).toBe(true);
  expect(gate.reveal()).toBe(false);
  expect(canAdvance(null,true,false)).toBe(true);
  expect(gate.advance()).toBe(true);
  expect(gate.advance()).toBe(false);
  gate.reset(true);
  expect(gate.reveal()).toBe(false);
  expect(gate.advance()).toBe(true);
});
