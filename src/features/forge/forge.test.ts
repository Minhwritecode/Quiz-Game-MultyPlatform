import { cursorAt, drawThree, forgeQuestions, forgeStep, grade, initialForge, qualities, windowSize } from './forge';

const q = { id: '1', content: 'A?', options: ['yes', 'no'], correctIndex: 0, explanation: '', position: 0 };
const right = { type: 'answer', option: 0, question: q } as const;
const miss = { ...right, option: 1 };
const hammer = { type: 'hammer', cursor: .5, reduced: false } as const;

it('uses distinct playable questions and does not mutate a saved set', () => {
  const deck = forgeQuestions([q, { ...q, content: ' a? ' }, { ...q, multiSelect: true, content: 'B?' },
    { ...q, content: 'C?' }, { ...q, content: 'D?' }, { ...q, content: 'E?' }]);
  expect(deck).toHaveLength(4);
  expect(drawThree(deck, () => .99).map(item => item.content)).toEqual(['E?', 'A?', 'C?']);
  expect(deck[0]).toBe(q);
  expect(drawThree([])).toEqual([]);
});

it('ignores repeated taps, keeps progress on misses and resets the streak', () => {
  expect(forgeStep(initialForge, hammer)).toBe(initialForge);
  const aim = forgeStep(initialForge, right);
  expect(forgeStep(aim, right)).toBe(aim);
  const strike = forgeStep(aim, hammer);
  expect(forgeStep(strike, hammer)).toBe(strike);
  expect(forgeStep(strike, { type: 'dip' })).toBe(strike);
  const again = forgeStep(strike, { type: 'settle' });
  expect(windowSize(forgeStep(again, right))).toBeGreaterThan(windowSize(aim));
  const wrong = forgeStep(again, miss);
  expect(forgeStep(wrong, miss)).toBe(wrong);
  const retry = forgeStep(wrong, right);
  expect(windowSize(retry)).toBeLessThan(windowSize(aim));
  expect(forgeStep(retry, { ...hammer, reduced: true }).marks).toEqual([true, false]);
  expect(forgeStep(aim, { ...hammer, cursor: 0, reduced: true }).marks).toEqual([true]);
});

it.each([0, 1, 2, 3])('awards grade %i only after forging three marks and quenching', hits => {
  let s = initialForge;
  for (let i = 0; i < 3; i++) {
    s = forgeStep(s, right);
    s = forgeStep(s, { ...hammer, cursor: i < hits ? .55 : .25 });
    s = forgeStep(s, { type: 'settle' });
  }
  expect(s.phase).toBe('quench');
  expect(forgeStep(s, { type: 'finish' })).toBe(s);
  s = forgeStep(forgeStep(s, { type: 'dip' }), { type: 'finish' });
  expect(s.phase).toBe('done');
  expect(grade(s)).toBe(hits);
  expect(qualities[grade(s)]?.en).toBe(['Common', 'Rare', 'Epic', 'Legendary'][hits]);
  expect(forgeStep(s, right)).toBe(s);
});

it('tracks the displayed timing cursor in either direction', () => {
  expect([0, 600, 1200, 1800, 2400].map(cursorAt)).toEqual([0, .5, 1, .5, 0]);
});
