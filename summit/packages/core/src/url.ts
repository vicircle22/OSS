export type NormalizeUrlResult = { ok: true; url: string } | { ok: false; error: 'INVALID_URL' | 'UNSUPPORTED_SCHEME' };

export function normalizeUrl(_input: string): NormalizeUrlResult {
  throw new Error('not implemented');
}
