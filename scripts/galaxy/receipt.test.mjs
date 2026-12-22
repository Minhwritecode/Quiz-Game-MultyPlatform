import test from 'node:test';
import assert from 'node:assert/strict';
import { settlement, APP, SKU, validPurchaseId } from '../../supabase/functions/galaxy-iap/receipt.mjs';
const session = { owner:'test-user', alias:'unique-alias', mode:'PRODUCTION', purchaseId:'ID12345678901' };
const receipt = {itemId:SKU,packageName:APP,itemType:'Item',consumeYN:'N',mode:'PRODUCTION',
  obfuscatedAccountId:session.alias,paymentId:'P001',status:'success',paymentAmount:'29000'};
test('Galaxy maps a verified receipt without using device-supplied token counts',()=>{
  assert.deepEqual(settlement({...receipt,amount:90000},session),{p_owner:session.owner,
    p_alias:session.alias,p_purchase:session.purchaseId,p_payment:'P001',p_test:false,p_cancel:false,p_consumed:false});
  assert.ok(settlement({...receipt,status:'cancel',consumeYN:'Y'},session).p_cancel);
  assert.ok(settlement({...receipt,mode:'TEST'}, {...session,mode:'TEST'}).p_test);
});
test('Galaxy rejects wrong app, mode, account, item, unresolved charges and malformed receipts',()=>{
  for(const fields of [{mode:'TEST'},{status:'fail'},{status:'pending'},{obfuscatedAccountId:'other'},
    {packageName:'wrong'},{itemId:'VIP'},{itemType:'Subscription'},{paymentId:''},{consumeYN:null},
    {paymentAmount:'0'},{paymentAmount:'NaN'}]) assert.throws(()=>settlement({...receipt,...fields},session));
  assert.throws(()=>settlement(null,session));
  assert.throws(()=>settlement(receipt,{...session,mode:'OFF'}));
  for(const id of ['',null,'&purchaseID=b',{},'a'.repeat(257)]) assert.equal(validPurchaseId(id),false);
});
test('Samsung application identity and permissions are isolated from regular production builds', async()=>{
  const {default:config}=await import('../../app.config.js');
  const before={...process.env};
  try {
    process.env.APP_VARIANT='production';
    delete process.env.PAPYRUS_GALAXY_MODE;
    const regular=config();
    process.env.PAPYRUS_GALAXY_MODE='test';
    const galaxy=config();
    assert.equal(galaxy.android.package,APP);
    const packaging = app => app.plugins.find(p=>p[0]==='expo-build-properties')[1].android.useLegacyPackaging;
    assert.equal(packaging(galaxy),true);
    assert.equal(packaging(regular),undefined);
    assert.ok(galaxy.android.permissions.includes('com.samsung.android.iap.permission.BILLING'));
    assert.notEqual(regular.android.package,APP);
    assert.equal(galaxy.updates.enabled,false);
    process.env.PAPYRUS_GALAXY_MODE='production';
    assert.ok(config().android.versionCode>galaxy.android.versionCode);
  } finally { process.env=before; }
});

test('reconciliation only writes verified cancellations with a matching ledger entry',async()=>{
  const {reconcileOne} = await import('./reconcile.mjs');
  const row={owner_id:session.owner,purchase_id:session.purchaseId,payment_id:receipt.paymentId,test:false,state:'credited'};
  const cancelled=async()=>({...receipt,status:'cancel',consumeYN:'Y'});
  const writes=[];
  const apply=async args=>{writes.push(args);return 'cancelled';};
  assert.equal(await reconcileOne(row,session.alias,cancelled),'wouldCancel');
  assert.equal(await reconcileOne(row,session.alias,async()=>receipt,apply),'pending');
  assert.equal(await reconcileOne({...row,test:true},session.alias,cancelled,apply),'review');
  assert.equal(await reconcileOne({...row,payment_id:'other'},session.alias,cancelled,apply),'review');
  await assert.rejects(reconcileOne(row,'other',cancelled,apply));
  await assert.rejects(reconcileOne(row,session.alias,async()=>{throw Error('offline');},apply));
  assert.deepEqual(writes,[]);
  assert.equal(await reconcileOne(row,session.alias,cancelled,apply),'cancelled');
  assert.deepEqual(writes,[settlement(await cancelled(),session)]);
});

test('Galaxy Android selects the persistent storage adapter',async()=>{
  const {default:resolve} = await import('./metro-storage.cjs');
  assert.match(resolve('/project/file.ts','@/core/database/sqlite','android'),/sqlite\.web\.ts$/);
  assert.equal(resolve('/project/file.ts','@/core/database/sqlite','ios'),null);
});
