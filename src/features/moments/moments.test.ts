import {
  appendEmoji,
  mediaSearchKey,
  spotifyTrack,
  canOpen,
  characters,
  timeLeft,
  type Moment,
} from './moments';

const instant = {
  owner: 'A',
  kind: 'instant',
  once: true,
  seen: true,
  expires: new Date(1000).toISOString(),
} as Moment;
it('once-only photos remain accessible to the author in the private archive only', () => {
  expect(canOpen(instant, 'A', 2000)).toBe(true);
  expect(canOpen(instant, 'B', 900)).toBe(false);
  expect(canOpen({ ...instant, seen: false }, 'B', 900)).toBe(true);
  expect(canOpen({ ...instant, once: false }, 'B', 1000)).toBe(false);
  expect(canOpen({ ...instant, kind: 'note', once: false }, 'A', 1000)).toBe(false);
});
it('matches server text length for emoji and expires on the boundary', () => {
  expect(characters('A🎶🎵', 2)).toBe('A🎶');
  expect(timeLeft(instant.expires, 999)).toBe('Còn 1 phút');
  expect(timeLeft(instant.expires, 1000)).toBe('Đã hết hạn');
});
it('stores a canonical Spotify track identifier, never arbitrary links or tracking params', () => {
  const id = '1234567890123456789012';
  expect(spotifyTrack('https://open.spotify.com/intl-vi/track/' + id + '?si=token')).toBe('spotify:' + id);
  expect(spotifyTrack('https://open.spotify.com.invalid/track/' + id)).toBeNull();
  expect(spotifyTrack('https://open.spotify.com/track/short')).toBeNull();
});

it('finds Vietnamese music and GIF names with or without accents', () => {
  expect(mediaSearchKey('  Chuyến Tàu ĐÊM  ')).toBe('chuyen tau dem');
  expect(mediaSearchKey('MÂY'.normalize('NFD'))).toBe('may');
});
it('never truncates multi-code point emoji added from the picker', () => {
  expect(appendEmoji('A', '😵‍💫', 4)).toBe('A😵‍💫');
  expect(appendEmoji('A', '😵‍💫', 3)).toBeNull();
});
