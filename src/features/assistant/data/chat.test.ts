import { fetch } from 'expo/fetch';
import { askPapybot } from './chat';
import { supabase } from '@/core/network/supabase';
jest.mock('expo/fetch',()=>({fetch:jest.fn()}));
jest.mock('@/core/network/supabase',()=>({supabase:{auth:{getSession:jest.fn()},functions:{invoke:jest.fn()}}}));
const session=supabase!.auth.getSession as jest.Mock;
const invoke=supabase!.functions.invoke as jest.Mock;
beforeEach(()=>{jest.clearAllMocks();session.mockResolvedValue({data:{session:{access_token:'test'}}});});
it('rejects guests before invoking AI',async()=>{
 session.mockResolvedValue({data:{session:null}});
 await expect(askPapybot([{role:'user',content:'Hi'}],'/sets',undefined,new AbortController().signal)).rejects.toThrow('Đăng nhập');
 expect(invoke).not.toHaveBeenCalled();
});
it('sends conversation and extracted document together',async()=>{
 invoke.mockResolvedValue({data:{answer:'Answer'},error:null});
 const messages=[{role:'user' as const,content:'Question'}];
 await expect(askPapybot(messages,'/sets','Document text',new AbortController().signal)).resolves.toBe('Answer');
 expect(invoke).toHaveBeenCalledWith('papybot',expect.objectContaining({body:{messages,context:'/sets',document:'Document text'}}));
});
it('preserves server quota error for the UI',async()=>{
 invoke.mockResolvedValue({error:{context:{status:429,json:async()=>({error:'secret server internals'})}}});
 await expect(askPapybot([{role:'user',content:'Hi'}],'/',undefined,new AbortController().signal)).rejects.toThrow('hết lượt');
});

describe('secondary AI service', () => {
  const messages = [{ role: 'user' as const, content: 'Explain the tides in simple terms' }];
  const keys = ['EXPO_PUBLIC_API_ORIGIN', 'EXPO_PUBLIC_ALLOW_AI_ATTACHMENT_FALLBACK'];
  const initial = { ...process.env };
  beforeEach(() => {
    process.env.EXPO_PUBLIC_API_ORIGIN = 'https://example.test';
    process.env.EXPO_PUBLIC_ALLOW_AI_ATTACHMENT_FALLBACK = 'false';
  });
  afterEach(() => {
    for (const key of keys) {
      if (initial[key] === undefined) delete process.env[key];
      else process.env[key] = initial[key];
    }
  });

  it.each([401, 403, 429])('does not retry a %i rejection elsewhere', async status => {
    invoke.mockResolvedValue({ error: { context: { status } } });
    await expect(askPapybot(messages, '/', undefined, new AbortController().signal)).rejects.toThrow();
    expect(fetch).not.toHaveBeenCalled();
  });

  it('keeps attachments local on a primary service outage unless explicitly enabled', async () => {
    invoke.mockResolvedValue({ error: { context: { status: 503 } } });
    const signal = new AbortController().signal;
    await askPapybot(messages, '/', 'Tides', signal);
    await askPapybot(messages, '/', undefined, signal, undefined, undefined, undefined,
      { mimeType: 'image/png', data: 'encoded-image' });
    expect(fetch).not.toHaveBeenCalled();
    process.env.EXPO_PUBLIC_ALLOW_AI_ATTACHMENT_FALLBACK = 'true';
    (fetch as jest.Mock).mockResolvedValue({ ok: true, json: async () => ({ answer: 'Remote reply' }) });
    await expect(askPapybot(messages, '/', 'Tides', signal)).resolves.toEqual('Remote reply');
    expect(fetch).toHaveBeenCalledWith('https://example.test/api/papybot', expect.objectContaining({
      body: expect.stringContaining('Tides'),
    }));
  });
});
