import type { Sword } from '../armory';
import { readNewSwords } from './remoteArmory';

jest.mock('@/core/network/supabase', () => ({ supabase: null }));

const blades = Array.from({ length: 501 }, (_, index): Sword => ({
  id: '11111111-1111-4111-8111-' + String(index).padStart(12, '0'),
  forged_at: 1000 - Math.floor(index / 5),
  marks: [true, true, false],
}));

function reader() {
  return jest.fn(async (cursor: Sword | undefined, limit: number) => {
    const offset = cursor ? blades.findIndex(b => b.id === cursor.id) + 1 : 0;
    return { swords: blades.slice(offset, offset + limit), count: cursor ? null : blades.length };
  });
}

it('needs just one small page after an ordinary re-entry or recent forge', async () => {
  const read = reader();
  expect(await readNewSwords(blades, read)).toEqual([]);
  expect(read).toHaveBeenCalledTimes(1);
  expect(read).toHaveBeenCalledWith(undefined, 20);
  expect(await readNewSwords(blades.slice(1), read)).toEqual([blades[0]]);
  expect(read).toHaveBeenCalledTimes(2);
});

it('also finds an older offline forge across page boundaries including ties', async () => {
  const read = reader();
  expect(await readNewSwords([], read)).toEqual(blades);
  expect(read).toHaveBeenCalledTimes(3);
  const missingIndex = 449;
  const known = blades.filter((_, i) => i !== missingIndex);
  expect(await readNewSwords(known, reader())).toEqual([blades[missingIndex]]);
});
