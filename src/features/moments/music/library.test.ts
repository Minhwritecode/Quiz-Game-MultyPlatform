import { coverLoader, mergeSongs, shelfTracks } from './library';
import { selectSongs, selections, type Shelf } from './catalog';
import { popularAudius } from './audius';

const original = globalThis.fetch;
afterEach(() => {
  globalThis.fetch = original;
  jest.useRealTimers();
});

it('hydrates the shared chart with a single request even when a listener has no history', async () => {
  const top = selections[0]!;
  const chart: Shelf = { mine: [], popular: ['audius:JE6A2', top.track, 'audius:Zp6ZvE7', 'audius:NOTOK'] };
  const track = {
    title: 'Test',
    duration: 52,
    access: { stream: true },
    user: { name: 'Artist' },
    permalink: '/artist/test',
  };
  const get = jest.fn().mockResolvedValue({
    ok: true,
    json: async () => ({
      data: [
        { ...track, id: 'Zp6ZvE7' },
        { ...track, id: 'JE6A2' },
        { ...track, id: 'NOTOK', access: { stream: false } },
        { ...track, id: 'WRONG' },
      ],
    }),
  });
  globalThis.fetch = get;
  const artists = await popularAudius(chart.popular, new AbortController().signal);
  const songs = mergeSongs([top, ...artists], chart, 'Thịnh hành');
  expect(selectSongs(songs, chart, 'Thịnh hành', '').map((s) => s.track)).toEqual(chart.popular.slice(0, 3));
  expect(get).toHaveBeenCalledTimes(1);
  expect(get.mock.calls[0][0]).toBe(
    'https://api.audius.co/v1/tracks?id=JE6A2&id=Zp6ZvE7&id=NOTOK&app_name=Papyrus',
  );
});

it('keeps a revoked favorite removable but does not restore it to a public chart from a private label', () => {
  const shelf: Shelf = {
    mine: [
      { track: 'audius:NOTOK', saved: true, label: 'Unavailable · Artist' },
      { track: 'catalog:abc', saved: false, listened: 'today' },
    ],
    popular: ['audius:NOTOK'],
  };
  expect(shelfTracks(shelf, 'Gần đây')).toEqual(['catalog:abc']);
  expect(shelfTracks(shelf, 'Đã lưu')).toEqual(['audius:NOTOK']);
  expect(mergeSongs([], shelf, 'Thịnh hành')).toEqual([]);
  expect(mergeSongs([], shelf, 'Đã lưu')[0]).toMatchObject({ title: 'Unavailable', artist: 'Artist' });
});

it('batches visible covers, deduplicates, isolates caches by picker and re-signs before expiry', async () => {
  jest.useFakeTimers();
  const sign = jest.fn(async (paths: string[]) => new Map(paths.map((path) => [path, 'signed:' + path])));
  const load = coverLoader(sign);
  const first = load('a.jpg');
  expect(load('a.jpg')).toBe(first);
  const second = load('b.jpg');
  jest.advanceTimersByTime(11);
  expect(await Promise.all([first, second])).toEqual(['signed:a.jpg', 'signed:b.jpg']);
  expect(sign).toHaveBeenCalledTimes(1);
  expect(load('a.jpg')).toBe(first);
  const other = coverLoader(sign)('a.jpg');
  expect(other).not.toBe(first);
  jest.advanceTimersByTime(90000);
  await other;
  const afterExpiry = load('a.jpg');
  jest.advanceTimersByTime(11);
  await afterExpiry;
  expect(sign).toHaveBeenCalledTimes(3);
});

it('allows failed cover requests to be retried, falling back to artwork in the meantime', async () => {
  jest.useFakeTimers();
  const sign = jest
    .fn()
    .mockRejectedValueOnce(Error())
    .mockResolvedValueOnce(new Map([['x.jpg', 'new']]));
  const load = coverLoader(sign);
  const failed = load('x.jpg');
  jest.advanceTimersByTime(11);
  expect(await failed).toBeUndefined();
  const retry = load('x.jpg');
  jest.advanceTimersByTime(11);
  expect(await retry).toBe('new');
});
