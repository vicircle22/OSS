export type NormalizeUrlResult = { ok: true; url: string } | { ok: false; error: 'INVALID_URL' | 'UNSUPPORTED_SCHEME' };

/**
 * Normalizes a URL for duplicate detection (PRD F-01): lowercase scheme/host,
 * drop fragment, default port and trailing slash; keep query parameters.
 */
export function normalizeUrl(input: string): NormalizeUrlResult {
  let parsed: URL;
  try {
    parsed = new URL(input.trim());
  } catch {
    return { ok: false, error: 'INVALID_URL' };
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return { ok: false, error: 'UNSUPPORTED_SCHEME' };
  }
  parsed.hash = '';
  if (parsed.pathname.length > 1 && parsed.pathname.endsWith('/')) {
    parsed.pathname = parsed.pathname.replace(/\/+$/, '');
  }
  return { ok: true, url: parsed.toString() };
}
