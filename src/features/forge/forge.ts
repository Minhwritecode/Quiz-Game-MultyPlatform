import type { Question } from '@/core/domain/models';
import { labelKey, playable } from '@/features/study/domain/gameDeck';

export const qualities = [
  { vi: 'Thường', en: 'Common', color: '#C1D4E9' },
  { vi: 'Hiếm', en: 'Rare', color: '#55D7FF' },
  { vi: 'Sử thi', en: 'Epic', color: '#D69AFF' },
  { vi: 'Huyền thoại', en: 'Legendary', color: '#FFCA55' },
] as const;

export type Phase = 'heat' | 'aim' | 'strike' | 'quench' | 'cooling' | 'done';
export type Forge = {
  phase: Phase;
  marks: boolean[];
  streak: number;
  wrong: number[];
};
export const initialForge: Forge = { phase: 'heat', marks: [], streak: 0, wrong: [] };

export function forgeQuestions(questions: Question[]) {
  const seen = new Set<string>();
  return questions.filter(q => {
    const key = labelKey(q.content);
    if (!playable(q) || seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

export function drawThree(questions: Question[], random = Math.random) {
  const deck = questions.slice();
  for (let i = 0; i < Math.min(3, deck.length); i++) {
    const j = i + Math.floor(random() * (deck.length - i));
    [deck[i], deck[j]] = [deck[j]!, deck[i]!];
  }
  return deck.slice(0, 3);
}

export const grade = (state: Forge) => state.marks.filter(Boolean).length;
export const windowSize = (state: Forge) => 0.24 + state.streak * 0.06;
export const cursorAt = (ms: number) => 1 - Math.abs(1 - (ms % 2400) / 1200);

type Event =
  | { type: 'answer'; option: number; question: Question }
  | { type: 'hammer'; cursor: number; reduced: boolean }
  | { type: 'settle' | 'dip' | 'finish' };

export function forgeStep(state: Forge, event: Event): Forge {
  switch (event.type) {
    case 'answer': {
      const { option, question } = event;
      if (state.phase !== 'heat' || !question.options[option] || state.wrong.includes(option)) return state;
      if (option !== question.correctIndex) {
        return { ...state, streak: 0, wrong: [...state.wrong, option] };
      }
      return { ...state, phase: 'aim', streak: state.wrong.length ? 0 : state.streak + 1 };
    }
    case 'hammer': {
      if (state.phase !== 'aim') return state;
      const hit = event.reduced ? !state.wrong.length : Math.abs(event.cursor - .5) <= windowSize(state) / 2;
      return { ...state, phase: 'strike', marks: [...state.marks, hit] };
    }
    case 'settle':
      if (state.phase !== 'strike') return state;
      return { ...state, phase: state.marks.length === 3 ? 'quench' : 'heat', wrong: [] };
    case 'dip':
      return state.phase === 'quench' ? { ...state, phase: 'cooling' } : state;
    case 'finish':
      return state.phase === 'cooling' ? { ...state, phase: 'done' } : state;
  }
}
