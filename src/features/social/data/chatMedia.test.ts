import { supabase } from '@/core/network/supabase';
import { fetch as expoFetch } from 'expo/fetch';
import { resolveMessageAttachment, storeChatMedia } from './chatMedia';

jest.mock('expo/fetch', () => ({ fetch: jest.fn() }));
jest.mock('expo-file-system', () => ({}));
jest.mock('@/core/network/supabase', () => ({
  supabase: { from: jest.fn(), storage: { from: jest.fn() } },
}));

const legacy = 'https://example.test/storage/v1/object/public/papyrus-media/posts/owner/old.jpg';
const lookup = (preview: boolean) => resolveMessageAttachment(legacy, 'room', 'message', 'photo', preview);
const query = { select: jest.fn().mockReturnThis(), eq: jest.fn().mockReturnThis(), maybeSingle: jest.fn() };
const sign = jest.fn();
const upload = jest.fn();

beforeEach(() => {
  jest.clearAllMocks();
  (supabase!.from as jest.Mock).mockReturnValue(query);
  (supabase!.storage.from as jest.Mock).mockReturnValue({ createSignedUrl: sign, upload });
});

it('copies a new Giphy GIF and its distinct preview to the conversation bucket', async () => {
  const gif = 'https://media2.giphy.com/media/example/giphy.gif';
  const preview = 'https://media2.giphy.com/media/example/200w.gif';
  const bytes = new Uint8Array([71, 73, 70, 56, 57, 97]).buffer;
  (expoFetch as jest.Mock).mockResolvedValue({
    ok: true,
    arrayBuffer: jest.fn().mockResolvedValue(bytes),
    headers: { get: jest.fn().mockReturnValue('image/gif') },
  });
  upload.mockResolvedValue({ error: null });

  const [stored] = await storeChatMedia('room', 'sender', 'message', [{
    id: 'gif', kind: 'gif', uri: gif, thumbnailUri: preview,
  }]);

  expect(stored?.uri).toBe('papyrus-chat://room/sender/message/0');
  expect(stored?.thumbnailUri).toBe('papyrus-chat://room/sender/message/0-thumb');
  expect(expoFetch).toHaveBeenCalledTimes(2);
  expect(upload).toHaveBeenNthCalledWith(1, 'room/sender/message/0', bytes, {
    contentType: 'image/gif', upsert: true,
  });
  expect(upload).toHaveBeenNthCalledWith(2, 'room/sender/message/0-thumb', bytes, {
    contentType: 'image/gif', upsert: true,
  });
});

it('keeps a non-Giphy external sticker URL unchanged', async () => {
  const [stored] = await storeChatMedia('room', 'sender', 'message', [{
    id: 'sticker', kind: 'sticker', uri: 'https://example.test/sticker.webp',
  }]);

  expect(stored?.uri).toBe('https://example.test/sticker.webp');
  expect(expoFetch).not.toHaveBeenCalled();
  expect(upload).not.toHaveBeenCalled();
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

it('does not sign references crossing conversation boundaries', async () => {
  await expect(resolveMessageAttachment('papyrus-chat://other/img','room','msg','img',false)).resolves.toBeNull();
  expect(sign).not.toHaveBeenCalled();
});

it('fails closed on private upload failure or invalid MIME', async () => {
  const item = {id:'photo',kind:'image' as const,uri:'blob:local'};
  const save = () => storeChatMedia('room','sender','message',[item]);
  for (const type of ['text/html','image/png']) {
    (expoFetch as jest.Mock).mockResolvedValue({ok:true,arrayBuffer:async()=>new ArrayBuffer(4),headers:{get:()=>type}});
    upload.mockResolvedValue({error:new Error('denied')});
    await expect(save()).rejects.toThrow();
  }
  expect(upload).toHaveBeenCalledTimes(1);
});
