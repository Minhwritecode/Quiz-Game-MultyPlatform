import { migrateLegacyChatMedia } from './migrate-legacy-chat-media.mjs';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { setTimeout as delay } from 'node:timers/promises';
import { createClient } from '@supabase/supabase-js';

const cli = process.env.SUPABASE_CLI || 'supabase';
const env = JSON.parse(execFileSync(cli, ['status', '-o', 'json'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }));
assert.equal(new URL(env.API_URL).hostname, '127.0.0.1');
const options = { auth: { persistSession: false, autoRefreshToken: false } };
const admin = createClient(env.API_URL, env.SERVICE_ROLE_KEY, options);
const fixtureUsers = [];
const fixtureRooms = [];
const fixtureObjects = [];
const publicFixtures = [];
const subscriptions = [];

function checked({ data, error }) {
  if (error) throw new Error(error.message);
  return data;
}

async function user() {
  const email = `chat-${randomUUID()}@papyrus.test`;
  const password = randomUUID() + 'Aa1!';
  const { user } = checked(await admin.auth.admin.createUser({ email, password, email_confirm: true }));
  const client = createClient(env.API_URL, env.ANON_KEY, options);
  fixtureUsers.push({ id: user.id, client });
  checked(await client.auth.signInWithPassword({ email, password }));
  return { id: user.id, client };
}

async function listen(account) {
  const seen = new Set();
  const channel = account.client.channel(`chat-delivery:${account.id}`, { config: { postgres_changes_options: { wait: true } } })
    .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'chat_messages' }, ev => seen.add(ev.new.id));
  subscriptions.push([account.client, channel]);
  await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('Timed out subscribing to chat')), 20000);
    channel.subscribe(status => {
      if (status === 'SUBSCRIBED') { clearTimeout(timer); resolve(); }
      if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
        clearTimeout(timer); reject(new Error('Chat subscription failed: ' + status));
      }
    });
  });
  return seen;
}

async function createRoom(owner, members, kind = 'direct') {
  const args = {
    p_id: randomUUID(), p_kind: kind, p_title: 'Test conversation', p_avatar: null,
    p_members: members.map(m => m.id),
  };
  assert.equal(checked(await owner.client.rpc('ensure_chat_conversation', args)), true);
  fixtureRooms.push(args.p_id);
  return args;
}

async function send(sender, conversationId) {
  const id = randomUUID();
  checked(await sender.client.from('chat_messages').insert({ id, conversation_id: conversationId, sender_id: sender.id, content: 'fixture' }));
  return id;
}

async function received(seen, id) {
  for (let i = 0; i < 100 && !seen.has(id); i++) await delay(100);
  assert.ok(seen.has(id), 'Member must receive their committed message');
}

