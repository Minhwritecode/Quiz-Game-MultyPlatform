import { supabase } from '@/core/network/supabase';
import { catalogByTrack, catalogPage, songPeaks } from './music';

jest.mock('@/core/network/supabase', () => ({ supabase: { from: jest.fn() } }));

function catalog(rows: object[]) {
  const query = {
    select: jest.fn().mockReturnThis(),
    order: jest.fn().mockReturnThis(),
    range: jest.fn().mockReturnThis(),
    in: jest.fn().mockReturnThis(),
    eq: jest.fn().mockReturnThis(),
    maybeSingle: jest.fn().mockResolvedValue({ data: rows[0] }),
    abortSignal: jest.fn().mockResolvedValue({ data: rows }),
  };
  (supabase!.from as jest.Mock).mockReturnValue(query);
  return query;
}
const signal = new AbortController().signal;
const id = '4ca812ab-1182-4f24-afb5-dc23a25509ea';
it('pages stable catalog metadata and loads waveform only when requested', async () => {
  const query = catalog(Array.from({ length: 36 }, () => ({ id, has_cover: true, peaks: [31, 12] })));
  const page = await catalogPage(36, signal);
  expect(page.more).toBe(true);
  expect(query.order.mock.calls).toEqual([['created_at', { ascending: false }], ['id']]);
  expect(query.range).toHaveBeenCalledWith(36, 71);
  expect(query.select.mock.calls[0][0]).not.toMatch(/peaks|\*/);
  expect(page.rows[0]?.cover).toBe(id + '.jpg');
  expect(page.rows[0]?.peaks).toBeUndefined();
  expect(await songPeaks(`catalog:${id}`)).toEqual([31, 12]);
  expect(query.select).toHaveBeenLastCalledWith('peaks');
});
it('hydrates a shelf by distinct catalog IDs without sending other providers to Supabase', async () => {
  const query = catalog([{ id }]);
  const songs = await catalogByTrack(
    [`catalog:${id}`, `catalog:${id}`, 'audius:JE6A2', 'catalog:missing', 'rain'],
    signal,
  );
  expect(songs).toHaveLength(1);
  expect(query.in).toHaveBeenCalledWith('id', [id]);
  expect(query.abortSignal).toHaveBeenCalledWith(signal);
  expect(query.range).not.toHaveBeenCalled();
});
