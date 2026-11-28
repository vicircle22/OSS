import { PGlite } from '@electric-sql/pglite';
import type { FastifyInstance } from 'fastify';
import { buildApp } from './app.js';
import { loadConfig, type Config } from './config.js';
import { pgliteDb, type Db } from './db.js';
import type { Analyzer } from './llm.js';
import { migrate } from './migrations.js';
import type { AnalysisRunner } from './runner.js';
import { Store } from './store.js';

export const VISITOR = 'visitor-test-0001';

export interface Harness {
  app: FastifyInstance;
  runner: AnalysisRunner;
  store: Store;
  db: Db;
  close(): Promise<void>;
}

export async function createHarness(options: { analyzer?: Analyzer; config?: Partial<Config> } = {}): Promise<Harness> {
  const db = pgliteDb(new PGlite());
  await migrate(db);
  const store = new Store(db);
  const config = { ...loadConfig({ APP_ENV: 'test' }), ...options.config };
  const { app, runner } = await buildApp({ store, config, retryDelayMs: 0, ...(options.analyzer ? { analyzer: options.analyzer } : {}) });
  return {
    app,
    runner,
    store,
    db,
    async close() {
      await app.close();
      await runner.drain();
      await db.close();
    },
  };
}

export const LONG_BODY =
  'Model Context Protocol은 에이전트가 외부 도구를 호출하는 표준이다. TypeScript SDK로 서버를 만들 수 있다. 예제는 https://example.com/mcp 에 있다.';

export function fixedAnalyzer(output: unknown | (() => unknown), provider = 'fixed'): Analyzer {
  return {
    provider,
    model: 'fixed-model',
    analyze: async () => (typeof output === 'function' ? (output as () => unknown)() : output),
  };
}

export const VALID_ANALYSIS = {
  headline: 'MCP 서버 구현 방법',
  keyPoints: ['도구 호출 표준', 'TypeScript SDK'],
  importance: '에이전트에 도구를 붙일 때 유용하다.',
  technologies: ['MCP', 'TypeScript'],
  keywords: ['mcp', 'agent'],
  suggestedTags: ['개발', 'MCP'],
  actionItems: [
    { title: '예제 서버를 실행한다', description: '예제를 실행하고 결과를 기록하면 완료', referenceUrl: 'https://example.com/mcp' },
    { title: 'SDK 문서를 읽는다', description: '도구 정의 절을 읽고 메모하면 완료', referenceUrl: 'https://invented.example/docs' },
  ],
  noActionReason: null,
};
