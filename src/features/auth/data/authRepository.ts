import * as Linking from 'expo-linking';
import Constants from 'expo-constants';
import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';
import { AppError, errorMessage, serviceFailure } from '@/core/domain/failure';
import { supabase, supabaseConfigError } from '@/core/network/supabase';
import { readPublicSupabaseEnv, resolveSupabaseConfig, SUPABASE_NOT_CONFIGURED_MESSAGE } from '@/core/network/supabaseConfig';
import type { AppUser, UserRole } from '@/core/domain/models';
import { recordKnownUserAccount } from '@/features/profile/data/profileCloudSync';
import { syncCurrentUserDetailsSignal, toUnpaddedBase64Url, touchCurrentDeviceSession } from './securityCenter';
import type { AuthProvider, AuthRepository } from '../domain/repository';

const VALID_ROLES = new Set<UserRole>(['user', 'moderator', 'admin', 'superadmin']);

function normalizeRole(value: unknown): UserRole {
  return typeof value === 'string' && VALID_ROLES.has(value as UserRole)
    ? (value as UserRole)
    : 'user';
}

function mapUser(
  user: {
    id: string;
    email?: string;
    user_metadata?: Record<string, unknown>;
    app_metadata?: Record<string, unknown>;
  } | null,
  profileOverride?: { display_name?: string | null; avatar_url?: string | null; role?: string | null }
): AppUser | null {
  if (!user) return null;
  const displayName =
    (typeof profileOverride?.display_name === 'string' && profileOverride.display_name.trim()) ||
    (typeof user.user_metadata?.full_name === 'string' && user.user_metadata.full_name.trim()) ||
    (typeof user.user_metadata?.name === 'string' && user.user_metadata.name.trim()) ||
    (typeof user.user_metadata?.display_name === 'string' && user.user_metadata.display_name.trim()) ||
    (user.email ? user.email.split('@')[0] : 'Learner');

  const avatarUrl =
    (typeof profileOverride?.avatar_url === 'string' && profileOverride.avatar_url.trim()) ||
    (typeof user.user_metadata?.avatar_url === 'string' && user.user_metadata.avatar_url.trim()) ||
    (typeof user.user_metadata?.picture === 'string' && user.user_metadata.picture.trim()) ||
    null;

  const role = normalizeRole(
    profileOverride?.role ?? user.app_metadata?.role
  );

  return {
    id: user.id,
    email: user.email,
    displayName: displayName || 'Learner',
    avatarUrl,
    role,
  };
}

async function hydrateProfileFields(
  user: {
    id: string;
    email?: string;
    user_metadata?: Record<string, unknown>;
    app_metadata?: Record<string, unknown>;
  } | null
): Promise<AppUser | null> {
  if (!user) return null;
  if (!supabase) return mapUser(user);
  try {
    const { data } = await supabase
      .from('profiles')
      .select('display_name, avatar_url, role')
      .eq('id', user.id)
      .maybeSingle();
    const mapped = mapUser(
      user,
      (data as { display_name?: string | null; avatar_url?: string | null; role?: string | null } | null) ?? undefined
    );
    if (mapped) {
      const sync = (user.user_metadata?.papyrus_sync as Record<string, unknown> | undefined) ?? {};
      void recordKnownUserAccount({
        id: mapped.id,
        email: mapped.email,
        displayName: mapped.displayName,
        avatarUrl: mapped.avatarUrl ?? null,
        eloRating: Number(sync.eloRating ?? 1200),
        totalScore: Number(sync.totalScore ?? 0),
        gamesPlayed: Number(sync.gamesPlayed ?? 0),
        currentStreak: Number(sync.currentStreak ?? 0),
        role: mapped.role ?? 'user',
        membershipTier: String(sync.membershipTier ?? 'apprentice'),
      });
    }
    return mapped;
  } catch {
    return mapUser(user);
  }
}

function getAuthRedirectUrl(pathname: string): string | undefined {
  if (Platform.OS === 'web') {
    if (typeof window === 'undefined' || !window.location?.origin) return undefined;
    return `${window.location.origin}${pathname}`;
  }
  try {
    return Linking.createURL(pathname);
  } catch {
    return Constants.expoConfig?.scheme === 'papyrus-galaxy' ? 'papyrus-galaxy://auth' : 'papyrus://auth';
  }
}

export async function getCurrentUser(): Promise<AppUser | null> {
  if (!supabase) return null;
  const { data } = await supabase.auth.getSession();
  return hydrateProfileFields(data.session?.user ?? null);
}

