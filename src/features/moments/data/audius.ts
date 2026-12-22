export async function requestAudius(url: string, signal: AbortSignal) {
  const response = await fetch(url + (url.includes('?') ? '&' : '?') + 'app_name=Papyrus', { signal });
  if (!response.ok) throw Error('Audius ' + response.status);
  return (await response.json()).data;
}