try {
  const [alice, bob, carol] = await Promise.all([user(), user(), user()]);
  const ab = await createRoom(alice, [alice, bob]);
  const ac = await createRoom(alice, [alice, carol], 'group');
  const oldPath = `posts/${alice.id}/${Date.now()}-legacy.jpg`;
  const original = new Uint8Array([71, 23, 154]);
  const publicMedia = alice.client.storage.from('papyrus-media');
  checked(await publicMedia.upload(oldPath, original, { contentType: 'image/jpeg' }));
  publicFixtures.push(oldPath);
  const oldUrl = publicMedia.getPublicUrl(oldPath).data.publicUrl;
  assert.ok((await fetch(oldUrl)).ok);
  const attachment = { id: 'photo', kind: 'image', uri: oldUrl, thumbnailUri: oldUrl + '?v=1', altText: 'Keep this caption' };
  const oldMessages = [];
  for (const [sender, room] of [[alice, ab], [carol, ac]]) {
    const id = randomUUID();
    checked(await sender.client.from('chat_messages').insert({
      id, conversation_id: room.p_id, sender_id: sender.id, attachments: [attachment],
    }));
    oldMessages.push(id);
  }
  const migrate = apply => migrateLegacyChatMedia(admin, [env.API_URL], apply);
  assert.equal((await migrate(false)).migrated, 0);
  assert.ok((await fetch(oldUrl)).ok);
  // A use outside the attachment payload must block deletion. A retry reuses private copies.
  const conflict = await send(alice, ac.p_id);
  checked(await alice.client.from('chat_messages').update({ content: oldUrl }).eq('id', conflict));
  await assert.rejects(migrate(true), /still referenced/);
  assert.ok((await fetch(oldUrl)).ok);
  checked(await alice.client.from('chat_messages').update({ content: 'fixture' }).eq('id', conflict));
  assert.equal((await migrate(true)).migrated, 1);
  assert.ok(!(await fetch(oldUrl)).ok && !(await fetch(attachment.thumbnailUri)).ok);
  assert.ok((await publicMedia.upload(oldPath, original, { contentType: 'image/jpeg' })).error);
  for (const [index, reader, outsider] of [[0, bob, carol], [1, carol, bob]]) {
    const row = checked(await reader.client.from('chat_messages').select('attachments').eq('id', oldMessages[index]).single());
    const media = row.attachments[0];
    assert.equal(media.altText, attachment.altText);
    assert.equal(media.uri, media.thumbnailUri);
    assert.ok(media.uri.startsWith('papyrus-chat://'));
    const key = media.uri.slice('papyrus-chat://'.length);
    fixtureObjects.push(key);
    const signed = checked(await reader.client.storage.from('papyrus-chat').createSignedUrl(key, 120));
    assert.deepEqual(new Uint8Array(await (await fetch(signed.signedUrl)).arrayBuffer()), original);
    assert.ok((await outsider.client.storage.from('papyrus-chat').createSignedUrl(key, 120)).error);
  }
  // A stale client saving its old draft keeps the migrated reference in the same room.
  const stale = checked(await alice.client.from('chat_messages').update({ attachments: [attachment] })
    .eq('id', oldMessages[0]).select('attachments').single());
  assert.ok(stale.attachments[0].uri.startsWith('papyrus-chat://'));
  assert.equal((await migrate(true)).migrated, 0);
  console.log('PASS: legacy URLs retired, private bytes verified in both rooms, stale write and rerun safe.');
  // A quiet room needs both a preview and its own page even if all of the
  // newest 250 messages belong to one other room. Batched timestamps also tie.
  checked(await carol.client.from('chat_messages').insert(Array.from({ length: 250 }, (_, i) => ({
    id: randomUUID(), conversation_id: ac.p_id, sender_id: carol.id, content: 'busy-' + i,
  }))));
  const recent = checked(await alice.client.from('chat_messages').select('conversation_id')
    .order('created_at', { ascending: false }).order('id', { ascending: false }).limit(250));
  assert.equal(recent.length, 250);
  assert.ok(recent.every(row => row.conversation_id === ac.p_id));
  const inbox = checked(await alice.client.from('chat_conversations')
    .select('*, chat_conversation_members(*), latest:chat_messages(*)')
    .order('updated_at', { ascending: false }).limit(50)
    .order('created_at', { referencedTable: 'latest', ascending: false })
    .order('id', { referencedTable: 'latest', ascending: false }).limit(1, { referencedTable: 'latest' }));
  assert.equal(inbox.find(c => c.id === ab.p_id).latest[0].id, oldMessages[0]);
  assert.equal(inbox.find(c => c.id === ac.p_id).latest.length, 1);
  async function history(account, roomId, before) {
    let query = account.client.from('chat_messages').select('id, created_at').eq('conversation_id', roomId);
    if (before) query = query.or(`created_at.lt.${before.created_at},and(created_at.eq.${before.created_at},id.lt.${before.id})`);
    return checked(await query.order('created_at', { ascending: false }).order('id', { ascending: false }).limit(40));
  }
  const quiet = await history(alice, ab.p_id);
  assert.deepEqual(quiet.map(m => m.id), [oldMessages[0]]);
  const busyFirst = await history(alice, ac.p_id);
  const busyNext = await history(alice, ac.p_id, busyFirst.at(-1));
  assert.equal(new Set([...busyFirst, ...busyNext].map(m => m.id)).size, 80);
  assert.deepEqual(await history(carol, ab.p_id), []);
  console.log('PASS: quiet room preview, initial history page, cursor ties and account isolation.');

  const [bobSeen, carolSeen] = await Promise.all([listen(bob), listen(carol)]);
  const objectPath = `${ab.p_id}/${alice.id}/${randomUUID()}/photo`;
  checked(await alice.client.storage.from('papyrus-chat').upload(objectPath, new Uint8Array([1, 2, 3]), { contentType: 'image/jpeg' }));
  fixtureObjects.push(objectPath);
  assert.ok(checked(await bob.client.storage.from('papyrus-chat').createSignedUrl(objectPath, 30)).signedUrl);
  assert.ok((await carol.client.storage.from('papyrus-chat').createSignedUrl(objectPath, 30)).error);
  const first = await send(alice, ab.p_id);
  // Receiving a later event proves both sockets are ready and caught up.
  await received(bobSeen, first);
  await received(carolSeen, await send(alice, ac.p_id));
  assert.ok(!carolSeen.has(first), 'An unrelated conversation must receive no chat event');
  const read = client => client.from('chat_messages').select('*, chat_conversations!inner(*, chat_conversation_members(*))').eq('id', first);
  assert.equal(checked(await read(bob.client)).length, 1);
  assert.deepEqual(checked(await read(carol.client)), []);
  await send(bob, ab.p_id);

  checked(await bob.client.from('chat_conversation_members').delete().eq('conversation_id', ab.p_id).eq('user_id', bob.id));
  assert.equal(checked(await alice.client.rpc('ensure_chat_conversation', ab)), true);
  assert.deepEqual(checked(await read(bob.client)), [], 'Retrying creation must preserve the current roster');
  assert.deepEqual(await history(bob, ab.p_id), []);
  assert.ok((await bob.client.storage.from('papyrus-chat').createSignedUrl(objectPath, 30)).error);
  assert.equal(checked(await read(alice.client)).length, 1, 'Remaining member keeps history');
  assert.equal(checked(await alice.client.rpc('ensure_chat_conversation', { ...ab, p_members: [alice.id] })), true);
  assert.equal(checked(await bob.client.rpc('ensure_chat_conversation', ab)), false);
  const afterLeave = await send(alice, ab.p_id);
  const bc = await createRoom(carol, [bob, carol]);
  await received(bobSeen, await send(carol, bc.p_id));
  assert.ok(!bobSeen.has(afterLeave), 'A former member must receive no further chat events');
  const live = await createRoom(alice, [alice], 'live_room');
  assert.ok(checked(await bob.client.rpc('open_live_chat_rooms')).some(row => row.id === live.p_id));
  const beforeJoin = await send(alice, live.p_id);
  await received(bobSeen, await send(carol, bc.p_id));
  assert.equal(checked(await bob.client.rpc('join_live_chat_room', { p_id: live.p_id })), true);
  await received(bobSeen, await send(alice, live.p_id));
  assert.ok(!bobSeen.has(beforeJoin), 'Joining a live room must not generate an earlier notification');
  const blockedRoom = bc.p_id;
  const blockedPhoto = blockedRoom + '/' + carol.id + '/' + randomUUID() + '/photo';
  checked(await carol.client.storage.from('papyrus-chat').upload(blockedPhoto, original, { contentType: 'image/jpeg' }));
  fixtureObjects.push(blockedPhoto);
  checked(await bob.client.storage.from('papyrus-chat').createSignedUrl(blockedPhoto, 30));
  checked(await carol.client.from('social_user_relations').insert({
    actor_id: carol.id, target_id: bob.id, relation_type: 'block',
  }));
  assert.deepEqual(checked(await bob.client.from('chat_messages').select('id').eq('conversation_id', blockedRoom)), []);
  assert.ok((await bob.client.storage.from('papyrus-chat').createSignedUrl(blockedPhoto, 30)).error);
  const afterBlock = await send(carol, blockedRoom);
  await received(carolSeen, afterBlock);
  await received(bobSeen, await send(alice, live.p_id));
  assert.ok(!bobSeen.has(afterBlock), 'A blocked member must receive no further chat events');
  assert.equal(checked(await carol.client.from('chat_messages').select('id').eq('id', afterBlock)).length, 1);
  console.log('PASS: private messages, membership changes, private attachments and live rooms.');
} finally {
  await Promise.all(subscriptions.map(([client, channel]) => client.removeChannel(channel)));
  if (publicFixtures.length) await admin.storage.from('papyrus-media').remove(publicFixtures);
  if (fixtureObjects.length) await admin.storage.from('papyrus-chat').remove(fixtureObjects);
  for (const id of fixtureRooms) await admin.from('chat_conversations').delete().eq('id', id);
  for (const { id, client } of fixtureUsers) {
    await client.auth.signOut();
    await admin.auth.admin.deleteUser(id);
    client.realtime.disconnect();
  }
}