export async function signOut(): Promise<void> {
  if (!supabase) return;
  const unregisterPushToken = (async () => {
    try {
      const { data: auth } = await supabase.auth.getUser();
      if (Platform.OS === 'web' && typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
        const registration = await navigator.serviceWorker.getRegistration();
        const subscription = await registration?.pushManager.getSubscription();
        if (auth.user && subscription) {
          await supabase.rpc('unregister_user_web_push_subscription', { p_endpoint: subscription.endpoint });
          await subscription.unsubscribe();
        }
        return;
      }
      const permission = await Notifications.getPermissionsAsync();
      const projectId = Constants.expoConfig?.extra?.eas?.projectId;
      if (auth.user && permission.granted && projectId) {
        const token = await Notifications.getExpoPushTokenAsync({ projectId });
        await supabase.rpc('unregister_user_push_token', { p_token: token.data });
      }
    } catch {
      // Clearing the local auth session must still work if push cleanup is offline.
    }
  })();
  await Promise.race([unregisterPushToken, new Promise<void>((resolve) => setTimeout(resolve, 700))]);
  // Fast local session wipe + bounded remote revoke so slow network NEVER delays Sign Out!
  const remoteSignOut = supabase.auth.signOut({ scope: 'local' }).catch(() => undefined);
  await Promise.race([
    remoteSignOut,
    new Promise<void>((resolve) => setTimeout(resolve, 1200)),
  ]);
}

export async function signInWithPassword(email: string, password: string): Promise<string | null> {
  if (!supabase) return supabaseConfigError ?? SUPABASE_NOT_CONFIGURED_MESSAGE;
  const { error } = await supabase.auth.signInWithPassword({ email, password });
  return error ? errorMessage(serviceFailure(error.status)) : null;
}

export async function signUpWithPassword(email: string, password: string): Promise<string | null> {
  if (!supabase) return supabaseConfigError ?? SUPABASE_NOT_CONFIGURED_MESSAGE;
  const emailRedirectTo = getAuthRedirectUrl('/auth');
  const { data, error } = await supabase.auth.signUp({
    email,
    password,
    options: emailRedirectTo ? { emailRedirectTo } : undefined,
  });
  if (error) {
    if (error.message.includes('rate limit')) {
      return 'Email delivery is temporarily limited. Please wait before trying again.';
    }
    return errorMessage(serviceFailure(error.status));
  }
  if (data.user && !data.session) {
    return 'CONFIRM_EMAIL_REQUIRED';
  }
  return null;
}

export async function resetPasswordForEmail(email: string): Promise<string | null> {
  if (!supabase) return supabaseConfigError ?? SUPABASE_NOT_CONFIGURED_MESSAGE;
  const redirectTo = getAuthRedirectUrl('/auth');
  const { error } = await supabase.auth.resetPasswordForEmail(email, {
    redirectTo,
  });
  if (error) {
    if (error.message.includes('rate limit')) {
      return 'Email rate limit exceeded. Please wait a few minutes before trying again.';
    }
    return errorMessage(serviceFailure(error.status));
  }
  return null;
}

export async function sendMagicLinkEmail(email: string, returnToAdmin = false): Promise<string | null> {
  if (!supabase) return supabaseConfigError ?? SUPABASE_NOT_CONFIGURED_MESSAGE;
  const emailRedirectTo = getAuthRedirectUrl(returnToAdmin ? '/auth?next=%2Fadmin' : '/');
  const { error } = await supabase.auth.signInWithOtp({
    email: email.trim(),
    options: emailRedirectTo ? { emailRedirectTo } : undefined,
  });
  if (error) {
    if (error.message.includes('rate limit')) {
      return ' Tạm thời vượt giới hạn gửi email. Vui lòng thử lại sau ít phút.';
    }
    return errorMessage(serviceFailure(error.status));
  }
  return null;
}

export async function updatePassword(newPassword: string): Promise<string | null> {
  if (!supabase) return supabaseConfigError ?? SUPABASE_NOT_CONFIGURED_MESSAGE;
  const { error } = await supabase.auth.updateUser({ password: newPassword });
  if (error) {
    return errorMessage(serviceFailure(error.status));
  }
  return null;
}

