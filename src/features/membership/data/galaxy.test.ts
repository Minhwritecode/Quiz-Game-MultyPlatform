import { NativeModules } from 'react-native';
import { supabase } from '@/core/network/supabase';
import { galaxyCheckout } from './galaxy';

jest.mock('react-native', () => ({
  Platform:{OS:'android'}, NativeModules:{PapyrusGalaxy:{
    mode:'production', price:jest.fn(), owned:jest.fn(), buy:jest.fn(), consume:jest.fn(),
  }},
}));
jest.mock('@/core/network/supabase', () => ({supabase:{
  auth:{getSession:async()=>({data:{session:{user:{id:'owner'}}}})},
  functions:{invoke:jest.fn()},
}}));

const sdk = NativeModules.PapyrusGalaxy;
const invoke = supabase!.functions.invoke as jest.Mock;
const ok = {data:{enabled:true,account:'alias',owner:'owner',mode:'PRODUCTION'}};
const result = {data:{state:'credited',test:false,owner:'owner',balance:150}};
beforeEach(() => {
  jest.resetAllMocks();
  sdk.price.mockResolvedValue('29.000 ₫');
  sdk.owned.mockResolvedValue([]);
  sdk.buy.mockResolvedValue('purchase-id');
  sdk.consume.mockResolvedValue(true);
  invoke.mockImplementation(async (_name,{body})=>body.action==='status'?ok:result);
});

test('server-disabled and mismatched build modes cannot open the payment sheet',async()=>{
  invoke.mockResolvedValueOnce({data:{enabled:false}});
  expect(await galaxyCheckout('owner',true)).toBeNull();
  invoke.mockResolvedValueOnce({data:{...ok.data,mode:'TEST'}});
  expect(await galaxyCheckout('owner',true)).toBeNull();
  expect(sdk.buy).not.toHaveBeenCalled();
});
test('never consumes until the receipt was verified for this account',async()=>{
  invoke.mockResolvedValueOnce(ok).mockResolvedValueOnce(ok).mockResolvedValueOnce({error:'failed'});
  await expect(galaxyCheckout('owner',true)).rejects.toThrow();
  expect(sdk.consume).not.toHaveBeenCalled();
  await expect(galaxyCheckout('other',true)).rejects.toThrow('account_changed');
});
test('restores unconsumed items instead of charging twice, including after a failed consume',async()=>{
  sdk.owned.mockResolvedValue([{account:'alias',purchaseId:'prior'}]);
  sdk.consume.mockResolvedValueOnce(false);
  await expect(galaxyCheckout('owner',true)).rejects.toThrow('delivery');
  expect(await galaxyCheckout('owner',true)).toMatchObject({restored:true,balance:150});
  expect(sdk.buy).not.toHaveBeenCalled();
});
test('wrong user cannot consume even if they share a phone',async()=>{
  sdk.owned.mockResolvedValue([{account:'other',purchaseId:'prior'}]);
  await expect(galaxyCheckout('owner',true)).rejects.toThrow('other_account');
  expect(sdk.consume).not.toHaveBeenCalled();
});
test('successful checkout uses a server alias and verified balance', async()=>{
  expect(await galaxyCheckout('owner',true)).toMatchObject({restored:false,balance:150});
  expect(sdk.buy).toHaveBeenCalledWith('alias');
  expect(sdk.consume).toHaveBeenCalledWith('purchase-id');
});
