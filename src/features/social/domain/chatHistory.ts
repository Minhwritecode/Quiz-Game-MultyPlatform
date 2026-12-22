import type { DirectOrGroupMessage as Message } from './models';

export const ROOM_PAGE_SIZE = 40;

// Postgres orders timestamptz to the microsecond, then uuid. Date.parse drops the
// last three digits, so retain them when a batch arrives in the same millisecond.
function micros(value: string) {
  return Number((/\.(\d+)/.exec(value)?.[1] ?? '').padEnd(6, '0').slice(3, 6));
}

function compareTime(a: string, b: string) {
  return Date.parse(a) - Date.parse(b) || micros(a) - micros(b);
}

export function compareMessages(a: Message, b: Message) {
  return compareTime(a.createdAt, b.createdAt) || a.id.localeCompare(b.id);
}

export function roomRows(roomId: string, history: Message[], live: Message[]) {
  const rows = new Map<string, Message>();
  for (const message of history) if (message.conversationId === roomId) rows.set(message.id, message);
  for (const message of live) {
    if (message.conversationId !== roomId) continue;
    const previous = rows.get(message.id);
    if (!previous || compareTime(previous.updatedAt ?? previous.createdAt, message.updatedAt ?? message.createdAt) <= 0) {
      rows.set(message.id, message);
    }
  }
  return [...rows.values()].sort(compareMessages);
}

export type RoomHistory = {
  status: 'loading' | 'failed' | 'ready' | 'end';
  rows: Message[];
};

export function createRoomHistory(
  roomId: string,
  owner: string,
  read: (id: string, owner: string, before?: Message) => Promise<Message[] | null>,
  publish: (value: RoomHistory) => void,
) {
  let active = true;
  let loading = false;
  let finished = false;
  let cursor: Message | undefined;
  let rows: Message[] = [];

  async function load() {
    if (!active || loading || finished) return;
    loading = true;
    publish({ rows, status: 'loading' });
    const page = await read(roomId, owner, cursor).catch(() => null);
    loading = false;
    if (!active) return;
    if (!page || page.some(message => message.conversationId !== roomId)) {
      publish({ rows, status: 'failed' });
      return;
    }
    // Advance only from a contiguous page returned by the server. A local draft
    // or a live insert can be newer or older than the fetched range.
    rows = roomRows(roomId, rows, page);
    cursor = page[0];
    finished = page.length < ROOM_PAGE_SIZE;
    publish({ rows, status: finished ? 'end' : 'ready' });
  }

  return { load, dispose: () => { active = false; } };
}
