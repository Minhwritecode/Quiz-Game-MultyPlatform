import { readPublicSupabaseEnv, resolveSupabaseConfig, validateSupabaseConfig } from './supabaseConfig';

describe('validateSupabaseConfig', () => {
  test('reads Expo public variables through static property access', () => {
    const previousUrl = process.env.EXPO_PUBLIC_SUPABASE_URL;
    const previousKey = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY;
    process.env.EXPO_PUBLIC_SUPABASE_URL = 'https://papyrus.test';
    process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY = 'sb_publishable_test';
    try {
      expect(readPublicSupabaseEnv()).toEqual({
        EXPO_PUBLIC_SUPABASE_URL: 'https://papyrus.test',
        EXPO_PUBLIC_SUPABASE_ANON_KEY: 'sb_publishable_test',
      });
    } finally {
      if (previousUrl === undefined) delete process.env.EXPO_PUBLIC_SUPABASE_URL;
      else process.env.EXPO_PUBLIC_SUPABASE_URL = previousUrl;
      if (previousKey === undefined) delete process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY;
      else process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY = previousKey;
    }
  });

  test('rejects missing env variables', () => {
    const result = validateSupabaseConfig({});
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.reason).toBe('missing');
  });

  test('rejects placeholder Supabase URL from .env.example', () => {
    const result = validateSupabaseConfig({
      EXPO_PUBLIC_SUPABASE_URL: 'https://your-project.supabase.co',
      EXPO_PUBLIC_SUPABASE_ANON_KEY: 'sb_publishable_real_key',
    });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.reason).toBe('placeholder_url');
    expect(resolveSupabaseConfig({
      EXPO_PUBLIC_SUPABASE_URL: 'https://your-project.supabase.co',
      EXPO_PUBLIC_SUPABASE_ANON_KEY: 'sb_publishable_real_key',
    })).toBeNull();
  });

  test('rejects placeholder anon/publishable key', () => {
    const result = validateSupabaseConfig({
      EXPO_PUBLIC_SUPABASE_URL: 'https://abc123.supabase.co',
      EXPO_PUBLIC_SUPABASE_ANON_KEY: 'your-publishable-key',
    });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.reason).toBe('placeholder_key');
  });

  test('rejects malformed URL and URLs with credentials', () => {
    expect(validateSupabaseConfig({
      EXPO_PUBLIC_SUPABASE_URL: 'not-a-url',
      EXPO_PUBLIC_SUPABASE_ANON_KEY: 'sb_publishable_test',
    })).toMatchObject({ ok: false, reason: 'invalid_url' });

    expect(validateSupabaseConfig({
      EXPO_PUBLIC_SUPABASE_URL: 'https://user:pass@abc123.supabase.co',
      EXPO_PUBLIC_SUPABASE_ANON_KEY: 'sb_publishable_test',
    })).toMatchObject({ ok: false, reason: 'invalid_url' });
  });

  test('accepts valid URL and strips trailing slashes', () => {
    const result = validateSupabaseConfig({
      EXPO_PUBLIC_SUPABASE_URL: 'https://papyrus.test///',
      EXPO_PUBLIC_SUPABASE_ANON_KEY: 'sb_publishable_test',
    });
    expect(result).toEqual({
      ok: true,
      config: {
        url: 'https://papyrus.test',
        anonKey: 'sb_publishable_test',
      },
    });
  });
});
