export type SupabaseConfig = {
  url: string;
  anonKey: string;
};

export type SupabaseConfigFailureReason = 'missing' | 'invalid_url' | 'placeholder_url' | 'placeholder_key';

export type SupabaseConfigResult =
  | { ok: true; config: SupabaseConfig }
  | { ok: false; reason: SupabaseConfigFailureReason; message: string };

const PLACEHOLDER_HOST_PATTERNS = [
  /^your[-_]?project\./i,
  /^your[-_]?supabase\./i,
  /^example\.supabase\.co$/i,
  /^placeholder\./i,
];

const PLACEHOLDER_KEY_PATTERNS = [
  /^your[-_]/i,
  /^placeholder/i,
  /^<.*>$/,
  /^changeme/i,
  /^replace[-_]?me/i,
];

export const SUPABASE_NOT_CONFIGURED_MESSAGE =
  'Chưa cấu hình Supabase hợp lệ (EXPO_PUBLIC_SUPABASE_URL / EXPO_PUBLIC_SUPABASE_ANON_KEY). Bạn vẫn có thể học ở chế độ khách.';

/**
 * Read each Expo public variable directly so Metro can inline them in web/native
 * bundles. Passing the whole `process.env` object prevents Expo substitution.
 */
export function readPublicSupabaseEnv(): Record<string, string | undefined> {
  return {
    EXPO_PUBLIC_SUPABASE_URL: process.env.EXPO_PUBLIC_SUPABASE_URL,
    EXPO_PUBLIC_SUPABASE_ANON_KEY: process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY,
  };
}

export function isPlaceholderSupabaseUrl(rawUrl: string): boolean {
  const trimmed = rawUrl.trim();
  if (!trimmed) return true;
  if (/your[-_]?project|your[-_]?supabase|<[^>]+>/i.test(trimmed)) return true;
  try {
    const parsed = new URL(trimmed);
    return PLACEHOLDER_HOST_PATTERNS.some((pattern) => pattern.test(parsed.hostname));
  } catch {
    return false;
  }
}

export function isPlaceholderSupabaseKey(rawKey: string): boolean {
  const trimmed = rawKey.trim();
  if (!trimmed) return true;
  return PLACEHOLDER_KEY_PATTERNS.some((pattern) => pattern.test(trimmed));
}

export function validateSupabaseConfig(
  env: Record<string, string | undefined> = process.env,
): SupabaseConfigResult {
  const rawUrl = env.EXPO_PUBLIC_SUPABASE_URL?.trim() ?? '';
  const rawKey = env.EXPO_PUBLIC_SUPABASE_ANON_KEY?.trim() ?? '';

  if (!rawUrl || !rawKey) {
    return {
      ok: false,
      reason: 'missing',
      message: SUPABASE_NOT_CONFIGURED_MESSAGE,
    };
  }

  if (isPlaceholderSupabaseUrl(rawUrl)) {
    return {
      ok: false,
      reason: 'placeholder_url',
      message:
        'EXPO_PUBLIC_SUPABASE_URL đang dùng giá trị mẫu (placeholder). Hãy thay bằng URL dự án Supabase thật trong .env rồi khởi động lại Expo.',
    };
  }

  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    return {
      ok: false,
      reason: 'invalid_url',
      message: 'EXPO_PUBLIC_SUPABASE_URL không phải URL hợp lệ.',
    };
  }

  if ((parsed.protocol !== 'https:' && parsed.protocol !== 'http:') || parsed.username || parsed.password) {
    return {
      ok: false,
      reason: 'invalid_url',
      message: 'EXPO_PUBLIC_SUPABASE_URL phải là URL http(s) hợp lệ và không chứa thông tin đăng nhập.',
    };
  }

  if (isPlaceholderSupabaseKey(rawKey)) {
    return {
      ok: false,
      reason: 'placeholder_key',
      message:
        'EXPO_PUBLIC_SUPABASE_ANON_KEY đang dùng giá trị mẫu (placeholder). Hãy thay bằng publishable/anon key thật trong .env rồi khởi động lại Expo.',
    };
  }

  return {
    ok: true,
    config: {
      url: rawUrl.replace(/\/+$/, ''),
      anonKey: rawKey,
    },
  };
}

export function resolveSupabaseConfig(
  env: Record<string, string | undefined> = process.env,
): SupabaseConfig | null {
  const result = validateSupabaseConfig(env);
  return result.ok ? result.config : null;
}
