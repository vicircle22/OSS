import cors from '@fastify/cors';
import { evaluateFlags, normalizeUrl, parseFlagOverrides, type FlagEvaluation } from '@vicircle22/ai-summit-core';
import Fastify, { type FastifyInstance, type FastifyReply, type FastifyRequest } from 'fastify';
import type { Config } from './config.js';
import { flagDefinitions, SUMMARY_LAYOUT_EXPERIMENT } from './flags.js';
import { MockAnalyzer, OpenAIAnalyzer, type Analyzer } from './llm.js';
import { AnalysisRunner } from './runner.js';
import type { ContentPatch, Store } from './store.js';

export const CATEGORIES = ['미분류', '개발·활용', '모델·연구', '뉴스·트렌드', '학습'] as const;
export const EVENT_NAMES = ['page_view', 'content_saved', 'analysis_requested', 'summary_viewed', 'action_completed', 'action_uncompleted'] as const;
const STATUSES = ['SAVED', 'EXTRACTING', 'NEEDS_TEXT', 'QUEUED', 'ANALYZING', 'READY', 'FAILED'];
const BODY_MIN = 30;
const BODY_MAX = 20000;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const VISITOR = /^[A-Za-z0-9_-]{8,64}$/;

export interface AppDeps {
  store: Store;
  config: Config;
  /** Overrides analyzer selection (tests). */
  analyzer?: Analyzer;
  retryDelayMs?: number;
}

type Body = Record<string, unknown>;

function apiError(reply: FastifyReply, status: number, code: string, message: string, extra: object = {}) {
  return reply.status(status).send({ code, message, fieldErrors: {}, ...extra });
}

function fieldError(reply: FastifyReply, fieldErrors: Record<string, string>) {
  return reply.status(400).send({ code: 'VALIDATION_FAILED', message: '입력값을 확인해 주세요.', fieldErrors });
}

function visitorOf(req: FastifyRequest): string {
  const header = req.headers['x-visitor-id'];
  const raw = typeof header === 'string' ? header : (req.query as Record<string, unknown>).visitorId;
  return typeof raw === 'string' && VISITOR.test(raw) ? raw : 'anonymous';
}

function defaultTitle(sourceUrl: string | null, body: string | null): string {
  if (body) {
    const first = body.trim().split('\n')[0]!.trim();
    return first.length > 60 ? `${first.slice(0, 60)}…` : first;
  }
  const u = new URL(sourceUrl!);
  return `${u.hostname}${u.pathname === '/' ? '' : u.pathname}`.slice(0, 120);
}

interface Validated {
  errors: Record<string, string>;
  patch: ContentPatch;
}

/** Shared create/update validation. `partial` skips required-field checks for PATCH. */
function validateContentInput(input: Body, partial: boolean): Validated {
  const errors: Record<string, string> = {};
  const patch: ContentPatch = {};
  if (input.title !== undefined) {
    if (typeof input.title !== 'string' || input.title.trim().length > 200) errors.title = '제목은 200자 이하로 입력해 주세요.';
    else if (input.title.trim() !== '') patch.title = input.title.trim();
    else if (partial) errors.title = '제목을 비울 수 없습니다.';
  }
  if (input.category !== undefined) {
    if (!CATEGORIES.includes(input.category as (typeof CATEGORIES)[number])) errors.category = '지원하지 않는 카테고리입니다.';
    else patch.category = input.category as string;
  }
  if (input.sourceUrl !== undefined && input.sourceUrl !== null && input.sourceUrl !== '') {
    const n = typeof input.sourceUrl === 'string' ? normalizeUrl(input.sourceUrl) : ({ ok: false } as const);
    if (!n.ok) errors.sourceUrl = 'http 또는 https로 시작하는 올바른 URL을 입력해 주세요.';
    else {
      patch.sourceUrl = (input.sourceUrl as string).trim();
      patch.normalizedUrl = n.url;
      patch.source = new URL(n.url).hostname.replace(/^www\./, '');
    }
  } else if (partial && (input.sourceUrl === null || input.sourceUrl === '')) {
    patch.sourceUrl = null;
  }
  if (input.body !== undefined && input.body !== null && input.body !== '') {
    const body = typeof input.body === 'string' ? input.body.trim() : '';
    if (body.length < BODY_MIN) errors.body = `본문은 ${BODY_MIN}자 이상 입력해 주세요.`;
    else if (body.length > BODY_MAX) errors.body = `본문은 ${BODY_MAX.toLocaleString()}자 이하로 입력해 주세요.`;
    else patch.body = body;
  }
  if (input.tags !== undefined) {
    if (!Array.isArray(input.tags) || input.tags.length > 10 || input.tags.some((t) => typeof t !== 'string')) {
      errors.tags = '태그는 문자열 10개 이하로 입력해 주세요.';
    } else patch.tags = input.tags as string[];
  }
  if (!partial && patch.sourceUrl === undefined && patch.body === undefined && !errors.body && !errors.sourceUrl) {
    errors.body = 'URL 또는 본문 중 하나는 입력해 주세요.';
  }
  return { errors, patch };
}

