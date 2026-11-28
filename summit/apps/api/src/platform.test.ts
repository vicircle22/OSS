import { afterEach, describe, expect, it } from 'vitest';
import { loadConfig } from './config.js';
import { createHarness, VISITOR, type Harness } from './test-utils.js';

let h: Harness | undefined;
afterEach(async () => {
  await h?.close();
  h = undefined;
});

describe('health and metrics', () => {
  it('reports ok with DB status and version', async () => {
    h = await createHarness({ config: { version: 'abc1234' } });
    const res = await h.app.inject({ url: '/health' });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toMatchObject({ status: 'ok', db: 'ok', version: 'abc1234', environment: 'test' });
  });

  it('reports 503 when the database is unreachable', async () => {
    h = await createHarness();
    h.store.ping = async () => {
      throw new Error('down');
    };
    const res = await h.app.inject({ url: '/health' });
    expect(res.statusCode).toBe(503);
    expect(res.json()).toMatchObject({ status: 'degraded', db: 'unreachable' });
  });

  it('exposes Prometheus-style counters', async () => {
    h = await createHarness();
    await h.app.inject({ url: '/health' });
    const res = await h.app.inject({ url: '/metrics' });
    expect(res.headers['content-type']).toContain('text/plain');
    expect(res.body).toMatch(/ai_summit_http_requests_total [1-9]/);
  });

  it('hides internal errors behind a generic 500 and counts them', async () => {
    h = await createHarness();
    h.store.listTags = async () => {
      throw new Error('secret detail');
    };
    const res = await h.app.inject({ url: '/api/v1/tags' });
    expect(res.statusCode).toBe(500);
    expect(res.json().code).toBe('INTERNAL_ERROR');
    expect(res.body).not.toContain('secret');
    expect((await h.app.inject({ url: '/metrics' })).body).toContain('ai_summit_http_errors_5xx_total 1');
  });
});

describe('feature flags and experiment events', () => {
  it('returns sticky flags for a visitor, with targeting from BETA_USERS', async () => {
    h = await createHarness({ config: { betaUsers: [VISITOR] } });
    const a = (await h.app.inject({ url: '/api/v1/flags', headers: { 'x-visitor-id': VISITOR } })).json();
    const b = (await h.app.inject({ url: `/api/v1/flags?visitorId=${VISITOR}` })).json();
    expect(a.flags.summary_layout.variant).toBe(b.flags.summary_layout.variant);
    expect(a.flags.insights_panel).toMatchObject({ enabled: true, reason: 'TARGETED' });
    const other = (await h.app.inject({ url: '/api/v1/flags', headers: { 'x-visitor-id': 'someone-else-01' } })).json();
    expect(other.flags.insights_panel).toMatchObject({ enabled: false, reason: 'ROLLOUT' });
    expect(other.flags.real_llm).toMatchObject({ enabled: false, reason: 'ENVIRONMENT' });
  });

  it('applies FLAG_OVERRIDES at runtime', async () => {
    h = await createHarness({ config: { flagOverrides: 'summary_layout=off,insights_panel=100' } });
    const flags = (await h.app.inject({ url: '/api/v1/flags', headers: { 'x-visitor-id': VISITOR } })).json().flags;
    expect(flags.summary_layout).toMatchObject({ enabled: false, variant: null });
    expect(flags.insights_panel.enabled).toBe(true);
  });

  it('records events with the server-assigned variant and reports conversion per variant', async () => {
    h = await createHarness();
    const visitors = Array.from({ length: 40 }, (_, i) => `visitor-exp-${String(i).padStart(4, '0')}`);
    for (const [i, v] of visitors.entries()) {
      const res = await h.app.inject({ method: 'POST', url: '/api/v1/events', headers: { 'x-visitor-id': v }, payload: { name: 'summary_viewed' } });
      expect(res.statusCode).toBe(202);
      if (i % 2 === 0) await h.app.inject({ method: 'POST', url: '/api/v1/events', headers: { 'x-visitor-id': v }, payload: { name: 'action_completed' } });
    }
    const report = (await h.app.inject({ url: '/api/v1/experiments/summary_layout' })).json();
    const exposed = report.variants.reduce((n: number, v: { exposedVisitors: number }) => n + v.exposedVisitors, 0);
    const converted = report.variants.reduce((n: number, v: { convertedVisitors: number }) => n + v.convertedVisitors, 0);
    expect(exposed).toBe(40);
    expect(converted).toBe(20);
    expect(report.variants.every((v: { exposedVisitors: number }) => v.exposedVisitors > 0)).toBe(true);
    expect(report.variants[0].conversionRate).toBeTypeOf('number');
  });

  it('rejects events without a visitor or with unknown names, and unknown experiments', async () => {
    h = await createHarness();
    expect((await h.app.inject({ method: 'POST', url: '/api/v1/events', payload: { name: 'page_view' } })).statusCode).toBe(400);
    expect(
      (await h.app.inject({ method: 'POST', url: '/api/v1/events', headers: { 'x-visitor-id': VISITOR }, payload: { name: 'hack' } })).statusCode,
    ).toBe(400);
    expect((await h.app.inject({ url: '/api/v1/experiments/unknown' })).statusCode).toBe(404);
    const empty = (await h.app.inject({ url: '/api/v1/experiments/summary_layout' })).json();
    expect(empty.variants[0]).toMatchObject({ exposedVisitors: 0, conversionRate: null });
  });
});

describe('loadConfig', () => {
  it('parses lists and defaults', () => {
    const c = loadConfig({ CORS_ORIGINS: 'https://a.example, https://b.example', BETA_USERS: 'x,,y', RENDER_GIT_COMMIT: '0123456789' });
    expect(c.corsOrigins).toEqual(['https://a.example', 'https://b.example']);
    expect(c.betaUsers).toEqual(['x', 'y']);
    expect(c.version).toBe('0123456');
    expect(c).toMatchObject({ port: 8080, environment: 'development', databaseUrl: null, openaiApiKey: null });
  });
});
