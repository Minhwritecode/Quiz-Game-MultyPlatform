import { supabase } from '@/core/network/supabase';
import { onAuthStateChange } from './authRepository';
import { touchCurrentDeviceSession } from './securityCenter';

jest.mock('expo-notifications', () => ({}));
jest.mock('@/features/preferences/data/storage', () => ({
  preferenceStorage: { getItem: async () => 'test-device' },
}));
jest.mock('@/core/network/supabase', () => ({
  supabase: {
    auth: {
      getUser: jest.fn(),
      updateUser: jest.fn(),
      onAuthStateChange: jest.fn(() => ({ data: { subscription: { unsubscribe: jest.fn() } } })),
    },
    from: () => ({
      select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: null }) }) }),
    }),
  },
}));
jest.mock('./securityCenter', () => ({ touchCurrentDeviceSession: jest.fn(async () => ({})) }));
jest.mock('@/features/profile/data/profileCloudSync', () => ({ recordKnownUserAccount: jest.fn() }));

it('publishes new metadata without recursively writing another device heartbeat', async () => {
  const listener = jest.fn();
  const unsubscribe = onAuthStateChange(listener);
  const notify = (supabase!.auth.onAuthStateChange as jest.Mock).mock.calls[0]![0];
  notify('SIGNED_IN', { user: { id: 'a' } });
  expect(touchCurrentDeviceSession).toHaveBeenCalledTimes(1);
  notify('USER_UPDATED', { user: { id: 'a', user_metadata: { full_name: 'Lan' } } });
  await Promise.resolve();
  expect(listener).toHaveBeenCalledWith(expect.objectContaining({ displayName: 'Lan' }), 'USER_UPDATED');
  expect(touchCurrentDeviceSession).toHaveBeenCalledTimes(1);
  unsubscribe();
});

it.each([false, true])('checks revocation (%s) without updating metadata', async (revoked) => {
  const security = jest.requireActual<typeof import('./securityCenter')>('./securityCenter');
  const devices = [{ deviceId: 'test-device', revoked }];
  (supabase!.auth.getUser as jest.Mock).mockResolvedValueOnce({
    data: { user: { id: 'a', user_metadata: { papyrus_security: { devices } } } },
  });
  const result = await security.touchCurrentDeviceSession({ checkOnly: true });
  expect(result.revoked).toBe(revoked);
  expect(supabase!.auth.updateUser).not.toHaveBeenCalled();
});
