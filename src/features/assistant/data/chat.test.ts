import { askPapybot } from './chat';
import { supabase } from '@/core/network/supabase';
import { answerLocally } from './localTutor';

jest.mock('expo/fetch', () => ({ fetch: jest.fn() }));
jest.mock('@/core/network/supabase', () => ({
  supabase: {
    auth: { getSession: jest.fn() },
    functions: { invoke: jest.fn() },
  },
}));
jest.mock('./localTutor', () => ({ answerLocally: jest.fn(() => 'Irrelevant fallback answer') }));

const client = supabase as unknown as {
  auth: { getSession: jest.Mock };
  functions: { invoke: jest.Mock };
};

beforeEach(() => {
  process.env.EXPO_PUBLIC_SUPABASE_URL = 'https://papyrus.test';
  process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY = 'sb_publishable_test';
  jest.clearAllMocks();
  client.auth.getSession.mockResolvedValue({
    data: { session: { access_token: 'jwt', user: { id: 'user-1' } } },
  });
});

test('surfaces an authenticated Papybot failure instead of returning an unrelated local answer', async () => {
  client.functions.invoke.mockResolvedValue({ error: { context: { status: 503 } }, data: null });

  await expect(askPapybot(
    [{ role: 'user', content: 'Giải thích câu hỏi đang học.' }],
    '/create',
    undefined,
    new AbortController().signal,
  )).rejects.toMatchObject({
    code: 'unavailable',
    userMessage: 'Dịch vụ AI chưa sẵn sàng. Hãy thử lại sau.',
  });

  expect(answerLocally).not.toHaveBeenCalled();
});
