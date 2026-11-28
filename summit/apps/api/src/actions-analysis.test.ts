import { afterEach, describe, expect, it } from 'vitest';
import { AnalyzerError } from './llm.js';
import { createHarness, fixedAnalyzer, LONG_BODY, VALID_ANALYSIS, VISITOR, type Harness } from './test-utils.js';

let h: Harness | undefined;
afterEach(async () => {
  await h?.close();
  h = undefined;
});

async function saveAndAnalyze(harness: Harness, body = LONG_BODY) {
  const res = await harness.app.inject({ method: 'POST', url: '/api/v1/contents', headers: { 'x-visitor-id': VISITOR }, payload: { body } });
  await harness.runner.drain();
  return res.json().id as string;
}

const detail = async (harness: Harness, id: string) => (await harness.app.inject({ url: `/api/v1/contents/${id}` })).json();

describe('action items', () => {
  it('completes, uncompletes and keeps progress consistent across views', async () => {
    h = await createHarness({ analyzer: fixedAnalyzer(VALID_ANALYSIS) });
    const id = await saveAndAnalyze(h);
    const [first] = (await detail(h, id)).actionItems;

    const done = await h.app.inject({ method: 'PATCH', url: `/api/v1/action-items/${first.id}`, payload: { isCompleted: true } });
    expect(done.json()).toMatchObject({ isCompleted: true });
    const completedAt = done.json().completedAt;
    expect(completedAt).toBeTruthy();

    const again = await h.app.inject({ method: 'PATCH', url: `/api/v1/action-items/${first.id}`, payload: { isCompleted: true } });
    expect(again.json().completedAt).toBe(completedAt);

    expect((await detail(h, id)).progress.label).toBe('1/2');
    expect((await h.app.inject({ url: '/api/v1/contents' })).json().items[0].progress.label).toBe('1/2');
    const board = (await h.app.inject({ url: '/api/v1/action-items?completed=true' })).json().items;
    expect(board).toHaveLength(1);
    expect(board[0].contentTitle).toBe(`${LONG_BODY.slice(0, 60)}…`);

    const undone = await h.app.inject({ method: 'PATCH', url: `/api/v1/action-items/${first.id}`, payload: { isCompleted: false } });
    expect(undone.json()).toMatchObject({ isCompleted: false, completedAt: null });
  });

  it('edits and deletes actions, showing no-action state without division by zero', async () => {
    h = await createHarness({ analyzer: fixedAnalyzer(VALID_ANALYSIS) });
    const id = await saveAndAnalyze(h);
    const items = (await detail(h, id)).actionItems;
    const edited = await h.app.inject({ method: 'PATCH', url: `/api/v1/action-items/${items[0].id}`, payload: { title: ' 새 행동 ', description: '설명' } });
    expect(edited.json()).toMatchObject({ title: '새 행동', description: '설명' });
    const invalid = await h.app.inject({ method: 'PATCH', url: `/api/v1/action-items/${items[0].id}`, payload: { title: '', isCompleted: 'yes' } });
    expect(Object.keys(invalid.json().fieldErrors)).toEqual(['title', 'isCompleted']);
    for (const item of items) expect((await h.app.inject({ method: 'DELETE', url: `/api/v1/action-items/${item.id}` })).statusCode).toBe(204);
    expect((await detail(h, id)).progress).toEqual({ completed: 0, total: 0, percent: 0, label: '행동 없음' });
    expect((await h.app.inject({ method: 'DELETE', url: `/api/v1/action-items/${items[0].id}` })).statusCode).toBe(404);
    expect((await h.app.inject({ method: 'PATCH', url: '/api/v1/action-items/bad', payload: {} })).statusCode).toBe(404);
    expect((await h.app.inject({ url: `/api/v1/action-items?contentId=${id}&completed=false` })).json().items).toEqual([]);
  });

  it('keeps completed actions and replaces incomplete ones on re-analysis', async () => {
    h = await createHarness({ analyzer: fixedAnalyzer(VALID_ANALYSIS) });
    const id = await saveAndAnalyze(h);
    const [first] = (await detail(h, id)).actionItems;
    await h.app.inject({ method: 'PATCH', url: `/api/v1/action-items/${first.id}`, payload: { isCompleted: true } });
    await h.app.inject({ method: 'POST', url: `/api/v1/contents/${id}/analysis` });
    await h.runner.drain();
    const after = await detail(h, id);
    expect(after.actionItems).toHaveLength(3);
    expect(after.actionItems.filter((a: { isCompleted: boolean }) => a.isCompleted).map((a: { id: string }) => a.id)).toEqual([first.id]);
  });
});

