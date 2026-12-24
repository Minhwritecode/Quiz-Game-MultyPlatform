const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const vm = require('node:vm');
const { basePath, finalize } = require('./finalize-web.cjs');

function fixture(t, base) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'papyrus-web-'));
  t.after(() => fs.rmSync(root, { force: true, recursive: true }));
  for (const file of ['sw.js', 'index.html', 'version.json']) {
    fs.copyFileSync(path.join(__dirname, '../public', file), path.join(root, file));
  }
  fs.mkdirSync(path.join(root, '_expo/static'), { recursive: true });
  fs.writeFileSync(path.join(root, '_expo/static/app.js'), 'console.log("ok")');
  fs.mkdirSync(path.join(root, '_expo/static/js/web'), { recursive: true });
  fs.writeFileSync(path.join(root, '_expo/static/js/web/app.js'), 'console.log("ok")');
  fs.appendFileSync(path.join(root, 'index.html'), '<script src="' + base + '_expo/static/app.js"></script>');
  return root;
}

for (const base of ['/', '/Papyrus/']) {
  test('builds scoped web links and stamps the same revision in worker and version at ' + base, (t) => {
    const root = fixture(t, base);
    const sha = 'b'.repeat(40);
    finalize(root, { EXPO_WEB_BASE_URL: base.slice(0, -1), GITHUB_SHA: sha });
    const read = file => fs.readFileSync(path.join(root, file), 'utf8');
    assert.ok(read('index.html').includes('name="papyrus-base" content="' + base + '"'));
    assert.ok(read('index.html').includes('href="' + base + 'manifest.webmanifest"'));
    assert.ok(read('index.html').includes('href="' + base + 'icons/apple-touch-icon.png"'));
    assert.equal(JSON.parse(read('version.json')).build, sha);
    assert.ok(read('sw.js').includes("const BUILD = '" + sha + "'"));
  });
}

test('blocks an unexpected base or oversized entry script', (t) => {
  for (const value of ['//external', '/../app', '/foo?bar']) assert.throws(() => basePath(value));
  const root = fixture(t, '/');
  assert.throws(() => finalize(root, { EXPO_WEB_BASE_URL: '/Papyrus' }), /script paths/);
  fs.writeFileSync(path.join(root, '_expo/static/app.js'), require('node:crypto').randomBytes(1610000));
  assert.throws(() => finalize(root, {}), /budget/);
});

test('production web builds require Supabase configuration to be embedded', (t) => {
  const root = fixture(t, '/');
  assert.throws(() => finalize(root, { VERCEL_ENV: 'production' }), /EXPO_PUBLIC_SUPABASE_URL/);
  const url = 'https://papyrus.supabase.co';
  const key = 'sb_publishable_production_test';
  const production = {
    VERCEL_ENV: 'production',
    EXPO_PUBLIC_SUPABASE_URL: url,
    EXPO_PUBLIC_SUPABASE_ANON_KEY: key,
  };
  assert.throws(() => finalize(root, production), /not embedded/);
  fs.writeFileSync(path.join(root, '_expo/static/js/web/app.js'), `const supabaseUrl = '${url}'; const publishableKey = '${key}';`);
  assert.doesNotThrow(() => finalize(root, production));
});

test('worker activation and notification destinations stay inside this app scope', async () => {
  const origin = 'https://example.test';
  const scope = origin + '/Papyrus/';
  const prefix = 'papyrus-pwa:' + scope + ':';
  const events = {};
  const removed = [];
  const context = {
    URL,
    self: { registration: { scope }, location: { origin }, clients: { claim() {} },
      addEventListener(type, fn) { events[type] = fn; } },
    caches: {
      keys: async () => ['another-app', 'papyrus-pwa-v3', 'papyrus-pwa:' + origin + '/:old', prefix + 'old', prefix + 'development'],
      delete: async key => removed.push(key),
    },
  };
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, '../public/sw.js'), 'utf8'), context);
  let ready;
  events.activate({ waitUntil(promise) { ready = promise; } });
  await ready;
  assert.deepEqual(removed, [prefix + 'old']);
  events.fetch({request: {method:'GET',mode:'navigate',url:scope+'legal/privacy.html'},
    respondWith() { assert.fail('legal pages must bypass the shell cache'); }});
  assert.equal(context.appUrl('/messages?id=1'), scope + 'messages?id=1');
  assert.equal(context.appUrl('/Papyrus/profile'), scope + 'profile');
  assert.equal(context.appUrl('https://external.test/'), scope);
  assert.equal(context.appUrl(origin + '///external.test/'), scope);
});
