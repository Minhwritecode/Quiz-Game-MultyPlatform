import { discover, parseTrack, resolveSong, streamUrl } from './audius';
import { editorRange, selectSongs } from './catalog';

const entry = {
  id: 'JE6A2',
  title: '  Đêm mưa   ',
  user: { name: 'Artist' },
  duration: 180,
  access: { stream: true },
  permalink: '/artist/dem-mua',
  artwork: { '150x150': 'https://node.example/content/QmExample/150x150.jpg' },
};
const signal = new AbortController().signal;
const original = globalThis.fetch;
afterEach(() => {
  globalThis.fetch = original;
});
const response = (data: unknown) => ({ ok: true, json: async () => ({ data }) }) as Response;

it('keeps Audius identity and attribution, including after saving', () => {
  const song = parseTrack(entry)!;
  expect(song).toMatchObject({
    title: 'Đêm mưa',
    track: 'audius:JE6A2',
    artist: 'Artist',
    permalink: 'https://audius.co/artist/dem-mua',
    cover: entry.artwork['150x150'],
  });
  expect(streamUrl(song.track)).toBe('https://api.audius.co/v1/tracks/JE6A2/stream?app_name=Papyrus');
  expect(
    selectSongs([song], { mine: [{ track: song.track, saved: true }], popular: [] }, 'Đã lưu', 'dem mua'),
  ).toEqual([song]);
  expect(() => streamUrl('audius:../x?key=xx')).toThrow();
});
it.each([
  { access: { stream: false } },
  { access: undefined },
  { is_unlisted: true },
  { is_delete: true },
  { is_stream_gated: true },
  { is_streamable: false },
  { is_available: false },
  { allowed_api_keys: ['private'] },
  { duration: 14.99 },
  { duration: Infinity },
  { permalink: '//example.com/track' },
  { id: '../path' },
])('ignores unavailable or invalid tracks %j', (fields) => {
  expect(parseTrack({ ...entry, ...fields })).toBeNull();
});
it('revalidates selected tracks and fails closed on a revoked or mismatched ID', async () => {
  globalThis.fetch = jest
    .fn()
    .mockResolvedValueOnce(response({ ...entry, is_available: false }))
    .mockResolvedValueOnce(response({ ...entry, id: 'AB123' }))
    .mockResolvedValueOnce(response(entry));
  await expect(resolveSong('audius:JE6A2', signal)).rejects.toThrow();
  await expect(resolveSong('audius:JE6A2', signal)).rejects.toThrow();
  await expect(resolveSong('audius:JE6A2', signal)).resolves.toMatchObject({ duration: 180 });
});
it('merges Vietnamese searches even if a provider request fails, dropping duplicates and fuzzy noise', async () => {
  globalThis.fetch = jest
    .fn()
    .mockResolvedValueOnce(response([entry, { ...entry, title: 'VSOP', id: 'xx123' }]))
    .mockRejectedValueOnce(Error())
    .mockResolvedValueOnce(response([{ ...entry, id: 'AB123', tags: 'vinahouse' }, entry]));
  const page = await discover('Nhạc Việt', '', 0, signal);
  expect(page.rows.map((r) => r.track)).toEqual(['audius:JE6A2', 'audius:AB123']);
  expect(page.more).toBe(false);
});
it('pages global trending results, safely encodes manual queries, and reports network errors', async () => {
  const get = jest
    .fn()
    .mockResolvedValueOnce(response([entry]))
    .mockResolvedValueOnce(response([]))
    .mockResolvedValueOnce({ ok: false, status: 429 });
  globalThis.fetch = get;
  await discover('Top thế giới', '', 1, signal);
  expect(get.mock.calls[0][0]).toContain('/trending?time=week&limit=18&offset=18');
  await discover('R&B', 'Sơn & A', 0, signal);
  expect(get.mock.calls[1][0]).toContain('query=' + encodeURIComponent('Sơn & A'));
  await expect(discover('Indie', '', 0, signal)).rejects.toThrow();
});
it('selects every whole second from 15 to 30, including at both ends and on long mixes', () => {
  for (let n = 15; n <= 30; n++)
    expect(editorRange(180.5, 179, n, 180)).toMatchObject({ start: 180 - n, seconds: n });
  expect(editorRange(15, 0, 30, 15)).toMatchObject({ start: 0, seconds: 15 });
  expect(editorRange(89.9, -1, 2, 90)).toMatchObject({ start: 0, seconds: 15 });
  expect(editorRange(8000, 5000, 90, 8000)).toMatchObject({ start: 5000, seconds: 30 });
  expect(editorRange(8000, 5000, 30).start).toBe(3600);
});
