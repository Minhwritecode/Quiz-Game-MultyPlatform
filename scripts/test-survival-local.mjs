// Exercise simultaneous answer retries, snapshot readers and Realtime on local Supabase.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { setTimeout as delay } from 'node:timers/promises';
import { createClient } from '@supabase/supabase-js';

const env = JSON.parse(execFileSync(process.env.SUPABASE_CLI || 'supabase', ['status', '-o', 'json'], {
  encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'],
}));
assert.equal(new URL(env.API_URL).hostname, '127.0.0.1');
const options = { auth: { persistSession: false, autoRefreshToken: false } };
const admin = createClient(env.API_URL, env.SERVICE_ROLE_KEY, options);
const accounts = [];
const quiz = randomUUID();
let room;
let channel;

function checked({ data, error }) {
  if (error) throw new Error(error.message);
  return data;
}

async function addPlayer() {
  const email = 'survival-' + randomUUID() + '@papyrus.test';
  const password = randomUUID() + 'A1!';
  const { user } = checked(await admin.auth.admin.createUser({ email, password, email_confirm: true }));
  const client = createClient(env.API_URL, env.ANON_KEY, options);
  accounts.push({ id: user.id, client });
  checked(await client.auth.signInWithPassword({ email, password }));
}

try {
  for (let i = 0; i < 3; i++) await addPlayer();
  const [host, guest, other] = accounts;
  checked(await admin.from('question_sets').insert({ id: quiz, owner_id: host.id, title: 'HP test' }));
  checked(await admin.from('questions').insert([0, 1].map(position => ({
    id: randomUUID(), set_id: quiz, position, content: 'Test ' + position,
    options: ['A', 'B', 'C', 'D'], correct_index: 0, explanation: 'A',
  }))));
  [room] = checked(await host.client.rpc('create_room', {
    p_set_id: quiz, p_question_count: 2, p_seconds_per_question: 30, p_mode: 'survival', p_max_players: 3,
  }));
  const target = room.id;
  for (const { client } of [guest, other]) checked(await client.rpc('join_room', { p_code: room.code }));
  for (const { client } of accounts) checked(await client.rpc('battle_heartbeat', { target, p_ready: true }));

  const observed = new Set();
  channel = host.client.channel('survival:' + target).on('postgres_changes', {
    event: 'UPDATE', schema: 'public', table: 'room_players', filter: 'room_id=eq.' + target,
  }, event => {
    if (event.new.user_id === guest.id && event.new.hp < 100) observed.add(event.new.hp);
  });
  await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('Subscription timeout')), 15000);
    channel.subscribe(status => {
      if (status === 'SUBSCRIBED') { clearTimeout(timer); resolve(); }
    });
  });
  checked(await host.client.rpc('battle_start', { target }));
  await delay(3200);
  const snapshot = async player => checked(await player.client.rpc('battle_snapshot', { target }));
  const answer = async (player, choice) => checked(await player.client.rpc('submit_answer', {
    p_room_id: target, p_position: 0, p_chosen_index: choice,
  }));
  assert.equal((await snapshot(host)).phase, 'question_open');
  const scores = await Promise.all([answer(host, 0), answer(guest, 1), answer(other, 0), answer(guest, 1)]);
  assert.equal(scores[1], 0);
  assert.equal(scores[3], 0);
  const results = await Promise.all(Array.from({ length: 12 }, (_, i) => snapshot(accounts[i % 3])));
  const { players } = results[0];
  for (const result of results) {
    assert.equal(result.phase, 'question_result');
    assert.deepEqual(result.players, players);
  }
  const hurt = players.find(p => p.userId === guest.id);
  assert.ok(hurt.damage >= 5 && hurt.damage <= 100);
  assert.equal(hurt.hp, 100 - hurt.damage);
  assert.equal(hurt.critical, hurt.damage >= 35);
  assert.ok(players.filter(p => p.userId !== guest.id).every(p => p.hp === 100 && p.damage === 0));
  for (let i = 0; !observed.size && i < 80; i++) await delay(100);
  assert.deepEqual([...observed], [hurt.hp]);
  await delay(3100);
  const next = await snapshot(guest);
  assert.equal(next.phase, 'question_open');
  assert.equal(next.question.position, 1);
  assert.equal(next.players.find(p => p.userId === guest.id).hp, hurt.hp);
  assert.ok(next.players.every(p => p.damage === 0));
  console.log('Survival OK: 3 clients, duplicate answer, 12 concurrent snapshots, Realtime HP and next round.');
} finally {
  if (channel) await accounts[0].client.removeChannel(channel);
  if (room) checked(await admin.from('rooms').delete().eq('id', room.id));
  checked(await admin.from('question_sets').delete().eq('id', quiz));
  for (const { id, client } of accounts) {
    await client.auth.signOut();
    client.realtime.disconnect();
    checked(await admin.auth.admin.deleteUser(id));
  }
}
