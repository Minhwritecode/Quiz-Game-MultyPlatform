import { supabase } from '@/core/network/supabase';

/** Checks the current Supabase identity and its server-owned profile role. */
export async function verifyCurrentUserIsSuperadmin(): Promise<boolean> {
  if (!supabase) return false;
  const { data: authData, error: authError } = await supabase.auth.getUser();
  const user = authData.user;
  if (authError || !user) return false;
  const { data, error } = await supabase
    .from('profiles')
    .select('role,account_status,is_suspended')
    .eq('id', user.id)
    .maybeSingle();
  return !error && data?.role === 'superadmin' && !data.is_suspended && data.account_status==='active' &&
    (await supabase.auth.getSession()).data.session?.user.id===user.id;
}