describe('analysis failures and recovery', () => {
  it('fails with INVALID_RESPONSE when the model output breaks the contract, keeping the content', async () => {
    h = await createHarness({ analyzer: fixedAnalyzer('{"headline": ""}') });
    const id = await saveAndAnalyze(h);
    expect(await detail(h, id)).toMatchObject({ status: 'FAILED', errorCode: 'INVALID_RESPONSE', body: LONG_BODY, summary: null });
  });

  it('retries a transient error once and then succeeds', async () => {
    let calls = 0;
    h = await createHarness({
      analyzer: fixedAnalyzer(() => {
        calls += 1;
        if (calls === 1) throw new AnalyzerError('LLM_RATE_LIMITED', true);
        return VALID_ANALYSIS;
      }),
    });
    const id = await saveAndAnalyze(h);
    expect(calls).toBe(2);
    expect((await detail(h, id)).status).toBe('READY');
  });

  it('does not retry permanent errors and records the code', async () => {
    let calls = 0;
    h = await createHarness({
      analyzer: fixedAnalyzer(() => {
        calls += 1;
        throw new AnalyzerError('LLM_AUTH', false);
      }),
    });
    const id = await saveAndAnalyze(h);
    expect(calls).toBe(1);
    expect(await detail(h, id)).toMatchObject({ status: 'FAILED', errorCode: 'LLM_AUTH' });
  });

  it('maps unexpected exceptions to LLM_UNAVAILABLE', async () => {
    h = await createHarness({
      analyzer: fixedAnalyzer(() => {
        throw new Error('boom');
      }),
    });
    const id = await saveAndAnalyze(h);
    expect((await detail(h, id)).errorCode).toBe('LLM_UNAVAILABLE');
  });

  it('returns the same job for duplicate analysis requests', async () => {
    let release: () => void = () => {};
    const gate = new Promise<void>((r) => (release = r));
    h = await createHarness({
      analyzer: fixedAnalyzer(async () => {
        await gate;
        return VALID_ANALYSIS;
      }),
    });
    const res = await h.app.inject({ method: 'POST', url: '/api/v1/contents', headers: { 'x-visitor-id': VISITOR }, payload: { body: LONG_BODY } });
    const { id, jobId } = res.json();
    const again = await h.app.inject({ method: 'POST', url: `/api/v1/contents/${id}/analysis` });
    expect(again.json().jobId).toBe(jobId);
    expect((await detail(h, id)).activeJobId).toBe(jobId);
    release();
    await h.runner.drain();
  });

  it('discards results computed for an outdated body', async () => {
    let release: () => void = () => {};
    const gate = new Promise<void>((r) => (release = r));
    h = await createHarness({
      analyzer: fixedAnalyzer(async () => {
        await gate;
        return VALID_ANALYSIS;
      }),
    });
    const { id, jobId } = (
      await h.app.inject({ method: 'POST', url: '/api/v1/contents', headers: { 'x-visitor-id': VISITOR }, payload: { body: LONG_BODY } })
    ).json();
    await new Promise((r) => setTimeout(r, 20));
    await h.app.inject({ method: 'PATCH', url: `/api/v1/contents/${id}`, payload: { body: `${LONG_BODY} 변경됨.` } });
    release();
    await h.runner.drain();
    expect((await h.app.inject({ url: `/api/v1/analysis-jobs/${jobId}` })).json()).toMatchObject({ status: 'FAILED', errorCode: 'STALE_BODY' });
    expect(await detail(h, id)).toMatchObject({ summary: null, status: 'FAILED', errorCode: 'STALE_BODY' });
  });

  it('does not recreate results for content deleted during analysis', async () => {
    let release: () => void = () => {};
    const gate = new Promise<void>((r) => (release = r));
    h = await createHarness({
      analyzer: fixedAnalyzer(async () => {
        await gate;
        return VALID_ANALYSIS;
      }),
    });
    const { id } = (
      await h.app.inject({ method: 'POST', url: '/api/v1/contents', headers: { 'x-visitor-id': VISITOR }, payload: { body: LONG_BODY } })
    ).json();
    await new Promise((r) => setTimeout(r, 20));
    await h.app.inject({ method: 'DELETE', url: `/api/v1/contents/${id}` });
    release();
    await h.runner.drain();
    expect((await h.app.inject({ url: '/api/v1/action-items' })).json().items).toEqual([]);
  });

  it('marks interrupted jobs as FAILED on startup recovery', async () => {
    h = await createHarness({ config: { flagOverrides: 'auto_analysis=off' } });
    const { id, status, jobId } = (
      await h.app.inject({ method: 'POST', url: '/api/v1/contents', headers: { 'x-visitor-id': VISITOR }, payload: { body: LONG_BODY } })
    ).json();
    expect({ status, jobId }).toEqual({ status: 'SAVED', jobId: null });
    await h.store.enqueueAnalysis(id);
    expect(await h.store.recoverStaleJobs(0)).toBe(1);
    expect(await detail(h, id)).toMatchObject({ status: 'FAILED', errorCode: 'INTERRUPTED' });
  });

  it('uses the offline mock analyzer when no OpenAI key is configured', async () => {
    h = await createHarness();
    const id = await saveAndAnalyze(h);
    const d = await detail(h, id);
    expect(d.status).toBe('READY');
    expect(d.summary.provider).toBe('mock');
  });
});
