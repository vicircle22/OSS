import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '../api';
import { action, detail, flag, ID, mockApi, renderWith } from '../test/fixtures';
import { DetailPage } from './DetailPage';

afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
});

const headings = () => screen.getAllByRole('heading', { level: 2 }).map((h) => h.textContent ?? '');

describe('DetailPage layout experiment', () => {
  it('shows summary before actions in the classic variant and tracks one summary view', async () => {
    const api = mockApi({}, { summary_layout: flag('summary_layout', true, 'classic') });
    renderWith(<DetailPage id={ID} />, api);
    await screen.findByText('RAG 파이프라인 요약');
    expect(headings()[0]).toContain('AI 요약');
    await waitFor(() => expect(api.track).toHaveBeenCalledWith('summary_viewed', ID));
    expect(api.track).toHaveBeenCalledTimes(1);
  });

  it('shows actions first in the action_first variant', async () => {
    renderWith(<DetailPage id={ID} />, mockApi({}, { summary_layout: flag('summary_layout', true, 'action_first') }));
    await screen.findByText('RAG 파이프라인 요약');
    expect(headings()[0]).toContain('Action Items');
    expect(document.querySelector('article')).toHaveAttribute('data-layout', 'action_first');
  });

  it('marks AI tags, stale summaries and the mock provider', async () => {
    const stale = detail({ analysisStale: true, summary: { ...detail().summary!, provider: 'mock', technologies: [], keywords: [] } });
    renderWith(<DetailPage id={ID} />, mockApi({ getContent: async () => stale }));
    expect(await screen.findByText(/이전 본문 기준이며/)).toBeInTheDocument();
    expect(screen.getByTitle('AI 추천 태그')).toHaveTextContent('#개발');
    expect(screen.getByText(/오프라인 모의 분석/)).toBeInTheDocument();
  });
});

describe('DetailPage actions', () => {
  it('completes an action after the server confirms and updates progress', async () => {
    const api = mockApi({ updateAction: async (id: string) => action({ id, isCompleted: true, completedAt: 'now' }) });
    renderWith(<DetailPage id={ID} />, api);
    const box = await screen.findByRole('checkbox', { name: /예제를 실행한다/ });
    await userEvent.click(box);
    expect(box).toBeChecked();
    expect(await screen.findByLabelText('행동 1개 완료, 전체 2개')).toBeInTheDocument();
    expect(api.track).toHaveBeenCalledWith('action_completed', ID);
  });

  it('reverts the checkbox when saving fails', async () => {
    renderWith(<DetailPage id={ID} />, mockApi({ updateAction: () => Promise.reject(new Error('x')) }));
    const box = await screen.findByRole('checkbox', { name: /예제를 실행한다/ });
    await userEvent.click(box);
    expect(await screen.findByText('완료 상태를 저장하지 못했습니다. 다시 시도해 주세요.')).toBeInTheDocument();
    expect(box).not.toBeChecked();
  });

  it('edits and deletes actions, ending in the no-action state', async () => {
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    const api = mockApi({ updateAction: async (id: string, body: object) => action({ id, ...body }) });
    renderWith(<DetailPage id={ID} />, api);
    const user = userEvent.setup();
    await screen.findByText('예제를 실행한다');
    await user.click(screen.getAllByRole('button', { name: '수정' })[0]!);
    const title = screen.getByLabelText('행동 제목');
    await user.clear(title);
    await user.type(title, '새 제목');
    await user.click(screen.getByRole('button', { name: '저장' }));
    expect(await screen.findByText('새 제목')).toBeInTheDocument();
    for (const b of screen.getAllByRole('button', { name: '삭제' }).filter((el) => el.classList.contains('link'))) await user.click(b);
    expect(await screen.findByText('행동 없음', { selector: 'p' })).toBeInTheDocument();
  });

  it('shows the no-action reason from the summary', async () => {
    const empty = detail({ actionItems: [], progress: { completed: 0, total: 0, percent: 0, label: '행동 없음' }, summary: { ...detail().summary!, noActionReason: '정보성 글이다.' } });
    renderWith(<DetailPage id={ID} />, mockApi({ getContent: async () => empty }));
    expect(await screen.findByText('정보성 글이다.')).toBeInTheDocument();
  });
});

