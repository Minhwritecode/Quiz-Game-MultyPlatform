import { createHash } from 'node:crypto';
import { pathToFileURL } from 'node:url';
import { createClient } from '@supabase/supabase-js';

const sourceBucket = 'papyrus-media';
const targetBucket = 'papyrus-chat';
const publicPrefix = '/storage/v1/object/public/papyrus-media/';
const appPath = /^posts\/[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}\/[\w.-]+$/i;
const fields = ['uri', 'thumbnailUri'];
const sha = bytes => createHash('sha256').update(bytes).digest('hex');

function checked({ data, error }) {
  if (error) throw new Error(error.message);
  return data;
}

function source(uri, origins, unsupported) {
  if (typeof uri !== 'string' || !uri.includes(publicPrefix)) return null;
  if (!URL.canParse(uri)) return null;
  const url = new URL(uri);
  if (!origins.has(url.origin) || !url.pathname.startsWith(publicPrefix)) return null;
  const path = url.pathname.slice(publicPrefix.length);
  if (!appPath.test(path)) {
    unsupported?.add(path);
    return null;
  }
  return path;
}

async function finishRemovals(client) {
  for (;;) {
    const pending = checked(await client.rpc('pending_chat_media_removals'));
    if (!pending.length) return;
    for (const entry of pending) {
      const bucket = client.storage.from(sourceBucket);
      const exists = await bucket.exists(entry.path);
      if (!exists.data && exists.error && ![400, 404].includes(Number(exists.error.statusCode))) throw exists.error;
      if (exists.data) {
        const info = checked(await bucket.info(entry.path));
        if (info.id !== entry.object_id || info.version !== entry.version) throw new Error('Source changed: ' + entry.path);
        checked(await bucket.remove([entry.path]));
      }
      checked(await client.rpc('complete_chat_media_removal', { p_path: entry.path }));
    }
  }
}

export async function migrateLegacyChatMedia(client, projectUrls, apply = false) {
  const origins = new Set(projectUrls.map(url => new URL(url).origin));
  if (apply) await finishRemovals(client);
  const files = new Map();
  const unsupported = new Set();
  let cursor;
  for (;;) {
    let query = client.from('chat_messages').select('id,conversation_id,sender_id,attachments')
      .order('id').limit(250);
    if (cursor) query = query.gt('id', cursor);
    const rows = checked(await query);
    if (!rows.length) break;
    for (const row of rows) {
      const paths = new Set();
      if (!Array.isArray(row.attachments)) continue;
      for (const item of row.attachments) for (const field of fields) {
        const path = source(item?.[field], origins, unsupported);
        if (path) paths.add(path);
      }
      for (const path of paths) {
        if (!files.has(path)) files.set(path, []);
        files.get(path).push(row);
      }
    }
    cursor = rows.at(-1).id;
  }
  let migrated = 0;
  const conflicts = [...unsupported].map(path => 'Unrecognized public upload path requires review: ' + path);
  for (const [path, rows] of files) {
    if (!apply) { console.log('Candidate:', path, 'messages:', rows.length); continue; }
    try {
      if (!rows.some(row => row.sender_id === path.split('/')[1])) throw new Error('Original uploader needs review');
      const src = client.storage.from(sourceBucket);
      const dst = client.storage.from(targetBucket);
      const info = checked(await src.info(path));
      const blob = checked(await src.download(path));
      const bytes = await blob.arrayBuffer();
      const digest = sha(Buffer.from(bytes));
      const rooms = new Map();
      for (const room of new Set(rows.map(row => row.conversation_id))) {
        const target = room + '/legacy/' + sha(path) + '/' + digest;
        const result = await dst.upload(target, bytes, { contentType: blob.type || info.contentType, upsert: false });
        if (result.error && !['409','Duplicate','ResourceAlreadyExists'].some(code =>
          String(result.error.statusCode) === code || result.error.error === code)) throw result.error;
        const copied = checked(await dst.download(target));
        if (sha(Buffer.from(await copied.arrayBuffer())) !== digest) throw new Error('Private copy checksum mismatch');
        rooms.set(room, 'papyrus-chat://' + target);
      }
      const changes = rows.map(row => {
        const privateUri = rooms.get(row.conversation_id);
        const urls = new Set();
        const after = row.attachments.map(item => {
          if (!item || typeof item !== 'object') return item;
          const updated = { ...item };
          for (const field of fields) if (source(item?.[field], origins) === path) {
            urls.add(item[field].split(/[?#]/, 1)[0]);
            updated[field] = privateUri;
          }
          return updated;
        });
        return { id: row.id, room: row.conversation_id, before: row.attachments, after, privateUri, urls: [...urls] };
      });
      checked(await client.rpc('commit_chat_media_retirement', {
        p_path: path, p_object_id: info.id, p_version: info.version, p_changes: changes,
      }));
      rows.forEach((row, index) => { row.attachments = changes[index].after; });
      await finishRemovals(client);
      migrated++;
    } catch (error) { conflicts.push(path + ': ' + error.message); }
  }
  if (conflicts.length) throw new Error(conflicts.join('\n'));
  return { candidates: files.size, migrated };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { SUPABASE_URL: url, SUPABASE_SERVICE_ROLE_KEY: key, CHAT_MEDIA_ORIGIN_ALIASES: aliases } = process.env;
  if (!url || !key || process.argv.slice(2).some(option => option !== '--apply')) {
    throw new Error('Set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY. Pass --apply to migrate.');
  }
  const client = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
  console.log(await migrateLegacyChatMedia(client, [url, ...(aliases?.split(',').filter(Boolean) ?? [])], process.argv.includes('--apply')));
}
