import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import * as webPush from 'jsr:@negrel/webpush@0.5.0';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

Deno.serve(async (request) => {
  if (request.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (request.method !== 'POST') return response({ error: 'Method not allowed' }, 405);

  const authorization = request.headers.get('Authorization');
  const token = authorization?.replace(/^Bearer\s+/i, '');
  if (!token) return response({ error: 'Authentication required' }, 401);

  const url = Deno.env.get('SUPABASE_URL');
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  if (!url || !serviceKey) return response({ error: 'Push service is not configured' }, 503);

  const admin = createClient(url, serviceKey, { auth: { persistSession: false } });
  const { data: authData, error: authError } = await admin.auth.getUser(token);
  const callerId = authData.user?.id;
  if (authError || !callerId) return response({ error: 'Invalid session' }, 401);

  // Only dispatch rows created by this caller. A client cannot choose recipients or push payloads.
  const { data: pendingNotifications, error: notificationError } = await admin
    .from('user_notifications')
    .select('id,user_id,kind,title,body,action_route')
    .eq('created_by', callerId)
    .is('push_sent_at', null)
    .order('created_at', { ascending: true })
    .limit(100);
  if (notificationError) return response({ error: 'Could not load queued notifications' }, 500);
  if (!pendingNotifications?.length) return response({ sent: 0, queued: 0 });

  const claimedAt = new Date().toISOString();
  const { data: claimedRows, error: claimError } = await admin
    .from('user_notifications')
    .update({ push_sent_at: claimedAt })
    .in('id', pendingNotifications.map((notice) => notice.id))
    .is('push_sent_at', null)
    .select('id');
  if (claimError) return response({ error: 'Could not claim queued notifications' }, 500);
  const claimedIds = new Set((claimedRows ?? []).map((row) => row.id));
  const notifications = pendingNotifications.filter((notice) => claimedIds.has(notice.id));
  if (!notifications.length) return response({ sent: 0, queued: 0 });
  const releaseClaims = async () => {
    await admin.from('user_notifications').update({ push_sent_at: null })
      .in('id', notifications.map((notice) => notice.id)).eq('push_sent_at', claimedAt);
  };

  const recipientIds = [...new Set(notifications.flatMap((notice) => notice.user_id ? [notice.user_id] : []))];
  let tokenQuery = admin.from('user_push_tokens').select('user_id,expo_push_token');
  if (recipientIds.length > 0 && notifications.every((notice) => notice.user_id)) {
    tokenQuery = tokenQuery.in('user_id', recipientIds);
  }
  const { data: tokens, error: tokenError } = await tokenQuery;
  if (tokenError) {
    await releaseClaims();
    return response({ error: 'Could not load push recipients' }, 500);
  }
  let webSubscriptionQuery = admin
    .from('user_web_push_subscriptions')
    .select('user_id,endpoint,subscription');
  if (recipientIds.length > 0 && notifications.every((notice) => notice.user_id)) {
    webSubscriptionQuery = webSubscriptionQuery.in('user_id', recipientIds);
  }
  const { data: webSubscriptions, error: webSubscriptionError } = await webSubscriptionQuery;
  if (webSubscriptionError) {
    await releaseClaims();
    return response({ error: 'Could not load web push recipients' }, 500);
  }
  const userTokens = tokens ?? [];
  const targetNotifications = notifications.flatMap((notice) => {
    const targets = userTokens.filter((entry) => notice.user_id === null || entry.user_id === notice.user_id);
    return targets.map((entry) => ({
      to: entry.expo_push_token,
      title: notice.title,
      body: notice.body,
      sound: 'default',
      priority: 'high',
      channelId: 'default',
      data: { notificationId: notice.id, kind: notice.kind, actionRoute: notice.action_route ?? '/' },
    }));
  });
  const webTargets = notifications.flatMap((notice) =>
    (webSubscriptions ?? [])
      .filter((entry) => notice.user_id === null || entry.user_id === notice.user_id)
      .map((entry) => ({ ...entry, notice }))
  );
  if (targetNotifications.length === 0 && webTargets.length === 0) {
    // Keep the durable inbox row; no token means there is no external push to send.
    await admin.from('user_notifications').update({ push_sent_at: new Date().toISOString() })
      .in('id', notifications.map((notice) => notice.id));
    return response({ sent: 0, queued: notifications.length, reason: 'No registered devices' });
  }

  let sent = 0;
  if (webTargets.length > 0) {
    const vapidPublicKey = Deno.env.get('WEB_PUSH_VAPID_PUBLIC_KEY');
    const vapidPrivateKey = Deno.env.get('WEB_PUSH_VAPID_PRIVATE_KEY');
    if (!vapidPublicKey || !vapidPrivateKey) {
      await releaseClaims();
      return response({ error: 'Web Push is not configured' }, 503);
    }
    const vapidKeys = await webPush.importVapidKeys(createExportedVapidKeys(vapidPublicKey, vapidPrivateKey));
    const webPushServer = await webPush.ApplicationServer.new({
      contactInformation: Deno.env.get('WEB_PUSH_VAPID_SUBJECT') ?? 'https://papyrus-lyart-five.vercel.app',
      vapidKeys,
    });
    const outcomes = await Promise.allSettled(webTargets.map(async (target) => {
      try {
        await webPushServer.subscribe(target.subscription as webPush.PushSubscription).pushTextMessage(JSON.stringify({
          title: target.notice.title,
          body: target.notice.body,
          url: target.notice.action_route ?? '/',
          tag: target.notice.id,
        }), { urgency: webPush.Urgency.High, ttl: 86400 });
        return true;
      } catch (error) {
        const statusCode = error instanceof webPush.PushMessageError ? error.response.status : 0;
        if (statusCode === 404 || statusCode === 410) {
          await admin.from('user_web_push_subscriptions').delete().eq('endpoint', target.endpoint);
          return false;
        }
        throw error;
      }
    }));
    if (outcomes.some((outcome) => outcome.status === 'rejected')) {
      await releaseClaims();
      return response({ error: 'Web Push delivery failed', sent }, 502);
    }
    sent += outcomes.filter((outcome) => outcome.status === 'fulfilled' && outcome.value).length;
  }
  const accessToken = Deno.env.get('EXPO_ACCESS_TOKEN');
  for (let offset = 0; offset < targetNotifications.length; offset += 100) {
    const batch = targetNotifications.slice(offset, offset + 100);
    let pushResponse: Response;
    try {
      pushResponse = await fetch('https://exp.host/--/api/v2/push/send', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
        },
        body: JSON.stringify(batch),
      });
    } catch {
      await releaseClaims();
      return response({ error: 'Expo push service is unavailable', sent }, 502);
    }
    const result = await pushResponse.json().catch(() => null);
    const tickets = Array.isArray(result?.data) ? result.data : [];
    const failedTickets = tickets.filter((ticket: { status?: string }) => ticket.status === 'error');
    if (!pushResponse.ok || !result || tickets.length !== batch.length ||
        failedTickets.some((ticket: { details?: { error?: string } }) => ticket.details?.error !== 'DeviceNotRegistered') ||
        tickets.some((ticket: { status?: string }) => ticket.status !== 'ok' && ticket.status !== 'error')) {
      await releaseClaims();
      return response({ error: 'Expo push delivery failed', sent }, 502);
    }
    for (let index = 0; index < failedTickets.length; index += 1) {
      if (failedTickets[index].details?.error === 'DeviceNotRegistered') {
        const invalidToken = batch[tickets.indexOf(failedTickets[index])]?.to;
        if (invalidToken) await admin.from('user_push_tokens').delete().eq('expo_push_token', invalidToken);
      }
    }
    sent += batch.length - failedTickets.length;
  }

  return response({ sent, queued: notifications.length });
});

function response(payload: unknown, status = 200) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });
}

function createExportedVapidKeys(publicKey: string, privateKey: string): webPush.ExportedVapidKeys {
  const rawPublicKey = decodeBase64Url(publicKey);
  const rawPrivateKey = decodeBase64Url(privateKey);
  if (rawPublicKey.length !== 65 || rawPublicKey[0] !== 4 || rawPrivateKey.length !== 32) {
    throw new Error('Invalid P-256 VAPID key pair');
  }

  const x = encodeBase64Url(rawPublicKey.slice(1, 33));
  const y = encodeBase64Url(rawPublicKey.slice(33, 65));
  const d = encodeBase64Url(rawPrivateKey);
  return {
    publicKey: { kty: 'EC', crv: 'P-256', x, y, ext: true, key_ops: ['verify'] },
    privateKey: { kty: 'EC', crv: 'P-256', x, y, d, ext: true, key_ops: ['sign'] },
  };
}

function decodeBase64Url(value: string): Uint8Array {
  const padded = value.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - value.length % 4) % 4);
  return Uint8Array.from(atob(padded), (character) => character.charCodeAt(0));
}

function encodeBase64Url(value: Uint8Array): string {
  let binary = '';
  for (const byte of value) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}
