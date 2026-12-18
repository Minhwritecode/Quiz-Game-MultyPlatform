import AsyncStorage from '@react-native-async-storage/async-storage';
import { generationJobs } from './generationJobStorage';
jest.mock('expo-crypto', () => ({ randomUUID: jest.requireActual('node:crypto').randomUUID }));
const owner = '00000000-0000-4000-8000-000000000001';
const request = { sourceText: 'Tài liệu tiếng Việt', method: 'local', difficulty: 'easy', languageCode: 'vi', questionCount: 5 } as const;
const metadata = { title: 'Title', subject: 'Subject', tags: [], sourceDocumentId: null, sourceDocumentTitle: '' };
test('local request and edited sources survive reload and storage errors without crossing accounts', async () => {
  const q = { id: 'q', content: 'Câu hỏi', correctIndex: 0, options: ['A','B','C','D'], explanation: '', position: 0, origin: 'manual' as const };
  await generationJobs.enqueue(owner, request, metadata, [q]);
  expect(await generationJobs.list('another')).toEqual([]);
  jest.spyOn(AsyncStorage,'getItem').mockRejectedValueOnce(new Error('read failed'));
  await expect(generationJobs.enqueue(owner, request, metadata)).rejects.toThrow('read failed');
  expect(await generationJobs.list(owner)).toMatchObject([{ request, initialQuestions:[q] }]);
});
