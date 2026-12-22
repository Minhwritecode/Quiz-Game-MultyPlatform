import { test } from 'node:test';
import assert from 'node:assert/strict';
import music from '../api/music.mjs';
test('server search validates login, passes only metadata and honors provider errors', async (t) => {
  const id = '5rSAUmbOg4giDrM29vUyHe';
  const req = { method: 'POST', headers: { authorization: 'Bearer test' }, body: { query: 'Sơn Tùng' } };
  const run = async (request = req) => {
    const res = {
      setHeader() {},
      status(code) {
        this.code = code;
        return this;
      },
      json(body) {
        this.body = body;
      },
    };
    await music(request, res);
    return res;
  };
  delete process.env.SPOTIFY_CLIENT_SECRET;
  assert.equal((await run()).code, 503);
  Object.assign(process.env, {
    SPOTIFY_CLIENT_ID: 'id',
    SPOTIFY_CLIENT_SECRET: 'server-secret',
    EXPO_PUBLIC_SUPABASE_URL: 'https://local.invalid',
    EXPO_PUBLIC_SUPABASE_ANON_KEY: 'anon',
  });
  assert.equal((await run({ ...req, headers: {} })).code, 401);
  assert.equal((await run({ ...req, body: { query: ' ' } })).code, 400);
  let authorized = false,
    limited = false;
  const fetch = t.mock.method(globalThis, 'fetch', async (url, options) => {
    if (url.endsWith('/auth/v1/user')) return Response.json({ id: 'a' }, { status: authorized ? 200 : 401 });
    if (url.endsWith('/api/token')) return Response.json({ access_token: 'app-token', expires_in: 3600 });
    if (limited) return new Response(null, { status: 429 });
    assert.equal(new URL(url).searchParams.get('q'), req.body.query);
    assert.equal(options.headers.Authorization, 'Bearer app-token');
    return Response.json({
      tracks: {
        items: [
          { id, name: 'Nơi Này Có Anh', artists: [{ name: 'Sơn Tùng M-TP' }], preview_url: 'not-for-notes' },
          null,
          { is_playable: false },
        ],
      },
    });
  });
  assert.equal((await run()).code, 401);
  assert.equal(fetch.mock.callCount(), 1);
  authorized = true;
  const result = await run();
  assert.equal(result.code, 200);
  assert.deepEqual(JSON.parse(JSON.stringify(result.body)), [
    { id, title: 'Nơi Này Có Anh', artist: 'Sơn Tùng M-TP' },
  ]);
  limited = true;
  assert.equal((await run()).code, 429);
});

test('music preflight allows only configured web origins', async t => {
  const previous = process.env.MUSIC_WEB_ORIGINS;
  process.env.MUSIC_WEB_ORIGINS = 'https://example.test, https://pages.test';
  t.after(() => {
    if (previous === undefined) delete process.env.MUSIC_WEB_ORIGINS;
    else process.env.MUSIC_WEB_ORIGINS = previous;
  });
  for (const origin of ['https://pages.test', 'https://pages.test.invalid']) {
    const headers = {};
    const res = {
      setHeader(k, v) { headers[k] = v; },
      status(code) { this.code = code; return this; },
      end() {}, json() {},
    };
    await music({ method: 'OPTIONS', headers: { origin } }, res);
    const allowed = origin === 'https://pages.test';
    assert.equal(res.code, allowed ? 204 : 405);
    assert.equal(headers['Access-Control-Allow-Origin'], allowed ? origin : undefined);
  }
});
