const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const zlib = require('node:zlib');

function basePath(value = '') {
  if (!value || value === '/') return '/';
  if (!/^\/[\w.-]+(?:\/[\w.-]+)*\/?$/.test(value) || value.split('/').some(part => /^\.{1,2}$/.test(part))) {
    throw Error('Invalid EXPO_WEB_BASE_URL');
  }
  return value.replace(/\/?$/, '/');
}

function assertProductionSupabaseBundle(root, env) {
  if (env.VERCEL_ENV !== 'production') return;
  const url = (env.EXPO_PUBLIC_SUPABASE_URL || '').trim();
  const key = (env.EXPO_PUBLIC_SUPABASE_ANON_KEY || '').trim();
  let parsed;
  try {
    parsed = new URL(url);
  } catch {
    throw Error('Vercel production requires a valid EXPO_PUBLIC_SUPABASE_URL.');
  }
  const invalidUrl = /your[-_]?project|your[-_]?supabase|<[^>]+>/i.test(url) || /^example\.supabase\.co$/i.test(parsed.hostname);
  const invalidKey = !key || /^(your[-_]|placeholder|<.*>|changeme|replace[-_]?me)/i.test(key);
  if (parsed.protocol !== 'https:' || parsed.username || parsed.password || invalidUrl || invalidKey) {
    throw Error('Vercel production requires valid EXPO_PUBLIC_SUPABASE_URL and EXPO_PUBLIC_SUPABASE_ANON_KEY values.');
  }

  const scripts = [];
  const walk = dir => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const file = path.join(dir, entry.name);
      if (entry.isDirectory()) walk(file);
      else if (file.endsWith('.js')) scripts.push(file);
    }
  };
  walk(path.join(root, '_expo', 'static', 'js', 'web'));
  const bundle = scripts.map(file => fs.readFileSync(file, 'utf8')).join('\n');
  if (!bundle.includes(url.replace(/\/+$/, '')) || !bundle.includes(key)) {
    throw Error('Supabase production variables were not embedded in the web bundle.');
  }
}

function finalize(root, env) {
  const base = basePath(env.EXPO_WEB_BASE_URL);
  const read = name => fs.readFileSync(path.join(root, name), 'utf8');
  const write = (name, value) => fs.writeFileSync(path.join(root, name), value);
  const index = read('index.html');
  const worker = read('sw.js');
  const { version } = require('../package.json');
  const sha = env.VERCEL_GIT_COMMIT_SHA || env.GITHUB_SHA;
  const fingerprint = crypto.createHash('sha256').update(index).update(worker).digest('hex').slice(0, 20);
  const build = /^[a-f0-9]{40}$/i.test(sha || '') ? sha : fingerprint;
  const scripts = Array.from(index.matchAll(/<script[^>]* src="([^"]+\.js)"/g), m => m[1]);
  if (!scripts.length || !scripts.every(s => s.startsWith(base + '_expo/static/'))) {
    throw Error('Expo script paths do not match the configured web base');
  }
  const bytes = scripts.reduce((total, src) =>
    total + zlib.gzipSync(fs.readFileSync(path.join(root, src.slice(base.length)))).length, 0);
  console.log('Initial web JavaScript (gzip bytes)', bytes);
  if (bytes > 1400000) throw Error('Initial JavaScript exceeded the 1.4 MB gzip budget');
  assertProductionSupabaseBundle(root, env);
  write('index.html', index
    .replace('name="papyrus-base" content="/"', 'name="papyrus-base" content="' + base + '"')
    .replaceAll('href="/icons/', 'href="' + base + 'icons/')
    .replace('href="/manifest.webmanifest"', 'href="' + base + 'manifest.webmanifest"')
    .replaceAll('href="/favicon.png"', 'href="' + base + 'favicon.png"'));
  write('version.json', JSON.stringify({ version, build }, null, 2) + '\n');
  write('sw.js', worker.replace("const BUILD = 'development';", "const BUILD = '" + build + "';"));
}
module.exports = { finalize, basePath };
if (require.main === module) finalize(path.resolve('dist'), process.env);
