import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createHarness, fixedAnalyzer, LONG_BODY, VALID_ANALYSIS, VISITOR, type Harness } from './test-utils.js';

let h: Harness;
const headers = { 'x-visitor-id': VISITOR };

beforeAll(async () => {
  h = await createHarness({ analyzer: fixedAnalyzer(VALID_ANALYSIS) });
});
afterAll(async () => h.close());
beforeEach(async () => {
  await h.runner.drain();
  await h.db.exec('TRUNCATE contents, tags, events CASCADE');
});

async function create(payload: object) {
  const res = await h.app.inject({ method: 'POST', url: '/api/v1/contents', headers, payload });
  await h.runner.drain();
  return res;
}

describe('POST /api/v1/contents', () => {
  it('saves text, auto-starts analysis and stores a validated summary', async () => {
    const res = await create({ body: LONG_BODY, category: '개발·활용', tags: ['#Agent'] });
    expect(res.statusCode).toBe(201);
    const { id, jobId } = res.json();
    expect(jobId).toBeTruthy();

    const detail = (await h.app.inject({ url: `/api/v1/contents/${id}` })).json();
    expect(detail.status).toBe('READY');
    expect(detail.inputType).toBe('TEXT');
    expect(detail.title).toBe(`${LONG_BODY.slice(0, 60)}…`);
    expect(detail.summary.headline).toBe('MCP 서버 구현 방법');
    expect(detail.summary.provider).toBe('fixed');
    expect(detail.actionItems).toHaveLength(2);
    // invented link is dropped; link from the body is kept
    expect(detail.actionItems.map((a: { referenceUrl: string | null }) => a.referenceUrl)).toEqual(['https://example.com/mcp', null]);
    expect(detail.tags).toEqual([
      { name: 'agent', origin: 'USER' },
      { name: 'mcp', origin: 'AI' },
      { name: '개발', origin: 'AI' },
    ]);
    expect(detail.progress).toEqual({ completed: 0, total: 2, percent: 0, label: '0/2' });

    const job = (await h.app.inject({ url: `/api/v1/analysis-jobs/${jobId}` })).json();
    expect(job).toMatchObject({ status: 'READY', attempt: 1 });
  });

  it('keeps a link-only item as NEEDS_TEXT without starting analysis', async () => {
    const res = await create({ sourceUrl: 'https://Example.com/post/#top' });
    expect(res.statusCode).toBe(201);
    expect(res.json()).toMatchObject({ status: 'NEEDS_TEXT', jobId: null });
    const detail = (await h.app.inject({ url: `/api/v1/contents/${res.json().id}` })).json();
    expect(detail).toMatchObject({ inputType: 'URL', source: 'example.com', title: 'example.com/post', sourceUrl: 'https://Example.com/post/#top' });
  });

  it('rejects duplicate URLs after normalization and points to the existing item', async () => {
    const first = await create({ sourceUrl: 'https://example.com/a', title: '원본' });
    const dup = await create({ sourceUrl: 'HTTPS://EXAMPLE.com:443/a/#x' });
    expect(dup.statusCode).toBe(409);
    expect(dup.json()).toMatchObject({ code: 'DUPLICATE_URL', existingContentId: first.json().id, existingTitle: '원본' });
  });

  it('returns field errors for invalid input', async () => {
    const res = await create({ sourceUrl: 'ftp://x', body: '짧다', category: '없는분류', tags: 'x', title: 'x'.repeat(201) });
    expect(res.statusCode).toBe(400);
    expect(Object.keys(res.json().fieldErrors).sort()).toEqual(['body', 'category', 'sourceUrl', 'tags', 'title']);
    const empty = await create({});
    expect(empty.json().fieldErrors).toEqual({ body: 'URL 또는 본문 중 하나는 입력해 주세요.' });
    const tooLong = await create({ body: 'a'.repeat(20001) });
    expect(tooLong.json().fieldErrors.body).toContain('이하');
  });

  it('returns a generic error for malformed JSON', async () => {
    const res = await h.app.inject({ method: 'POST', url: '/api/v1/contents', headers: { 'content-type': 'application/json' }, payload: '{bad' });
    expect(res.statusCode).toBe(400);
    expect(res.json().code).toBe('BAD_REQUEST');
  });
});

describe('listing, search and filters', () => {
  beforeEach(async () => {
    await create({ title: 'RAG 파이프라인', body: `${LONG_BODY} RAG 검색 증강`, category: '개발·활용', tags: ['rag'] });
    await create({ title: '모델 뉴스', sourceUrl: 'https://news.example/model', category: '뉴스·트렌드' });
    await create({ title: '50% 할인_소식', body: '특수문자 검색 테스트용 본문이다. 충분히 긴 문장을 넣는다.', category: '학습' });
  });

  it('lists newest first with progress and paging metadata', async () => {
    const res = (await h.app.inject({ url: '/api/v1/contents?size=2' })).json();
    expect(res.total).toBe(3);
    expect(res.items).toHaveLength(2);
    expect(res.items[0].title).toBe('50% 할인_소식');
    expect(res).toMatchObject({ page: 1, size: 2 });
    const page2 = (await h.app.inject({ url: '/api/v1/contents?size=2&page=2' })).json();
    expect(page2.items).toHaveLength(1);
  });

  it('searches title, body, summary and tags, combined with AND filters', async () => {
    const q = async (qs: string) => (await h.app.inject({ url: `/api/v1/contents?${qs}` })).json().items.map((i: { title: string }) => i.title);
    expect(await q('q=rag')).toEqual(['RAG 파이프라인']);
    expect(await q('q=' + encodeURIComponent('MCP 서버'))).toEqual(['50% 할인_소식', 'RAG 파이프라인']);
    expect(await q('q=rag&category=' + encodeURIComponent('뉴스·트렌드'))).toEqual([]);
    expect(await q('status=NEEDS_TEXT')).toEqual(['모델 뉴스']);
    expect(await q('tag=%23RAG')).toEqual(['RAG 파이프라인']);
    expect(await q('q=' + encodeURIComponent('50%'))).toEqual(['50% 할인_소식']);
  });

  it('validates paging and status parameters', async () => {
    expect((await h.app.inject({ url: '/api/v1/contents?page=0' })).statusCode).toBe(400);
    expect((await h.app.inject({ url: '/api/v1/contents?size=101' })).statusCode).toBe(400);
    expect((await h.app.inject({ url: '/api/v1/contents?status=NOPE' })).statusCode).toBe(400);
  });

  it('lists tags with counts', async () => {
    const tags = (await h.app.inject({ url: '/api/v1/tags' })).json().items;
    expect(tags).toContainEqual({ name: 'rag', count: 1 });
  });
});

