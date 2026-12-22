import { supabase } from '@/core/network/supabase';
import { fetchOlderMessages, fetchSocialHydrationSnapshot } from './socialCloudRepository';

jest.mock('@/core/network/supabase', () => ({
  supabase: { auth: { getSession: jest.fn() }, from: jest.fn() },
}));
jest.mock('expo/fetch', () => ({ fetch: jest.fn() }));
jest.mock('@/features/notifications/data/pushNotifier', () => ({}));
jest.mock('./chatMedia', () => ({}));

const owner = '27413723-2f9b-4dff-ab12-4f87e3a36587';
const room = '77fa907f-3798-4d49-87e7-c1533aa79277';
const other = '44763c15-053d-4312-9e8e-789ca35d6964';
const row = {
  id: '2039e042-d601-4b6d-a09a-3fed64288df5', sender_id: other, conversation_id: room,
  created_at: '2026-12-01T20:47:14.000142+00:00', content: 'quiet room',
};

function rows(data: unknown[], error: Error | null = null) {
  return {
    data, error,
    select: jest.fn().mockReturnThis(), eq: jest.fn().mockReturnThis(),
    limit: jest.fn().mockReturnThis(), order: jest.fn().mockReturnThis(),
    or: jest.fn().mockReturnThis(), maybeSingle: jest.fn().mockReturnThis(),
  };
}

const from = supabase!.from as jest.Mock;
const session = supabase!.auth.getSession as jest.Mock;
const signedIn = (id: string) => ({ data: { session: { user: { id } } } });

beforeEach(() => {
  from.mockReset().mockImplementation(() => rows([]));
  session.mockReset().mockResolvedValue(signedIn(owner));
});

it('refreshes only the changed feed and author directory on a broadcast', async () => {
  const stories = await fetchSocialHydrationSnapshot(undefined, [], 'stories');
  expect(stories?.viewerId).toBe(owner);
  expect(from.mock.calls.flat()).toEqual(['scholar_directory', 'social_stories']);
  from.mockClear();
  await fetchSocialHydrationSnapshot(undefined, [], 'posts');
  expect(from.mock.calls.flat()).toEqual(['scholar_directory', 'social_posts']);
  from.mockClear();
  await fetchSocialHydrationSnapshot(undefined, [], 'feed');
  expect(from.mock.calls.flat()).toEqual(['scholar_directory', 'social_posts', 'social_stories']);
});

it('does not interpret a network error as an empty feed', async () => {
  from.mockImplementation((table: string) => rows([], table === 'social_posts' ? Error('unavailable') : null));
  expect(await fetchSocialHydrationSnapshot(undefined, [], 'posts')).toBeNull();
  expect(await fetchSocialHydrationSnapshot()).toBeNull();
  from.mockImplementation((table: string) => rows([], table === 'chat_conversations' ? Error('unavailable') : null));
  expect(await fetchSocialHydrationSnapshot()).toBeNull();
  expect(await fetchSocialHydrationSnapshot(undefined, [], 'stories')).not.toBeNull();
});

it('hydrates a quiet room preview even with no global messages and deduplicates overlapping results', async () => {
  const inbox = rows([{
    id: room, kind: 'direct', latest: [row],
    chat_conversation_members: [{ user_id: other }, { user_id: owner }],
  }]);
  const messages: typeof row[] = [];
  from.mockImplementation((table: string) => {
    if (table === 'chat_conversations') return inbox;
    return rows(table === 'chat_messages' ? messages : []);
  });
  const snap = await fetchSocialHydrationSnapshot();
  expect(snap?.conversations[0]?.lastMessagePreview).toBe('quiet room');
  expect(snap?.chatMessages).toHaveLength(1);
  expect(inbox.limit).toHaveBeenCalledWith(1, { referencedTable: 'latest' });
  messages.push(row);
  expect((await fetchSocialHydrationSnapshot())?.chatMessages).toHaveLength(1);
});

it('queries the initial page without a cursor, then uses exact timestamps and IDs in the room', async () => {
  const query = rows([row]);
  from.mockReturnValue(query);
  const first = await fetchOlderMessages(room, owner);
  expect(query.eq).toHaveBeenCalledWith('conversation_id', room);
  expect(query.or).not.toHaveBeenCalled();
  expect(query.order.mock.calls).toEqual([['created_at', { ascending: false }], ['id', { ascending: false }]]);
  await fetchOlderMessages(room, owner, first?.[0]);
  expect(query.or).toHaveBeenCalledWith(
    'created_at.lt.' + row.created_at + ',and(created_at.eq.' + row.created_at + ',id.lt.' + row.id + ')'
  );
  expect(await fetchOlderMessages(other, owner, first?.[0])).toBeNull();
});

it('denies history for another account, including a change during the fetch', async () => {
  expect(await fetchOlderMessages(room, other)).toBeNull();
  expect(from).not.toHaveBeenCalled();
  session.mockResolvedValueOnce(signedIn(owner)).mockResolvedValueOnce(signedIn(other));
  from.mockReturnValue(rows([row]));
  expect(await fetchOlderMessages(room, owner)).toBeNull();
});
