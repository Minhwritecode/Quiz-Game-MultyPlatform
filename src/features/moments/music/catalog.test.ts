import { clipStart, selectSongs, selections, spotifyUrl, type Song, type Shelf } from './catalog';
import { spotifyTrack } from '../moments';

const shelf: Shelf = { mine: [], popular: [] };
const audio: Song = { title: 'Vườn hạ', artist: 'Papyrus', tone: 6, track: 'bloom' };
it('round trips distinct Spotify selections and searches Vietnamese names without diacritics', () => {
  expect(new Set(selections.map((s) => s.track)).size).toBe(150);
  for (const song of selections) expect(spotifyTrack(spotifyUrl(song.track))).toBe(song.track);
  expect(selectSongs(selections, shelf, 'Việt Nam', '')).toHaveLength(90);
  expect(selectSongs(selections, shelf, 'Quốc tế', '')).toHaveLength(60);
  expect(selectSongs(selections, shelf, 'Dành cho bạn', 'noi nay son tung mtp')[0]?.title).toBe(
    'Nơi Này Có Anh',
  );
  expect(selectSongs(selections, shelf, 'Quốc tế', 'billie eilish birds')[0]?.title).toBe(
    'BIRDS OF A FEATHER',
  );
  expect(selectSongs([...selections, audio], shelf, 'Nghe tại đây', 'vuon ha')).toEqual([audio]);
});
it('keeps recent, popular, saved and available items distinct', () => {
  const songs = [...selections, audio];
  const prefs: Shelf = {
    mine: [
      { track: 'catalog:missing', saved: true },
      { track: 'bloom', saved: false, listened: '2026-12-01' },
      { track: selections[0]!.track, saved: true },
    ],
    popular: ['bloom'],
  };
  expect(selectSongs(songs, prefs, 'Đã lưu', '')).toEqual([selections[0]]);
  expect(selectSongs(songs, prefs, 'Thịnh hành', '')).toEqual([audio]);
  expect(selectSongs(songs, prefs, 'Gần đây', '')).toEqual([audio]);
  expect(selectSongs(songs, shelf, 'Đã lưu', '')).toEqual([]);
});
it('clamps the start when changing duration or tapping near the edges', () => {
  expect(clipStart(40, 47.1, 15)).toBe(32);
  expect(clipStart(32, 47.1, 30)).toBe(17);
  expect(clipStart(-1, 31, 30)).toBe(0);
  expect(clipStart(10, 11.1, 15)).toBe(0);
});
