import type { StudyProgress } from '@/core/domain/models';

type AvailableSet = { id: string; title: string; questions: readonly unknown[] };

export function resumeStudy(progress: readonly StudyProgress[], sets: readonly AvailableSet[]) {
  for (const item of progress) {
    const set = sets.find(s => s.id === item.questionSetId);
    const total = set?.questions.length ?? 0;
    if (!set || !Number.isInteger(item.currentIndex) || item.currentIndex < 0 ||
        item.currentIndex >= total || item.answers.length >= total) continue;
    return { setId: set.id, title: set.title, answered: item.answers.length, total };
  }
  return null;
}
