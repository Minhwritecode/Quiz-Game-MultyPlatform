// Only accept navigation targets with a registered Papyrus route and expected parameters.
export function safeNotificationRoute(value:unknown):string|null {
  if (typeof value !== 'string' || value.length>256) return null;
  if (/^\/(?:community|profile|messages|friends|battle|leaderboard|sets|settings)?$/.test(value)) return value;
  if (/^\/(?:post|user)\/[a-zA-Z0-9_-]+$/.test(value)) return value;
  if (/^\/messages\?convId=[a-zA-Z0-9_-]+$/.test(value)) return value;
  if (/^\/(?:battle\?invite|multiplayer\/join\?room)=[A-Za-z0-9]{6}$/.test(value)) return value;
  return null;
}
