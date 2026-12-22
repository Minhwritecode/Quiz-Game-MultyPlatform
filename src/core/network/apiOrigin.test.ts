import { resolveApiOrigin } from './apiOrigin';

it('keeps web requests on the current host unless a separate API origin is configured', () => {
  expect(resolveApiOrigin(undefined, 'http://localhost:8081')).toBe('http://localhost:8081');
  expect(resolveApiOrigin('https://api.example.org/', 'https://site.example.org')).toBe('https://api.example.org');
  expect(() => resolveApiOrigin()).toThrow();
});

it.each(['https://a.example.org/user', 'http://example.org', 'https://example.org?key=x',
  'https://user@example.org', '//example.org', 'https://example.org/#x'])('rejects invalid API origin %s', (value) => {
  expect(() => resolveApiOrigin(value, 'https://app.example.org')).toThrow();
});