describe('DetailPage analysis and lifecycle', () => {
  it('asks before re-analysis and polls until the job finishes', async () => {
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    const getContent = vi
      .fn()
      .mockResolvedValueOnce(detail())
      .mockResolvedValueOnce(detail({ status: 'ANALYZING' }))
      .mockResolvedValue(detail({ status: 'READY', summary: { ...detail().summary!, headline: '새 요약' } }));
    const api = mockApi({ getContent });
    renderWith(<DetailPage id={ID} />, api);
    await userEvent.click(await screen.findByRole('button', { name: '다시 분석' }));
    expect(window.confirm).toHaveBeenCalled();
    expect(api.analyze).toHaveBeenCalledWith(ID);
    expect(await screen.findByText('AI가 요약과 행동을 만드는 중입니다…')).toBeInTheDocument();
    expect(await screen.findByText('새 요약', {}, { timeout: 4000 })).toBeInTheDocument();
  });

  it('does not re-analyze when the user cancels', async () => {
    vi.spyOn(window, 'confirm').mockReturnValue(false);
    const api = mockApi();
    renderWith(<DetailPage id={ID} />, api);
    await userEvent.click(await screen.findByRole('button', { name: '다시 분석' }));
    expect(api.analyze).not.toHaveBeenCalled();
  });

  it('explains failures and offers a retry without losing content', async () => {
    const failed = detail({ status: 'FAILED', errorCode: 'LLM_RATE_LIMITED', summary: null, actionItems: [] });
    const api = mockApi({ getContent: async () => failed, analyze: () => Promise.reject(new ApiError(422, { code: 'NEEDS_TEXT', message: '본문 필요', fieldErrors: {} })) });
    renderWith(<DetailPage id={ID} />, api);
    expect(await screen.findByText(/AI 사용량 한도에 도달했습니다/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: '분석 재시도' }));
    expect(await screen.findByText('본문 필요')).toBeInTheDocument();
  });

  it('asks for text when the body is missing', async () => {
    renderWith(<DetailPage id={ID} />, mockApi({ getContent: async () => detail({ status: 'NEEDS_TEXT', body: null, summary: null, sourceUrl: null }) }));
    expect(await screen.findByText(/편집에서 본문을 붙여넣어 주세요/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'AI 분석' })).not.toBeInTheDocument();
    expect(screen.getByText('직접 입력')).toBeInTheDocument();
  });

  it('deletes after confirmation and returns to the list', async () => {
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    const api = mockApi();
    renderWith(<DetailPage id={ID} />, api);
    const toolbar = (await screen.findByRole('button', { name: '편집' })).parentElement!;
    await userEvent.click(within(toolbar).getByRole('button', { name: '삭제' }));
    await waitFor(() => expect(window.location.hash).toBe('#/'));
    expect(api.deleteContent).toHaveBeenCalledWith(ID);
  });

  it('shows not-found and load errors', async () => {
    renderWith(<DetailPage id={ID} />, mockApi({ getContent: () => Promise.reject(new ApiError(404, { code: 'NOT_FOUND', message: '', fieldErrors: {} })) }));
    expect(await screen.findByText(/자료를 찾을 수 없습니다/)).toBeInTheDocument();
  });

  it('shows a generic error when loading fails', async () => {
    renderWith(<DetailPage id={ID} />, mockApi({ getContent: () => Promise.reject(new Error('down')) }));
    expect(await screen.findByText('자료를 불러오지 못했습니다.')).toBeInTheDocument();
  });

  it('edits content, showing server field errors, then saves', async () => {
    const updateContent = vi
      .fn()
      .mockRejectedValueOnce(new ApiError(400, { code: 'VALIDATION_FAILED', message: 'x', fieldErrors: { title: '제목을 비울 수 없습니다.' } }))
      .mockRejectedValueOnce(new ApiError(409, { code: 'DUPLICATE_URL', message: '이미 저장된 링크입니다.', fieldErrors: {} }))
      .mockResolvedValue(detail({ title: '바뀐 제목' }));
    renderWith(<DetailPage id={ID} />, mockApi({ updateContent }));
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: '편집' }));
    const form = screen.getByRole('heading', { name: '편집' }).closest('form')!;
    await user.clear(within(form).getByLabelText('제목'));
    await user.click(within(form).getByRole('button', { name: '저장' }));
    expect(await screen.findByText('제목을 비울 수 없습니다.')).toBeInTheDocument();
    await user.click(within(form).getByRole('button', { name: '저장' }));
    expect(await screen.findByText('이미 저장된 링크입니다.')).toBeInTheDocument();
    await user.type(within(form).getByLabelText(/본문/), ' 추가');
    await user.click(within(form).getByRole('button', { name: '저장' }));
    expect(await screen.findByRole('heading', { level: 1, name: '바뀐 제목' })).toBeInTheDocument();
    expect(updateContent).toHaveBeenLastCalledWith(ID, expect.objectContaining({ body: expect.stringContaining('추가'), tags: ['rag'] }));
  });

  it('cancels editing', async () => {
    renderWith(<DetailPage id={ID} />, mockApi());
    await userEvent.click(await screen.findByRole('button', { name: '편집' }));
    await userEvent.click(screen.getByRole('button', { name: '취소' }));
    expect(screen.queryByRole('heading', { name: '편집' })).not.toBeInTheDocument();
  });

  it('stops polling on unmount', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const api = mockApi({ getContent: async () => detail({ status: 'QUEUED', summary: null }) });
    const view = renderWith(<DetailPage id={ID} />, api);
    await screen.findByText('AI 분석 대기 중입니다…');
    view.unmount();
    const calls = api.getContent.mock.calls.length;
    await act(async () => {
      vi.advanceTimersByTime(5000);
    });
    expect(api.getContent.mock.calls.length).toBe(calls);
  });
});
