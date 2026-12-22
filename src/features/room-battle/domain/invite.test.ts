import { parseRoomInvite, roomInvite } from './invite';
it('accepts room codes and Papyrus invites',()=>{expect(parseRoomInvite(' abc123 ')).toBe('ABC123');expect(parseRoomInvite('papyrus://battle?code=AB12CD')).toBe('AB12CD');});
it('rejects other apps, hosts and malformed codes',()=>{for(const input of ['https://evil.test?code=ABC123','papyrus://settings?code=ABC123','papyrus://battle?code=TOOLONG','javascript:alert(1)'])expect(parseRoomInvite(input)).toBeNull();});

it('preserves the production, Galaxy, development and preview schemes',()=>{for(const scheme of ['papyrus','papyrus-dev','papyrus-preview','papyrus-galaxy']){const url = roomInvite('ABC123',scheme); expect(url).toBe(`${scheme}://battle?code=ABC123`); expect(parseRoomInvite(url)).toBe('ABC123');}});
