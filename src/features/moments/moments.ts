export type Person = { id: string; name: string; avatar: string | null; close: boolean };
export type Audience = 'friends' | 'close';
export type LocalTrack = 'dawn' | 'tide' | 'luna' | 'bloom' | 'metro' | 'rain';
export type Track = LocalTrack | `catalog:${string}` | `spotify:${string}` | `audius:${string}`;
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
  start?: number;
  seconds?: number | null;
  audience: Audience;
  once: boolean;
  created: string;
  expires: string;
  seen: boolean;
  reaction: string | null;
  reactions: { name: string; emoji: string }[] | null;
};
// Indices are persisted. Instant 0 is the original photo, Note 5 is the neutral default.
export const themes = [
  ['Oải hương', '#7855DD', '#4C2693', '#B18CFF'],
  ['Mâm xôi', '#C12D71', '#832556', '#FB5793'],
  ['Ngọc bích', '#16796B', '#0B4948', '#40E7C4'],
  ['Đại dương', '#246AC3', '#173575', '#5BABFF'],
  ['Hổ phách', '#A25511', '#6B301C', '#FFAB47'],
  ['Cổ điển', '#424247', '#2E2E33', '#98989D'],
  ['Hoàng hôn', '#C04237', '#992163', '#FF8058'],
  ['Cực quang', '#296488', '#563AAF', '#68DDE9'],
  ['Hoa anh đào', '#A34478', '#713276', '#F6A8CF'],
  ['Rừng thông', '#4B723C', '#1D504D', '#A6DE72'],
  ['Đêm sao', '#384179', '#26163F', '#8870E0'],
  ['Nho tím', '#A337B0', '#5425B0', '#EB72FA'],
] as const;

export const emojiPacks = [
  {
    label: 'Cảm xúc',
    items: [
      '🥹',
      '😍',
      '🥰',
      '😂',
      '😎',
      '😶‍🌫️',
      '😴',
      '🥲',
      '🤩',
      '😌',
      '🤔',
      '😭',
      '🤗',
      '😳',
      '😇',
      '🙃',
      '😤',
      '😵‍💫',
    ],
  },
  {
    label: 'Yêu thích',
    items: [
      '❤️',
      '🧡',
      '💛',
      '💚',
      '🩵',
      '💜',
      '🩷',
      '🤍',
      '💕',
      '💌',
      '🫶',
      '🦋',
      '💐',
      '🌷',
      '✨',
      '🧸',
      '🎀',
      '🪩',
    ],
  },
  {
    label: 'Học tập',
    items: [
      '📚',
      '💻',
      '📝',
      '🎧',
      '☕',
      '🍵',
      '💡',
      '🚀',
      '🎯',
      '⏰',
      '🧠',
      '🧪',
      '🎓',
      '🤞',
      '🏆',
      '💯',
      '🔥',
      '👏',
    ],
  },
  {
    label: 'Thiên nhiên',
    items: [
      '☀️',
      '🌈',
      '🌻',
      '🌱',
      '🍃',
      '🌸',
      '🌊',
      '🌤️',
      '⛈️',
      '❄️',
      '🍁',
      '🌙',
      '🪐',
      '⭐',
      '🐱',
      '🐶',
      '🐰',
      '🐼',
    ],
  },
];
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

export function mediaSearchKey(value: string) {
  return value
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd');
}

// Postgres limits code points. Reject an entire picker selection if it won't fit.
export function appendEmoji(text: string, emoji: string, cap: number) {
  const next = text + emoji;
  return Array.from(next).length <= cap ? next : null;
}