export async function buildApp(deps: AppDeps): Promise<{ app: FastifyInstance; runner: AnalysisRunner }> {
  const { store, config } = deps;
  const app = Fastify({
    logger: config.environment === 'test' ? false : { level: 'info', redact: ['req.headers.authorization'] },
    bodyLimit: 128 * 1024,
  });
  await app.register(cors, { origin: config.corsOrigins, methods: ['GET', 'POST', 'PATCH', 'DELETE'] });

  const definitions = flagDefinitions(config.betaUsers);
  const overrides = parseFlagOverrides(config.flagOverrides);
  const flagsFor = (visitorId: string): Record<string, FlagEvaluation> =>
    evaluateFlags(definitions, { userId: visitorId, environment: config.environment }, overrides);

  const mock = new MockAnalyzer();
  const openai = config.openaiApiKey ? new OpenAIAnalyzer({ apiKey: config.openaiApiKey, model: config.openaiModel }) : null;
  const pickAnalyzer = (): Analyzer => deps.analyzer ?? (openai && flagsFor('server').real_llm?.enabled ? openai : mock);
  const runner = new AnalysisRunner(store, pickAnalyzer, app.log, deps.retryDelayMs);

  const metrics = { requests: 0, errors5xx: 0, startedAt: Date.now() };
  app.addHook('onResponse', async (_req, reply) => {
    metrics.requests += 1;
    if (reply.statusCode >= 500) metrics.errors5xx += 1;
  });

  const startAnalysis = async (contentId: string) => {
    const queued = await store.enqueueAnalysis(contentId);
    if (queued?.created) runner.schedule(queued.job.id);
    return queued;
  };

  app.get('/health', async (_req, reply) => {
    const base = { version: config.version, environment: config.environment, uptimeSeconds: Math.round((Date.now() - metrics.startedAt) / 1000) };
    try {
      await store.ping();
      return { status: 'ok', db: 'ok', ...base };
    } catch {
      return reply.status(503).send({ status: 'degraded', db: 'unreachable', ...base });
    }
  });

  app.get('/metrics', async (_req, reply) => {
    reply.type('text/plain; version=0.0.4');
    return [
      '# TYPE ai_summit_http_requests_total counter',
      `ai_summit_http_requests_total ${metrics.requests}`,
      '# TYPE ai_summit_http_errors_5xx_total counter',
      `ai_summit_http_errors_5xx_total ${metrics.errors5xx}`,
      '# TYPE ai_summit_uptime_seconds gauge',
      `ai_summit_uptime_seconds ${Math.round((Date.now() - metrics.startedAt) / 1000)}`,
      '',
    ].join('\n');
  });

  app.get('/api/v1/flags', async (req) => {
    const visitorId = visitorOf(req);
    return { visitorId, environment: config.environment, flags: flagsFor(visitorId) };
  });

  app.post('/api/v1/events', async (req, reply) => {
    const body = (req.body ?? {}) as Body;
    const visitorId = visitorOf(req);
    if (visitorId === 'anonymous') return fieldError(reply, { visitorId: 'x-visitor-id 헤더가 필요합니다.' });
    if (!EVENT_NAMES.includes(body.name as (typeof EVENT_NAMES)[number])) return fieldError(reply, { name: '지원하지 않는 이벤트입니다.' });
    const contentId = typeof body.contentId === 'string' && UUID.test(body.contentId) ? body.contentId : null;
    const exp = flagsFor(visitorId)[SUMMARY_LAYOUT_EXPERIMENT];
    await store.recordEvent({
      visitorId,
      name: body.name as string,
      experiment: exp?.enabled ? SUMMARY_LAYOUT_EXPERIMENT : null,
      variant: exp?.enabled ? exp.variant : null,
      contentId,
    });
    return reply.status(202).send({ accepted: true, variant: exp?.variant ?? null });
  });

  app.get<{ Params: { key: string } }>('/api/v1/experiments/:key', async (req, reply) => {
    if (req.params.key !== SUMMARY_LAYOUT_EXPERIMENT) return apiError(reply, 404, 'NOT_FOUND', '실험을 찾을 수 없습니다.');
    const stats = await store.experimentStats(req.params.key);
    const variants = ['classic', 'action_first'].map((variant) => {
      const of = (name: string) => stats.find((s) => s.variant === variant && s.name === name);
      const exposed = of('summary_viewed')?.visitors ?? 0;
      const converted = of('action_completed')?.visitors ?? 0;
      return {
        variant,
        exposedVisitors: exposed,
        convertedVisitors: converted,
        conversionRate: exposed === 0 ? null : Math.round((converted / exposed) * 1000) / 10,
        events: Object.fromEntries(stats.filter((s) => s.variant === variant).map((s) => [s.name, s.events])),
      };
    });
    return { experiment: req.params.key, primaryMetric: 'summary_viewed → action_completed 방문자 전환율(%)', variants };
  });

  app.post('/api/v1/contents', async (req, reply) => {
    const { errors, patch } = validateContentInput((req.body ?? {}) as Body, false);
    if (Object.keys(errors).length > 0) return fieldError(reply, errors);
    if (patch.normalizedUrl) {
      const existing = await store.findByNormalizedUrl(patch.normalizedUrl);
      if (existing) {
        return apiError(reply, 409, 'DUPLICATE_URL', '이미 저장된 링크입니다.', { existingContentId: existing.id, existingTitle: existing.title });
      }
    }
    const body = patch.body ?? null;
    const sourceUrl = patch.sourceUrl ?? null;
    const id = await store.createContent({
      inputType: sourceUrl ? 'URL' : 'TEXT',
      title: patch.title ?? defaultTitle(patch.normalizedUrl ?? null, body),
      sourceUrl,
      normalizedUrl: patch.normalizedUrl ?? null,
      source: patch.source ?? '직접 입력',
      body,
      category: patch.category ?? '미분류',
      status: body ? 'SAVED' : 'NEEDS_TEXT',
      tags: patch.tags ?? [],
    });
    let jobId: string | null = null;
    if (body && flagsFor(visitorOf(req)).auto_analysis?.enabled) jobId = (await startAnalysis(id))?.job.id ?? null;
    const saved = await store.getContent(id);
    return reply.status(201).send({ id, status: saved!.status, jobId });
  });

  app.get('/api/v1/contents', async (req, reply) => {
    const q = req.query as Record<string, string | undefined>;
    const page = Number(q.page ?? 1);
    const size = Number(q.size ?? 20);
    if (!Number.isInteger(page) || page < 1) return fieldError(reply, { page: 'page는 1 이상의 정수입니다.' });
    if (!Number.isInteger(size) || size < 1 || size > 100) return fieldError(reply, { size: 'size는 1~100 사이 정수입니다.' });
    if (q.status && !STATUSES.includes(q.status)) return fieldError(reply, { status: '지원하지 않는 상태입니다.' });
    const result = await store.listContents({
      ...(q.q?.trim() ? { q: q.q.trim() } : {}),
      ...(q.category ? { category: q.category } : {}),
      ...(q.tag ? { tag: q.tag } : {}),
      ...(q.status ? { status: q.status } : {}),
      page,
      size,
    });
    return { ...result, page, size };
  });

  app.get<{ Params: { id: string } }>('/api/v1/contents/:id', async (req, reply) => {
    const content = UUID.test(req.params.id) ? await store.getContent(req.params.id) : null;
    if (!content) return apiError(reply, 404, 'NOT_FOUND', '자료를 찾을 수 없습니다.');
    return content;
  });

  app.patch<{ Params: { id: string } }>('/api/v1/contents/:id', async (req, reply) => {
    if (!UUID.test(req.params.id)) return apiError(reply, 404, 'NOT_FOUND', '자료를 찾을 수 없습니다.');
    const { errors, patch } = validateContentInput((req.body ?? {}) as Body, true);
    if (Object.keys(errors).length > 0) return fieldError(reply, errors);
    if (patch.normalizedUrl) {
      const existing = await store.findByNormalizedUrl(patch.normalizedUrl, req.params.id);
      if (existing) {
        return apiError(reply, 409, 'DUPLICATE_URL', '이미 저장된 링크입니다.', { existingContentId: existing.id, existingTitle: existing.title });
      }
    }
    if (!(await store.updateContent(req.params.id, patch))) return apiError(reply, 404, 'NOT_FOUND', '자료를 찾을 수 없습니다.');
    return store.getContent(req.params.id);
  });

  app.delete<{ Params: { id: string } }>('/api/v1/contents/:id', async (req, reply) => {
    const deleted = UUID.test(req.params.id) && (await store.deleteContent(req.params.id));
    if (!deleted) return apiError(reply, 404, 'NOT_FOUND', '자료를 찾을 수 없습니다.');
    return reply.status(204).send();
  });

  app.post<{ Params: { id: string } }>('/api/v1/contents/:id/analysis', async (req, reply) => {
    const content = UUID.test(req.params.id) ? await store.getContent(req.params.id) : null;
    if (!content) return apiError(reply, 404, 'NOT_FOUND', '자료를 찾을 수 없습니다.');
    if (!content.body) return apiError(reply, 422, 'NEEDS_TEXT', '분석하려면 본문을 입력해 주세요.');
    const queued = await startAnalysis(content.id);
    return reply.status(202).send({ jobId: queued!.job.id, status: queued!.job.status });
  });

  app.get<{ Params: { id: string } }>('/api/v1/analysis-jobs/:id', async (req, reply) => {
    const job = UUID.test(req.params.id) ? await store.getJob(req.params.id) : null;
    if (!job) return apiError(reply, 404, 'NOT_FOUND', '작업을 찾을 수 없습니다.');
    return job;
  });

  app.get('/api/v1/action-items', async (req) => {
    const q = req.query as Record<string, string | undefined>;
    return {
      items: await store.listActionItems({
        ...(q.completed === 'true' || q.completed === 'false' ? { completed: q.completed === 'true' } : {}),
        ...(q.contentId && UUID.test(q.contentId) ? { contentId: q.contentId } : {}),
      }),
    };
  });

  app.patch<{ Params: { id: string } }>('/api/v1/action-items/:id', async (req, reply) => {
    const body = (req.body ?? {}) as Body;
    const errors: Record<string, string> = {};
    const patch: { title?: string; description?: string; isCompleted?: boolean } = {};
    for (const key of ['title', 'description'] as const) {
      if (body[key] === undefined) continue;
      if (typeof body[key] !== 'string' || body[key].trim() === '' || body[key].length > 500) errors[key] = '1~500자로 입력해 주세요.';
      else patch[key] = body[key].trim();
    }
    if (body.isCompleted !== undefined) {
      if (typeof body.isCompleted !== 'boolean') errors.isCompleted = 'true 또는 false여야 합니다.';
      else patch.isCompleted = body.isCompleted;
    }
    if (Object.keys(errors).length > 0) return fieldError(reply, errors);
    const updated = UUID.test(req.params.id) ? await store.updateActionItem(req.params.id, patch) : null;
    if (!updated) return apiError(reply, 404, 'NOT_FOUND', '행동을 찾을 수 없습니다.');
    return updated;
  });

  app.delete<{ Params: { id: string } }>('/api/v1/action-items/:id', async (req, reply) => {
    const deleted = UUID.test(req.params.id) && (await store.deleteActionItem(req.params.id));
    if (!deleted) return apiError(reply, 404, 'NOT_FOUND', '행동을 찾을 수 없습니다.');
    return reply.status(204).send();
  });

  app.get('/api/v1/tags', async () => ({ items: await store.listTags() }));

  app.setErrorHandler((err, req, reply) => {
    const status = (err as { statusCode?: number }).statusCode ?? 500;
    if (status < 500) return apiError(reply, status, 'BAD_REQUEST', '요청 형식이 올바르지 않습니다.');
    req.log.error({ err }, 'unhandled error');
    return apiError(reply, 500, 'INTERNAL_ERROR', '일시적인 오류가 발생했습니다. 잠시 후 다시 시도해 주세요.');
  });

  return { app, runner };
}