describe('editing and deleting', () => {
  it('marks the analysis stale when the body changes and keeps the old summary', async () => {
    const { id } = (await create({ body: LONG_BODY })).json();
    const res = await h.app.inject({ method: 'PATCH', url: `/api/v1/contents/${id}`, payload: { body: `${LONG_BODY} 추가 문장.` } });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toMatchObject({ analysisStale: true, bodyVersion: 2, status: 'READY' });
    expect(res.json().summary.bodyVersion).toBe(1);
  });

  it('does not mark stale for metadata-only edits and replaces user tags', async () => {
    const { id } = (await create({ body: LONG_BODY, tags: ['old'] })).json();
    const res = await h.app.inject({
      method: 'PATCH',
      url: `/api/v1/contents/${id}`,
      payload: { title: '새 제목', category: '학습', tags: ['new'] },
    });
    expect(res.json()).toMatchObject({ title: '새 제목', category: '학습', analysisStale: false, bodyVersion: 1 });
    expect(res.json().tags.filter((t: { origin: string }) => t.origin === 'USER')).toEqual([{ name: 'new', origin: 'USER' }]);
  });

  it('lets a NEEDS_TEXT item receive a body, then analyze on request', async () => {
    const { id } = (await create({ sourceUrl: 'https://example.com/needs' })).json();
    const noBody = await h.app.inject({ method: 'POST', url: `/api/v1/contents/${id}/analysis` });
    expect(noBody.statusCode).toBe(422);
    const patched = await h.app.inject({ method: 'PATCH', url: `/api/v1/contents/${id}`, payload: { body: LONG_BODY } });
    expect(patched.json().status).toBe('SAVED');
    const started = await h.app.inject({ method: 'POST', url: `/api/v1/contents/${id}/analysis` });
    expect(started.statusCode).toBe(202);
    await h.runner.drain();
    expect((await h.app.inject({ url: `/api/v1/contents/${id}` })).json().status).toBe('READY');
  });

  it('checks duplicates when the URL changes and allows clearing it', async () => {
    await create({ sourceUrl: 'https://example.com/taken' });
    const { id } = (await create({ sourceUrl: 'https://example.com/mine' })).json();
    const dup = await h.app.inject({ method: 'PATCH', url: `/api/v1/contents/${id}`, payload: { sourceUrl: 'https://example.com/taken/' } });
    expect(dup.statusCode).toBe(409);
    const same = await h.app.inject({ method: 'PATCH', url: `/api/v1/contents/${id}`, payload: { sourceUrl: 'https://example.com/mine#a' } });
    expect(same.statusCode).toBe(200);
    const cleared = await h.app.inject({ method: 'PATCH', url: `/api/v1/contents/${id}`, payload: { sourceUrl: '' } });
    expect(cleared.json().sourceUrl).toBeNull();
    const bad = await h.app.inject({ method: 'PATCH', url: `/api/v1/contents/${id}`, payload: { title: '  ' } });
    expect(bad.statusCode).toBe(400);
  });

  it('deletes content with its actions and returns 404 afterwards', async () => {
    const { id } = (await create({ body: LONG_BODY })).json();
    expect((await h.app.inject({ method: 'DELETE', url: `/api/v1/contents/${id}` })).statusCode).toBe(204);
    expect((await h.app.inject({ url: `/api/v1/contents/${id}` })).statusCode).toBe(404);
    expect((await h.app.inject({ url: '/api/v1/action-items' })).json().items).toEqual([]);
    expect((await h.app.inject({ method: 'DELETE', url: `/api/v1/contents/${id}` })).statusCode).toBe(404);
  });

  it('returns 404 for unknown or malformed IDs', async () => {
    const missing = '00000000-0000-4000-8000-000000000000';
    expect((await h.app.inject({ url: '/api/v1/contents/not-a-uuid' })).statusCode).toBe(404);
    expect((await h.app.inject({ method: 'PATCH', url: '/api/v1/contents/nope', payload: {} })).statusCode).toBe(404);
    expect((await h.app.inject({ method: 'PATCH', url: `/api/v1/contents/${missing}`, payload: { title: 'x' } })).statusCode).toBe(404);
    expect((await h.app.inject({ method: 'POST', url: `/api/v1/contents/${missing}/analysis` })).statusCode).toBe(404);
    expect((await h.app.inject({ url: `/api/v1/analysis-jobs/${missing}` })).statusCode).toBe(404);
  });
});
