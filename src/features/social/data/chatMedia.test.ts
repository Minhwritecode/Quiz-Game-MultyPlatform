import { supabase } from '@/core/network/supabase';
import { resolveMessageAttachment } from './chatMedia';

jest.mock('expo/fetch', () => ({}));
jest.mock('expo-file-system', () => ({}));
jest.mock('@/core/network/supabase', () => ({
  supabase: { from: jest.fn(), storage: { from: jest.fn() } },
}));

const legacy = 'https://example.test/storage/v1/object/public/papyrus-media/posts/owner/old.jpg';
const lookup = (preview: boolean) => resolveMessageAttachment(legacy, 'room', 'message', 'photo', preview);
const query = { select: jest.fn().mockReturnThis(), eq: jest.fn().mockReturnThis(), maybeSingle: jest.fn() };
const sign = jest.fn();

beforeEach(() => {
  jest.clearAllMocks();
  (supabase!.from as jest.Mock).mockReturnValue(query);
  (supabase!.storage.from as jest.Mock).mockReturnValue({ createSignedUrl: sign });
});

it('refreshes the original and thumbnail independently from the current message', async () => {
  query.maybeSingle.mockResolvedValue({ data: { attachments: [
    { id: 'photo', uri: 'papyrus-chat://room/full', thumbnailUri: 'papyrus-chat://room/thumb' },
  ] } });
  sign.mockImplementation(async (path: string) => ({ data: { signedUrl: 'signed/' + path } }));
  await expect(lookup(true)).resolves.toBe('signed/room/thumb');
  await expect(lookup(false)).resolves.toBe('signed/room/full');
  expect(query.eq).toHaveBeenCalledWith('conversation_id', 'room');
  expect(query.eq).toHaveBeenCalledWith('id', 'message');
  expect(query.eq).toHaveBeenCalledWith('is_recalled', false);
});

it('keeps a cached public URL out of the viewer when the message is no longer visible', async () => {
  query.maybeSingle.mockResolvedValue({ data: null });
  await expect(lookup(false)).resolves.toBeNull();
  expect(sign).not.toHaveBeenCalled();
});
