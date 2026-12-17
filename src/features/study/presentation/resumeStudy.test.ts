import type { StudyProgress } from '@/core/domain/models';
import { resumeStudy } from './resumeStudy';

const progress: StudyProgress = { questionSetId: 'a', currentIndex: 0, selectedIndex: null,
  revealed: false, answers: [], startedAt: '', updatedAt: '' };
const available = [{ id: 'a', title: 'Math', questions: [1,2] }];

it('skips deleted and out-of-bounds sets without inventing a first answer', () => {
  expect(resumeStudy([{...progress, questionSetId:'deleted'}, {...progress,currentIndex:2}, progress],available))
    .toEqual({setId:'a', title:'Math', answered:0, total:2});
});
it('does not offer a stale shortcut without an available question', () => {
  expect(resumeStudy([progress],[])).toBeNull();
  expect(resumeStudy([progress],[{...available[0]!, questions:[]}])).toBeNull();
  expect(resumeStudy([],available)).toBeNull();
});
