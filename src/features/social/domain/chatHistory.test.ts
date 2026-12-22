import { createRoomHistory, roomRows, ROOM_PAGE_SIZE } from './chatHistory';
import type { DirectOrGroupMessage as Message } from './models';

const message = (id: string, conversationId = 'a', createdAt = '2026-02-12T05:06:07.000001Z'): Message => ({
  id, conversationId, createdAt, senderId: 'sender', senderName: 'Sender', senderAvatar: null,
  text: id, mediaAttachments: [], reactions: {}, isEdited: false, isRecalled: false, deliveryStatus: 'sent', readByIds: [],
});

it('loads from the selected room without needing a row from the global inbox', async () => {
  const read = jest.fn().mockResolvedValue([message('quiet')]);
  const publish = jest.fn();
  const history = createRoomHistory('a', 'owner', read, publish);
  await history.load();
  await history.load();
  expect(read).toHaveBeenCalledTimes(1);
  expect(read).toHaveBeenCalledWith('a', 'owner', undefined);
  expect(publish).toHaveBeenLastCalledWith({ rows: [message('quiet')], status: 'end' });
  const otherRoom = Array.from({ length: 250 }, (_, i) => message(String(i), 'b'));
  expect(roomRows('a', [message('quiet')], otherRoom)).toEqual([message('quiet')]);
});

it('paginates by the oldest contiguous server result, retries failures and ignores duplicate taps', async () => {
  const first = Array.from({ length: ROOM_PAGE_SIZE }, (_, i) => message(String(i + 10)));
  const read = jest.fn().mockResolvedValueOnce(first).mockResolvedValueOnce(null)
    .mockResolvedValueOnce([message('09')]);
  const publish = jest.fn();
  const history = createRoomHistory('a', 'owner', read, publish);
  await Promise.all([history.load(), history.load()]);
  expect(read).toHaveBeenCalledTimes(1);
  await history.load();
  expect(publish).toHaveBeenLastCalledWith({ rows: first, status: 'failed' });
  await history.load();
  expect(read).toHaveBeenLastCalledWith('a', 'owner', first[0]);
  expect(publish).toHaveBeenLastCalledWith({ rows: [message('09'), ...first], status: 'end' });
});

it('discards responses from a closed room or previous account and rejects a mismatched row', async () => {
  const publish = jest.fn();
  const previous = createRoomHistory('a', 'owner', async () => [message('secret')], publish);
  const pending = previous.load();
  previous.dispose();
  await pending;
  expect(publish).toHaveBeenCalledTimes(1);
  const mismatch = createRoomHistory('b', 'other', async () => [message('secret')], publish);
  await mismatch.load();
  expect(publish).toHaveBeenLastCalledWith({ rows: [], status: 'failed' });
});

it('retains the newest edit and orders equal timestamps with Postgres microseconds and UUID ties', () => {
  const fresh = { ...message('2'), text: 'edited', updatedAt: '2026-02-13T12:00:00Z' };
  const later = message('0', 'a', '2026-02-12T05:06:07.000002Z');
  expect(roomRows('a', [message('2'), later], [fresh, message('1')])).toEqual([message('1'), fresh, later]);
  expect(roomRows('a', [fresh], [message('2')])).toEqual([fresh]);
  const newer = { ...fresh, updatedAt: '2026-02-13T12:00:00.000003Z' };
  expect(roomRows('a', [newer], [fresh])).toEqual([newer]);
});

it.each([0, 1, 40, 250, 251])('exhausts a room with %i messages sharing a timestamp', async size => {
  const messages = Array.from({ length: size }, (_, i) => message(String(i).padStart(4, '0')));
  const read = jest.fn(async (_room: string, _owner: string, cursor?: Message) => {
    const end = cursor ? messages.findIndex(item => item.id === cursor.id) : messages.length;
    return messages.slice(Math.max(0, end - ROOM_PAGE_SIZE), end);
  });
  const publish = jest.fn();
  const history = createRoomHistory('a', 'owner', read, publish);
  const pages = Math.floor(size / ROOM_PAGE_SIZE) + 1;
  for (let i = 0; i <= pages; i++) await history.load();
  expect(read).toHaveBeenCalledTimes(pages);
  expect(publish).toHaveBeenLastCalledWith({ rows: messages, status: 'end' });
});
