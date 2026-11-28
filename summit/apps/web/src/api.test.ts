import { describe, expect, it, vi } from 'vitest';
import { ApiError, createApi } from './api';

function fakeFetch(status: number, body?: unknown) {
  return vi.fn(async () => new Response(body === undefined ? null : JSON.stringify(body), { status }));
}

describe('createApi', () => {
  it('sends the visitor header and builds query strings without empty values', async () => {
    const f = fakeFetch(200, { items: [], total: 0 });
    const api = createApi({ baseUrl: 'http://api', visitorId: 'visitor-1234', fetchImpl: f });
    await api.listContents({ q: 'rag', category: '', page: 2 });
    const [url, init] = f.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('http://api/api/v1/contents?q=rag&page=2');
    expect(init.headers).toEqual({ 'x-visitor-id': 'visitor-1234' });
  });

  it('serializes JSON bodies for writes', async () => {
    const f = fakeFetch(201, { id: 'x' });
    const api = createApi({ baseUrl: '', visitorId: 'v', fetchImpl: f });
    await api.createContent({ body: '본문', category: '미분류', tags: [] });
    const init = (f.mock.calls[0] as unknown as [string, RequestInit])[1];
    expect(init.method).toBe('POST');
    expect(init.headers).toMatchObject({ 'content-type': 'application/json' });
    expect(JSON.parse(String(init.body))).toEqual({ body: '본문', category: '미분류', tags: [] });
  });

  it('returns undefined for 204 responses', async () => {
    const api = createApi({ baseUrl: '', visitorId: 'v', fetchImpl: fakeFetch(204) });
    await expect(api.deleteContent('id')).resolves.toBeUndefined();
  });

  it('throws ApiError with the server body on failure', async () => {
    const body = { code: 'DUPLICATE_URL', message: '이미 저장된 링크입니다.', fieldErrors: {}, existingContentId: 'old' };
    const api = createApi({ baseUrl: '', visitorId: 'v', fetchImpl: fakeFetch(409, body) });
    const err = await api.createContent({ category: '미분류', tags: [] }).catch((e) => e);
    expect(err).toBeInstanceOf(ApiError);
    expect(err.status).toBe(409);
    expect(err.body.existingContentId).toBe('old');
  });

  it('reports unreadable error bodies as NETWORK errors', async () => {
    const f = vi.fn(async () => new Response('<html>', { status: 502 }));
    const api = createApi({ baseUrl: '', visitorId: 'v', fetchImpl: f });
    await expect(api.listTags()).rejects.toMatchObject({ status: 502, body: { code: 'NETWORK' } });
  });

  it('never throws from track, even when the server is down', async () => {
    const api = createApi({ baseUrl: '', visitorId: 'v', fetchImpl: vi.fn(async () => Promise.reject(new TypeError('offline'))) });
    await expect(api.track('page_view')).resolves.toBeUndefined();
  });

  it('maps action filters to query parameters', async () => {
    const f = fakeFetch(200, { items: [] });
    const api = createApi({ baseUrl: '', visitorId: 'v', fetchImpl: f });
    await api.listActions(true);
    await api.listActions();
    expect(f.mock.calls.map((c) => (c as unknown as [string])[0])).toEqual(['/api/v1/action-items?completed=true', '/api/v1/action-items']);
  });
});
