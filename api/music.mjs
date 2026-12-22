// Server-only Spotify credentials. Return track links and display metadata, never audio.
let cached;
const budgets = new Map();
async function spotifyToken(client, secret) {
  if (cached?.until > Date.now()) return cached.token;
  const resp = await fetch('https://accounts.spotify.com/api/token', {
    method: 'POST',
    headers: {
      Authorization: 'Basic ' + Buffer.from(client + ':' + secret).toString('base64'),
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body: 'grant_type=client_credentials',
    signal: AbortSignal.timeout(5000),
  });
  if (!resp.ok) throw Error();
  const { access_token, expires_in } = await resp.json();
  if (!access_token) throw Error();
  cached = { token: access_token, until: Date.now() + 1000 * (expires_in - 60) };
  return access_token;
}
export default async function music(req, res) {
  res.setHeader('Cache-Control', 'private, no-store');
  const fail = (status) => res.status(status).json({ error: 'Music search unavailable' });
  const origin = req.headers?.origin;
  const allowed = (process.env.MUSIC_WEB_ORIGINS || '').split(',').map(value => value.trim());
  if (origin && allowed.includes(origin)) {
    res.setHeader('Vary', 'Origin');
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
    if (req.method === 'OPTIONS') return res.status(204).end();
  }
  if (req.method !== 'POST') return fail(405);
  const query = req.body?.query;
  if (typeof query !== 'string' || query.trim().length < 2 || query.length > 100) return fail(400);
  const {
    SPOTIFY_CLIENT_ID: client,
    SPOTIFY_CLIENT_SECRET: secret,
    EXPO_PUBLIC_SUPABASE_URL: url,
    EXPO_PUBLIC_SUPABASE_ANON_KEY: key,
  } = process.env;
  if (!client || !secret || !url || !key) return fail(503);
  if (!/^Bearer [\w.-]+$/.test(req.headers.authorization ?? '')) return fail(401);
  try {
    const auth = await fetch(url + '/auth/v1/user', {
      headers: { apikey: key, Authorization: req.headers.authorization },
      signal: AbortSignal.timeout(5000),
    });
    if (!auth.ok) return fail(401);
    const { id, is_anonymous } = await auth.json();
    if (!id || is_anonymous) return fail(401);
    for (const [uid, limit] of budgets) if (limit.until < Date.now()) budgets.delete(uid);
    const budget = budgets.get(id) ?? { count: 0, until: Date.now() + 60000 };
    budgets.set(id, budget);
    if (++budget.count > 24) return fail(429);
    const token = await spotifyToken(client, secret);
    const params = new URLSearchParams({ q: query.trim(), market: 'VN', type: 'track', limit: '10' });
    const response = await fetch('https://api.spotify.com/v1/search?' + params, {
      headers: { Authorization: 'Bearer ' + token },
      signal: AbortSignal.timeout(6000),
    });
    if (!response.ok) {
      if (response.status === 401) cached = null;
      return fail(response.status === 429 ? 429 : 502);
    }
    const { tracks } = await response.json();
    return res.status(200).json(
      tracks.items
        .filter((t) => t && t.is_playable !== false)
        .map((t) => ({
          id: t.id,
          title: t.name,
          artist: t.artists.map((a) => a.name).join(', '),
          cover: t.album?.images?.find((image) => image.width >= 64 && image.width <= 320)?.url,
        })),
    );
  } catch {
    return fail(502);
  }
}
