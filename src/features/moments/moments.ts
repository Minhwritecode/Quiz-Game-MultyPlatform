export type Person = { id: string; name: string; avatar: string | null; close: boolean };
export type Audience = 'friends' | 'close';
export type LocalTrack = 'dawn' | 'tide' | 'luna';
export type Track = LocalTrack | `catalog:${string}` | `spotify:${string}`;
export type Moment = {
  id: string;
  owner: string;
  name: string;
  avatar: string | null;
  kind: 'instant' | 'note';
  preview: string | null;
  gif: string | null;
  song: string | null;
  body: string;
  theme: number;
  track: Track | null;
  audience: Audience;
  once: boolean;
  created: string;
  expires: string;
  seen: boolean;
  reaction: string | null;
  reactions: { name: string; emoji: string }[] | null;
};
export const colors = ['#6141CE', '#B33264', '#146A60', '#285B9C', '#974210', '#393944'];
export const reactions = ['❤️', '😂', '🔥', '😮', '🥹', '👏'];

export const canOpen = (item: Moment, me: string, now: number) =>
  (item.owner === me && item.kind === 'instant') ||
  (Date.parse(item.expires) > now && !(item.once && item.seen));

export function timeLeft(expires: string, now: number) {
  const minutes = Math.ceil((Date.parse(expires) - now) / 60000);
  if (minutes <= 0) return 'Đã hết hạn';
  return minutes < 60
    ? 'Còn ' + minutes + ' phút'
    : 'Còn ' + Math.floor(minutes / 60) + ' giờ ' + (minutes % 60) + ' phút';
}
export function characters(value: string, max: number) {
  return Array.from(value).slice(0, max).join('');
}

export function spotifyTrack(raw: string): Track | null {
  const id = /^https:\/\/open\.spotify\.com\/(?:intl-[a-z]{2}\/)?track\/([a-zA-Z0-9]{22})(?:\?[^\s]*)?$/.exec(
    raw.trim(),
  )?.[1];
  return id ? (('spotify:' + id) as Track) : null;
}
