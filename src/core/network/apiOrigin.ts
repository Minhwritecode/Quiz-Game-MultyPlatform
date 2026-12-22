import { Platform } from 'react-native';

type Endpoint = '/api/music' | '/api/papybot' | '/api/search' | '/api/webauthn';

// Never infer a hosted backend from a document URL or from a different build variant.
export function resolveApiOrigin(configured?: string, browserOrigin?: string): string {
  if (!configured?.trim()) {
    if (browserOrigin && /^https?:\/\//.test(browserOrigin)) return browserOrigin;
    throw new Error('Papyrus API origin is not configured');
  }
  const url = new URL(configured.trim());
  if (url.protocol !== 'https:' || url.username || url.password || url.search || url.hash || url.pathname !== '/') {
    throw new Error('Expected an HTTPS origin for the Papyrus API');
  }
  return url.origin;
}

export function papyrusApi(path: Endpoint, origin?: string): string {
  const browser = Platform.OS === 'web' && typeof window !== 'undefined' ? window.location?.origin : undefined;
  return resolveApiOrigin(origin?.trim() || process.env.EXPO_PUBLIC_API_ORIGIN, browser) + path;
}