export async function startOAuth(provider: AuthProvider, returnToAdmin = false): Promise<{ url?: string; error?: string }> {
  if (!supabase) return { error: supabaseConfigError ?? SUPABASE_NOT_CONFIGURED_MESSAGE };

  // Pre-flight check Supabase /auth/v1/settings so disabled OAuth providers NEVER navigate
  // the browser to Supabase's raw white JSON 400 error page!
  const config = resolveSupabaseConfig(readPublicSupabaseEnv());
  if (config) {
    try {
      const settingsRes = await fetch(`${config.url}/auth/v1/settings`, {
        headers: { apikey: config.anonKey },
      });
      if (settingsRes.ok) {
        const settingsJson = (await settingsRes.json()) as { external?: Record<string, boolean> };
        if (settingsJson?.external && settingsJson.external[provider] === false) {
          return { error: `PROVIDER_NOT_ENABLED:${provider}` };
        }
      }
    } catch {
      // Proceed to signInWithOAuth if preflight cannot reach settings
    }
  }

  const redirectTo = getAuthRedirectUrl(returnToAdmin ? '/auth?next=%2Fadmin' : '/auth');
  const { data, error } = await supabase.auth.signInWithOAuth({
    provider,
    options: {
      redirectTo,
      skipBrowserRedirect: true,
    },
  });
  if (error) {
    if (error.message.includes('not enabled') || error.message.includes('validation_failed')) {
      return {
        error: `PROVIDER_NOT_ENABLED:${provider}`,
      };
    }
    return { error: errorMessage(serviceFailure(error.status)) };
  }
  return { url: data.url ?? undefined };
}

export function onAuthStateChange(listener: (user: AppUser | null, event?: string) => void): () => void {
  if (!supabase) return () => undefined;
  let revision=0;
  const { data } = supabase.auth.onAuthStateChange((event, session) => {
    const current=++revision;
    const baseUser = mapUser(session?.user ?? null);
    listener(baseUser, event);
    if (session?.user) {
      // A device heartbeat writes Auth metadata, which itself emits USER_UPDATED.
      if (event !== 'USER_UPDATED') void touchCurrentDeviceSession().catch(() => undefined);
      void hydrateProfileFields(session.user).then((enriched) => {
        if (revision===current && enriched?.id===session.user.id) listener(enriched, event);
      });
    }
  });
  return () => {
    revision++;
    data.subscription.unsubscribe();
  };
}

export const authRepository: AuthRepository = {
  getCurrentUser,
  signInWithPassword,
  signUpWithPassword,
  resetPasswordForEmail,
  updatePassword,
  startOAuth,
  signOut,
  onAuthStateChange,
};

export async function updateDisplayName(name: string): Promise<AppUser> {
  const trimmed = name.trim();
  if (trimmed.length < 2 || trimmed.length > 60) {
    throw new AppError('unavailable', 'Tên cần từ 2 đến 60 ký tự.');
  }
  if (!supabase) throw new AppError('unavailable', 'Bạn cần đăng nhập trước.');
  const { data, error } = await supabase.auth.updateUser({ data: { full_name: trimmed } });
  if (error) throw new AppError('unavailable', 'Không lưu được hồ sơ. Kiểm tra kết nối rồi thử lại.');
  if (data.user?.id) {
    await supabase
      .from('profiles')
      .update({ display_name: trimmed }).eq('id', data.user.id)
      .then(() => undefined, () => undefined);
  }
  const user = await hydrateProfileFields(data.user);
  if (!user) throw new AppError('unavailable', 'Vui lòng đăng nhập lại.');
  const secMeta = (data.user?.user_metadata?.papyrus_security as { rpId?: string } | undefined) ?? {};
  void syncCurrentUserDetailsSignal(
    secMeta.rpId || 'papyrus-lyart-five.vercel.app',
    toUnpaddedBase64Url(user.id),
    user.email || user.displayName,
    trimmed
  );
  return user;
}

export async function updateUserAvatar(avatarUrl: string): Promise<AppUser> {
  const trimmed = avatarUrl.trim();
  if (!trimmed || trimmed.length > 180_000) {
    throw new AppError('validation', 'Ảnh đại diện quá lớn hoặc không hợp lệ.');
  }
  if (!supabase) throw new AppError('unavailable', 'Bạn cần đăng nhập để đổi ảnh đại diện.');
  const { data, error } = await supabase.auth.updateUser({ data: { avatar_url: trimmed } });
  if (error) throw new AppError('unavailable', 'Không cập nhật được ảnh đại diện lúc này.');
  if (data.user?.id) {
    await supabase
      .from('profiles')
      .update({ avatar_url: trimmed }).eq('id', data.user.id)
      .then(() => undefined, () => undefined);
  }
  const user = await hydrateProfileFields(data.user);
  if (!user) throw new AppError('unavailable', 'Vui lòng đăng nhập lại.');
  return user;
}
