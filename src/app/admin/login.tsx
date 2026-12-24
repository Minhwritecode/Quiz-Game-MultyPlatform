import { Redirect } from 'expo-router';

/** Direct shortcut for signing in and returning to the protected admin portal. */
export default function AdminLoginShortcut() {
  return <Redirect href={{ pathname: '/auth', params: { next: '/admin' } }} />;
}
