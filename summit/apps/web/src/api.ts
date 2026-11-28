export type ContentStatus = 'SAVED' | 'EXTRACTING' | 'NEEDS_TEXT' | 'QUEUED' | 'ANALYZING' | 'READY' | 'FAILED';

export interface Tag {
  name: string;
  origin: 'USER' | 'AI';
}

export interface Progress {
  completed: number;
  total: number;
  percent: number;
  label: string;
}

export interface ActionItem {
  id: string;
  contentId: string;
  contentTitle?: string;
  title: string;
  description: string;
  referenceUrl: string | null;
  isCompleted: boolean;
  completedAt: string | null;
}

export interface Summary {
  bodyVersion: number;
  headline: string;
  keyPoints: string[];
  importance: string;
  technologies: string[];
  keywords: string[];
  noActionReason: string | null;
  provider: string;
  model: string;
  generatedAt: string;
}

export interface ContentListItem {
  id: string;
  inputType: 'URL' | 'TEXT';
  title: string;
  source: string | null;
  category: string;
  status: ContentStatus;
  analysisStale: boolean;
  tags: Tag[];
  progress: Progress;
  createdAt: string;
}

export interface ContentDetail extends ContentListItem {
  sourceUrl: string | null;
  body: string | null;
  bodyVersion: number;
  errorCode: string | null;
  summary: Summary | null;
  actionItems: ActionItem[];
  activeJobId: string | null;
}

export interface FlagEvaluation {
  key: string;
  enabled: boolean;
  variant: string | null;
  reason: string;
}

export interface ApiErrorBody {
  code: string;
  message: string;
  fieldErrors: Record<string, string>;
  existingContentId?: string;
  existingTitle?: string;
}

export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly body: ApiErrorBody,
  ) {
    super(body.message);
  }
}

export const CATEGORIES = ['미분류', '개발·활용', '모델·연구', '뉴스·트렌드', '학습'];

export const STATUS_LABEL: Record<ContentStatus, string> = {
  SAVED: '분석 전',
  EXTRACTING: '본문 수집 중',
  NEEDS_TEXT: '본문 입력 필요',
  QUEUED: '분석 대기',
  ANALYZING: '분석 중',
  READY: '분석 완료',
  FAILED: '분석 실패',
};

export const ERROR_LABEL: Record<string, string> = {
  LLM_TIMEOUT: 'AI 응답 시간이 초과되었습니다.',
  LLM_RATE_LIMITED: 'AI 사용량 한도에 도달했습니다. 잠시 후 다시 시도해 주세요.',
  LLM_UNAVAILABLE: 'AI 서비스에 연결하지 못했습니다.',
  LLM_AUTH: 'AI 서비스 설정에 문제가 있습니다. 관리자에게 알려 주세요.',
  LLM_BAD_RESPONSE: 'AI 응답을 처리하지 못했습니다.',
  INVALID_RESPONSE: 'AI 응답이 형식에 맞지 않아 저장하지 않았습니다.',
  STALE_BODY: '분석 중 본문이 바뀌어 결과를 버렸습니다. 다시 분석해 주세요.',
  INTERRUPTED: '서버 재시작으로 분석이 중단되었습니다.',
  NEEDS_TEXT: '분석할 본문이 없습니다.',
};

export interface ApiClientOptions {
  baseUrl: string;
  visitorId: string;
  fetchImpl?: typeof fetch;
}

export function createApi({ baseUrl, visitorId, fetchImpl }: ApiClientOptions) {
  const doFetch = fetchImpl ?? ((...args: Parameters<typeof fetch>) => fetch(...args));
  async function request<T>(path: string, init: { method?: string; body?: unknown } = {}): Promise<T> {
    const headers: Record<string, string> = { 'x-visitor-id': visitorId };
    if (init.body !== undefined) headers['content-type'] = 'application/json';
    const res = await doFetch(`${baseUrl}${path}`, {
      method: init.method ?? 'GET',
      headers,
      ...(init.body !== undefined ? { body: JSON.stringify(init.body) } : {}),
    });
    if (res.status === 204) return undefined as T;
    const data = await res.json().catch(() => ({ code: 'NETWORK', message: '서버 응답을 읽지 못했습니다.', fieldErrors: {} }));
    if (!res.ok) throw new ApiError(res.status, data as ApiErrorBody);
    return data as T;
  }

  const qs = (params: Record<string, string | number | undefined>) => {
    const s = new URLSearchParams();
    for (const [k, v] of Object.entries(params)) if (v !== undefined && v !== '') s.set(k, String(v));
    const str = s.toString();
    return str ? `?${str}` : '';
  };

  return {
    flags: () => request<{ visitorId: string; flags: Record<string, FlagEvaluation> }>('/api/v1/flags'),
    track: (name: string, contentId?: string) =>
      request('/api/v1/events', { method: 'POST', body: { name, ...(contentId ? { contentId } : {}) } }).catch(() => undefined),
    listContents: (params: { q?: string; category?: string; tag?: string; status?: string; page?: number; size?: number }) =>
      request<{ items: ContentListItem[]; total: number; page: number; size: number }>(`/api/v1/contents${qs(params)}`),
    getContent: (id: string) => request<ContentDetail>(`/api/v1/contents/${id}`),
    createContent: (body: { title?: string; sourceUrl?: string; body?: string; category: string; tags: string[] }) =>
      request<{ id: string; status: ContentStatus; jobId: string | null }>('/api/v1/contents', { method: 'POST', body }),
    updateContent: (id: string, body: Record<string, unknown>) => request<ContentDetail>(`/api/v1/contents/${id}`, { method: 'PATCH', body }),
    deleteContent: (id: string) => request<void>(`/api/v1/contents/${id}`, { method: 'DELETE' }),
    analyze: (id: string) => request<{ jobId: string; status: string }>(`/api/v1/contents/${id}/analysis`, { method: 'POST' }),
    listActions: (completed?: boolean) => request<{ items: ActionItem[] }>(`/api/v1/action-items${qs({ completed: completed === undefined ? undefined : String(completed) })}`),
    updateAction: (id: string, body: { title?: string; description?: string; isCompleted?: boolean }) =>
      request<ActionItem>(`/api/v1/action-items/${id}`, { method: 'PATCH', body }),
    deleteAction: (id: string) => request<void>(`/api/v1/action-items/${id}`, { method: 'DELETE' }),
    listTags: () => request<{ items: { name: string; count: number }[] }>('/api/v1/tags'),
  };
}

export type Api = ReturnType<typeof createApi>;
