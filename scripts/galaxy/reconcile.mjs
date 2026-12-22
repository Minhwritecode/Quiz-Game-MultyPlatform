// Run only on a trusted server with server-side environment variables.
// Read-only by default. Never infer cancellation from a timeout or a missing receipt.
import { createClient } from '@supabase/supabase-js';
import { pathToFileURL } from 'node:url';
import { settlement, validPurchaseId } from '../../supabase/functions/galaxy-iap/receipt.mjs';

export async function reconcileOne(row, alias, readReceipt, applyCancellation) {
  if (!row.owner_id || !alias || row.test !== false || row.state !== 'credited' ||
      !validPurchaseId(row.purchase_id)) return 'review';
  const receipt = await readReceipt(row.purchase_id);
  if (receipt?.paymentId !== row.payment_id) return 'review';
  const args = settlement(receipt, {
    owner:row.owner_id, alias, mode:'PRODUCTION', purchaseId:row.purchase_id,
  });
  if (!args.p_cancel) return args.p_consumed ? 'confirmed' : 'pending';
  if (!applyCancellation) return 'wouldCancel';
  const state = await applyCancellation(args);
  return state === 'cancelled' ? state : 'review';
}

async function lookup(id) {
  const url = new URL('https://iap.samsungapps.com/iap/v6/receipt');
  url.searchParams.set('purchaseID',id);
  const response = await fetch(url,{signal:AbortSignal.timeout(10000),redirect:'error'});
  if (!response.ok) throw Error('Samsung unavailable');
  return response.json();
}

async function main() {
  const {SUPABASE_URL:url,SUPABASE_SERVICE_ROLE_KEY:key} = process.env;
  if (!key || !/^https:\/\/[a-z0-9]+\.supabase\.co$/.test(url)) throw Error('Missing server configuration');
  const write = process.argv[2] === '--apply-cancellations';
  if (process.argv.length > (write ? 3 : 2)) throw Error('Unknown arguments');
  const db = createClient(url,key,{auth:{persistSession:false,autoRefreshToken:false}});
  async function cancel(args) {
    const {data,error} = await db.rpc('galaxy_settle',args);
    if (error) throw Error('Settlement unavailable');
    return data?.state;
  }
  const counts = {confirmed:0,pending:0,wouldCancel:0,cancelled:0,review:0,failed:0};
  let cursor;
  for (;;) {
    let query = db.from('galaxy_receipts').select('purchase_id,payment_id,owner_id,test,state')
      .eq('test',false).eq('state','credited').order('purchase_id').limit(100);
    if (cursor) query = query.gt('purchase_id',cursor);
    const {data,error} = await query;
    if (error) throw Error('Receipt ledger unavailable');
    if (!data.length) break;
    for (const row of data) {
      cursor = row.purchase_id;
      try {
        if (!row.owner_id) { counts.review++; continue; }
        const account = await db.from('galaxy_accounts').select('alias').eq('owner_id',row.owner_id).maybeSingle();
        if (account.error) throw Error('Account mapping unavailable');
        counts[await reconcileOne(row,account.data?.alias,lookup,write ? cancel : null)]++;
      } catch { counts.failed++; }
    }
  }
  console.log({write,...counts});
  if (counts.failed || counts.review || counts.wouldCancel) process.exitCode = 1;
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch(() => { console.error('Reconciliation incomplete. Check server configuration and connectivity.'); process.exitCode = 1; });
}
