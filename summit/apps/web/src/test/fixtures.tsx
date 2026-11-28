import { render } from '@testing-library/react';
import type { ReactNode } from 'react';
import { vi } from 'vitest';
import type { ActionItem, Api, ContentDetail, ContentListItem, FlagEvaluation } from '../api';
import { AppProvider } from '../context';

export const ID = '11111111-1111-4111-8111-111111111111';

export function action(overrides: Partial<ActionItem> = {}): ActionItem {
  return {
    id: 'a1',
    contentId: ID,
    title: '예제를 실행한다',
    description: '실행 결과를 기록하면 완료',
    referenceUrl: null,
    isCompleted: false,
    completedAt: null,
    ...overrides,
  };
}

export function listItem(overrides: Partial<ContentListItem> = {}): ContentListItem {
  return {
    id: ID,
    inputType: 'TEXT',
    title: 'RAG 정리',
    source: '직접 입력',
    category: '개발·활용',
    status: 'READY',
    analysisStale: false,
    tags: [{ name: 'rag', origin: 'USER' }],
    progress: { completed: 1, total: 2, percent: 50, label: '1/2' },
    createdAt: '2026-11-28T00:00:00.000Z',
    ...overrides,
  };
}

export function detail(overrides: Partial<ContentDetail> = {}): ContentDetail {
  return {
    ...listItem(),
    sourceUrl: 'https://example.com/rag',
    source: 'example.com',
    inputType: 'URL',
    body: '본문 내용입니다. 충분히 긴 본문을 가정합니다.',
    bodyVersion: 1,
    errorCode: null,
    activeJobId: null,
    tags: [
      { name: 'rag', origin: 'USER' },
      { name: '개발', origin: 'AI' },
    ],
    progress: { completed: 0, total: 2, percent: 0, label: '0/2' },
    actionItems: [action(), action({ id: 'a2', title: '문서를 읽는다', referenceUrl: 'https://example.com/doc' })],
    summary: {
      bodyVersion: 1,
      headline: 'RAG 파이프라인 요약',
      keyPoints: ['검색', '생성'],
      importance: '검색 품질 개선에 유용하다.',
      technologies: ['LangChain'],
      keywords: ['rag'],
      noActionReason: null,
      provider: 'openai',
      model: 'gpt-test',
      generatedAt: '2026-11-28T00:00:00.000Z',
    },
    ...overrides,
  };
}

export function flag(key: string, enabled: boolean, variant: string | null = null): FlagEvaluation {
  return { key, enabled, variant, reason: 'ON' };
}

export type MockApi = { [K in keyof Api]: ReturnType<typeof vi.fn> } & Api;

export function mockApi(overrides: Partial<Record<keyof Api, unknown>> = {}, flags: Record<string, FlagEvaluation> = {}): MockApi {
  const api = {
    flags: vi.fn().mockResolvedValue({ visitorId: 'v', flags }),
    track: vi.fn().mockResolvedValue(undefined),
    listContents: vi.fn().mockResolvedValue({ items: [], total: 0, page: 1, size: 20 }),
    getContent: vi.fn().mockResolvedValue(detail()),
    createContent: vi.fn(),
    updateContent: vi.fn(),
    deleteContent: vi.fn().mockResolvedValue(undefined),
    analyze: vi.fn().mockResolvedValue({ jobId: 'j', status: 'QUEUED' }),
    listActions: vi.fn().mockResolvedValue({ items: [] }),
    updateAction: vi.fn(),
    deleteAction: vi.fn().mockResolvedValue(undefined),
    listTags: vi.fn().mockResolvedValue({ items: [] }),
  };
  for (const [key, value] of Object.entries(overrides)) {
    (api as Record<string, unknown>)[key] = typeof value === 'function' && !vi.isMockFunction(value) ? vi.fn(value as (...a: unknown[]) => unknown) : value;
  }
  return api as unknown as MockApi;
}

export function renderWith(ui: ReactNode, api: MockApi) {
  return render(<AppProvider api={api}>{ui}</AppProvider>);
}
