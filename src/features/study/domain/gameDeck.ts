import type { Question, QuestionSet } from '@/core/domain/models';

export function labelKey(value: string) {
  return value.normalize('NFC').trim().replace(/\s+/g, ' ').toLowerCase();
}

export function playable(q: Question) {
  if (!['multiple_choice', 'true_false'].includes(q.questionType ?? 'multiple_choice') ||
      q.multiSelect || !q.content.trim() || !Number.isInteger(q.correctIndex) ||
      !q.options[q.correctIndex]?.trim()) return false;
  const labels = q.options.map(labelKey);
  return labels.length >= 2 && !labels.includes('') && new Set(labels).size === labels.length;
}

export function uniquePairs(questions: Question[]) {
  const seen = new Set<string>();
  return questions.filter(q => {
    if (!playable(q)) return false;
    const prompt = labelKey(q.content);
    const answer = labelKey(q.options[q.correctIndex]!);
    if (prompt === answer || seen.has(prompt) || seen.has(answer)) return false;
    seen.add(prompt);
    seen.add(answer);
    return true;
  });
}

export function alchemyGroups(sets: QuestionSet[]) {
  const groups = new Map<string, QuestionSet>();
  const owners = new Map<string, string>();
  for (const set of sets) {
    const subject = set.subject?.trim() || set.title.trim();
    const key = labelKey(subject);
    if (!key) continue;
    const group = groups.get(key) ?? { ...set, subject, questions: [] as Question[] };
    groups.set(key, group);
    for (const question of set.questions) {
      const prompt = labelKey(question.content);
      if (!prompt) continue;
      if (owners.has(prompt)) {
        if (owners.get(prompt) !== key) owners.set(prompt, '');
        continue;
      }
      owners.set(prompt, key);
      group.questions.push(question);
    }
  }
  return Array.from(groups, ([key, group]) => ({
    ...group, questions: group.questions.filter(q => owners.get(labelKey(q.content)) === key),
  })).filter(group => group.questions.length > 0);
}
