import { describe, expect, it } from 'vitest';
import { normalizeUrl } from './url.js';

describe('normalizeUrl', () => {
  it('lowercases scheme and host, keeps path case', () => {
    expect(normalizeUrl('HTTPS://Example.COM/Docs/Intro')).toEqual({ ok: true, url: 'https://example.com/Docs/Intro' });
  });

  it('removes fragment and default ports', () => {
    expect(normalizeUrl('https://example.com:443/a#section')).toEqual({ ok: true, url: 'https://example.com/a' });
    expect(normalizeUrl('http://example.com:80/a')).toEqual({ ok: true, url: 'http://example.com/a' });
  });

  it('keeps non-default ports and meaningful query parameters', () => {
    expect(normalizeUrl('http://example.com:8080/watch?v=abc&t=10')).toEqual({
      ok: true,
      url: 'http://example.com:8080/watch?v=abc&t=10',
    });
  });

  it('drops a trailing slash except for the root path', () => {
    expect(normalizeUrl('https://example.com/blog/')).toEqual({ ok: true, url: 'https://example.com/blog' });
    expect(normalizeUrl('https://example.com/')).toEqual({ ok: true, url: 'https://example.com/' });
  });

  it('trims surrounding whitespace', () => {
    expect(normalizeUrl('  https://example.com/x  ')).toEqual({ ok: true, url: 'https://example.com/x' });
  });

  it('rejects malformed input and non-http schemes', () => {
    expect(normalizeUrl('not a url')).toEqual({ ok: false, error: 'INVALID_URL' });
    expect(normalizeUrl('ftp://example.com/file')).toEqual({ ok: false, error: 'UNSUPPORTED_SCHEME' });
    expect(normalizeUrl('javascript:alert(1)')).toEqual({ ok: false, error: 'UNSUPPORTED_SCHEME' });
  });
});
