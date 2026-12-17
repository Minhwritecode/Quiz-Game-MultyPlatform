import {useAuthStore} from './useAuthStore';
import type {AuthRepository} from '@/features/auth/domain/repository';

it.each(['SIGNED_OUT','SIGNED_IN'])('a delayed bootstrap cannot replace %s', async event=>{
  const alice={id:'a',displayName:'A'};
  let notify!: Parameters<AuthRepository['onAuthStateChange']>[0];
  const repository={
    onAuthStateChange(listener:typeof notify){ notify=listener;return ()=>{}; },
    getCurrentUser:async()=>alice,
  } as AuthRepository;
  const pending=useAuthStore.getState().bootstrap(repository);
  notify(event==='SIGNED_IN'?{id:'b',displayName:'B'}:null,event);
  await pending;
  expect(useAuthStore.getState().user?.id).toBe(event==='SIGNED_IN'?'b':undefined);
});
