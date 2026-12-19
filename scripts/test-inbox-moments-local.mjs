import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import { createClient } from '@supabase/supabase-js';

const config = JSON.parse(
  execFileSync(process.env.SUPABASE_CLI || 'supabase', ['status', '-o', 'json'], {
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
  }),
);
assert.equal(new URL(config.API_URL).hostname, '127.0.0.1');
const options = { auth: { persistSession: false, autoRefreshToken: false } };
const admin = createClient(config.API_URL, config.SERVICE_ROLE_KEY, options);
const accounts = [];
function checked({ data, error }) {
  if (error) throw Error(error.message);
  return data;
}

async function signup() {
  const email = 'moment-' + randomUUID() + '@papyrus.test',
    password = randomUUID() + 'pA1!';
  const { user } = checked(await admin.auth.admin.createUser({ email, password, email_confirm: true }));
  const client = createClient(config.API_URL, config.ANON_KEY, options);
  const account = { id: user.id, client };
  accounts.push(account);
  checked(await client.auth.signInWithPassword({ email, password }));
  return account;
}
const call = (account, p_action, p_input = {}) => account.client.rpc('inbox_moments', { p_action, p_input });
try {
  const a = await signup(),
    b = await signup();
  checked(await a.client.from('social_friend_requests').insert({ sender_id: a.id, receiver_id: b.id }));
  checked(await b.client.from('social_friend_requests').update({ status: 'accepted' }).eq('sender_id', a.id));
  let received;
  const event = new Promise((resolve) => {
    received = resolve;
  });
  await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(Error('Subscription timeout')), 20000);
    b.client
      .channel('moments:' + b.id)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'moment_signals', filter: 'user_id=eq.' + b.id },
        (msg) => received(msg.new),
      )
      .subscribe((status) => {
        if (status === 'SUBSCRIBED') {
          clearTimeout(timer);
          resolve();
        }
      });
  });
  const photo = Buffer.from('ffd8ff' + 'a0'.repeat(90) + 'ffd9', 'hex').toString('base64');
  const item = checked(await call(a, 'publish', { kind: 'instant', audience: 'friends', photo, once: true }));
  let timeout;
  const signal = await Promise.race([
    event,
    new Promise((_, reject) => {
      timeout = setTimeout(() => reject(Error('No inbox signal received')), 10000);
    }),
  ]).finally(() => clearTimeout(timeout));
  assert.equal(signal.user_id, b.id);
  assert.deepEqual(Object.keys(signal).sort(), ['revision', 'user_id']);
  const attempts = await Promise.all([call(b, 'open', item), call(b, 'open', item)]);
  assert.equal(attempts.filter((r) => r.data?.photo === photo).length, 1);
  assert.equal(attempts.filter((r) => r.error?.message === 'Already opened').length, 1);
  assert.equal(checked(await call(b, 'feed'))[0].seen, true);
  assert.equal(checked(await call(a, 'open', item)).photo, photo);
  console.log('Realtime signal, atomic single view and owner access passed');
  const id = randomUUID();
  const path = id + '.mp3';
  const music = admin.storage.from('note-music');
  const userMusic = b.client.storage.from('note-music');
  const sample = readFileSync(new URL('../assets/notes/dawn.mp3', import.meta.url));
  try {
    checked(await music.upload(path, sample, { contentType: 'audio/mpeg' }));
    checked(await admin.from('note_music').insert({ id, title: 'Dawn', artist: 'Papyrus' }));
    assert.ok((await userMusic.createSignedUrl(path, 60)).error);
    checked(await admin.from('note_music').update({ active: true }).eq('id', id));
    const url = checked(await userMusic.createSignedUrl(path, 60)).signedUrl;
    assert.equal(new URL(url).hostname, '127.0.0.1');
    assert.deepEqual(Buffer.from(await (await fetch(url)).arrayBuffer()), sample);
    checked(
      await call(a, 'publish', { kind: 'note', track: 'catalog:' + id, gif: 'love', audience: 'friends' }),
    );
    assert.equal(checked(await call(b, 'feed')).find((m) => m.kind === 'note').song, 'Dawn · Papyrus');
    checked(await admin.from('note_music').update({ active: false }).eq('id', id));
    assert.ok((await userMusic.createSignedUrl(path, 60)).error);
    console.log('Approved audio playback, GIF and track revocation passed');
  } finally {
    checked(await music.remove([path]));
    checked(await admin.from('note_music').delete().eq('id', id));
  }
} finally {
  for (const account of accounts) {
    await account.client.removeAllChannels();
    checked(await admin.auth.admin.deleteUser(account.id));
  }
}
