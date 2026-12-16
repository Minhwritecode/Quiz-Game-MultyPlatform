import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { createClient } from '@supabase/supabase-js';

const cli = process.env.SUPABASE_CLI || 'supabase';
const env = JSON.parse(execFileSync(cli, ['status', '-o', 'json'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }));
assert.equal(new URL(env.API_URL).hostname, '127.0.0.1');
const options = { auth: { persistSession: false, autoRefreshToken: false } };
const admin = createClient(env.API_URL, env.SERVICE_ROLE_KEY, options);
const fixtures = [];

function checked({ data, error }) {
  if (error) throw new Error(error.message);
  return data;
}

async function createUser(name) {
  const email = `social-${randomUUID()}@papyrus.test`;
  const password = `${randomUUID()}Aa1!`;
  const { user } = checked(await admin.auth.admin.createUser({ email, password, email_confirm: true, user_metadata: { full_name: name } }));
  const client = createClient(env.API_URL, env.ANON_KEY, options);
  fixtures.push({ id: user.id, client });
  checked(await client.auth.signInWithPassword({ email, password }));
  return { id: user.id, client };
}

try {
  const [alice, bob] = await Promise.all([createUser('Alice profile'), createUser('Bob profile')]);
  const roleEscalation = await alice.client.from('profiles').update({ role: 'superadmin' }).eq('id', alice.id);
  assert.equal(roleEscalation.error?.code, '42501', 'ordinary users cannot change their own administrator role');
  const adminNotice = await alice.client.rpc('publish_admin_notification', {
    p_user_id: bob.id, p_kind: 'system', p_title: 'Unauthorized', p_body: 'Must not be stored', p_action_route: '/',
  });
  assert.equal(adminNotice.error?.code, '42501', 'ordinary users cannot invoke administrator notification RPCs');
  assert.equal(checked(await bob.client.rpc('register_user_push_token', {
    p_token: 'ExponentPushToken[local-test]', p_device_name: 'Local integration test',
  })), true);
  assert.equal(checked(await bob.client.rpc('unregister_user_push_token', {
    p_token: 'ExponentPushToken[local-test]',
  })), true);
  const webEndpoint = `https://push.example.test/${randomUUID()}`;
  assert.equal(checked(await bob.client.rpc('register_user_web_push_subscription', {
    p_endpoint: webEndpoint,
    p_subscription: { endpoint: webEndpoint, keys: { auth: 'local-auth', p256dh: 'local-key' } },
  })), true);
  assert.equal(checked(await bob.client.rpc('unregister_user_web_push_subscription', {
    p_endpoint: webEndpoint,
  })), true);
  checked(await alice.client.from('profiles').update({
    display_name: 'Alice profile', bio: 'Private biography', is_private: true,
  }).eq('id', alice.id));
  const post = checked(await alice.client.from('social_posts').insert({
    author_id: alice.id, content: 'Visible after follow approval', thread_parts: ['Visible after follow approval'],
  }).select('id').single());
  const story = checked(await alice.client.from('social_stories').insert({
    author_id: alice.id, text_content: 'Private story', expires_at: new Date(Date.now() + 3600000).toISOString(),
  }).select('id').single());

  const lockedProfile = checked(await bob.client.rpc('get_social_profile', { p_profile_id: alice.id }));
  assert.equal(lockedProfile[0].can_view_content, false);
  assert.equal(lockedProfile[0].bio, '');
  assert.deepEqual(checked(await bob.client.from('social_posts').select('id').eq('id', post.id)), []);
  assert.deepEqual(checked(await bob.client.from('social_stories').select('id').eq('id', story.id)), []);

  checked(await bob.client.from('social_follows').insert({
    follower_id: bob.id, following_id: alice.id, status: 'pending',
  }));
  const followNotice = checked(await alice.client.from('user_notifications').select('kind')
    .eq('user_id', alice.id).eq('kind', 'follow_request').single());
  assert.equal(followNotice.kind, 'follow_request');
  checked(await alice.client.from('social_follows').update({ status: 'accepted' })
    .eq('follower_id', bob.id).eq('following_id', alice.id));
  const acceptedProfile = checked(await bob.client.rpc('get_social_profile', { p_profile_id: alice.id }));
  assert.equal(acceptedProfile[0].can_view_content, true);
  assert.equal(acceptedProfile[0].bio, 'Private biography');
  assert.equal(checked(await bob.client.from('social_posts').select('id').eq('id', post.id)).length, 1);
  assert.equal(checked(await bob.client.from('social_stories').select('id').eq('id', story.id)).length, 1);
  assert.ok(checked(await bob.client.from('user_notifications').select('id')
    .eq('user_id', bob.id).eq('kind', 'follow').limit(1)).length);

  const friend = checked(await bob.client.from('social_friend_requests').insert({
    sender_id: bob.id, receiver_id: alice.id, status: 'pending',
  }).select('id').single());
  assert.ok(checked(await alice.client.from('user_notifications').select('id')
    .eq('user_id', alice.id).eq('kind', 'friend_request').limit(1)).length);
  checked(await alice.client.from('social_friend_requests').update({ status: 'rejected' }).eq('id', friend.id));
  checked(await bob.client.from('social_friend_requests').upsert({
    sender_id: bob.id, receiver_id: alice.id, status: 'pending',
  }, { onConflict: 'sender_id,receiver_id' }));
  assert.equal(checked(await alice.client.from('user_notifications').select('id')
    .eq('user_id', alice.id).eq('kind', 'friend_request')).length, 2);
  checked(await alice.client.from('social_friend_requests').update({ status: 'accepted' }).eq('id', friend.id));
  assert.ok(checked(await bob.client.from('user_notifications').select('id')
    .eq('user_id', bob.id).eq('kind', 'friend_accepted').limit(1)).length);

  const conversationId = randomUUID();
  assert.equal(checked(await alice.client.rpc('ensure_chat_conversation', {
    p_id: conversationId, p_kind: 'direct', p_title: 'Social delivery test', p_avatar: null,
    p_members: [alice.id, bob.id],
  })), true);
  const messageId = randomUUID();
  checked(await alice.client.from('chat_messages').insert({
    id: messageId, conversation_id: conversationId, sender_id: alice.id, content: 'Message alert',
    sender_name_snapshot: 'Alice profile',
  }));
  assert.ok(checked(await bob.client.from('user_notifications').select('id')
    .eq('user_id', bob.id).eq('source_id', messageId).eq('kind', 'message').single()));

  console.log('PASS: private profile content stays hidden until follow approval; follow, friend and chat events persist notifications.');
} finally {
  for (const { id, client } of fixtures) {
    await client.auth.signOut();
    await admin.auth.admin.deleteUser(id);
    client.realtime.disconnect();
  }
}
