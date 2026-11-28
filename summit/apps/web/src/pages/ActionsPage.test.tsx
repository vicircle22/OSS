import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { App } from '../App';
import { action, ID, mockApi, renderWith } from '../test/fixtures';
import { ActionsPage } from './ActionsPage';

afterEach(() => vi.restoreAllMocks());

describe('ActionsPage', () => {
  it('lists open actions with their source and switches filters', async () => {
    const api = mockApi({ listActions: vi.fn().mockResolvedValue({ items: [action({ contentTitle: 'RAG 정리', referenceUrl: 'https://example.com' })] }) });
    renderWith(<ActionsPage />, api);
    expect(await screen.findByRole('link', { name: '출처: RAG 정리' })).toHaveAttribute('href', `#/contents/${ID}`);
    expect(screen.getByRole('link', { name: '참고 링크' })).toHaveAttribute('rel', 'noreferrer noopener');
    expect(api.listActions).toHaveBeenLastCalledWith(false);
    await userEvent.click(screen.getByRole('button', { name: '완료' }));
    await waitFor(() => expect(api.listActions).toHaveBeenLastCalledWith(true));
    await userEvent.click(screen.getByRole('button', { name: '전체' }));
    await waitFor(() => expect(api.listActions).toHaveBeenLastCalledWith(undefined));
    expect(screen.getByRole('button', { name: '전체' })).toHaveAttribute('aria-pressed', 'true');
  });

  it('shows empty and error states', async () => {
    renderWith(<ActionsPage />, mockApi());
    expect(await screen.findByText('표시할 행동이 없습니다.')).toBeInTheDocument();
    renderWith(<ActionsPage />, mockApi({ listActions: () => Promise.reject(new Error('x')) }));
    expect(await screen.findByText('행동 목록을 불러오지 못했습니다.')).toBeInTheDocument();
  });

  it('reports edit and delete failures', async () => {
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    const api = mockApi({
      listActions: async () => ({ items: [action()] }),
      updateAction: () => Promise.reject(new Error('x')),
      deleteAction: () => Promise.reject(new Error('x')),
    });
    renderWith(<ActionsPage />, api);
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: '수정' }));
    await user.click(screen.getByRole('button', { name: '저장' }));
    expect(await screen.findByText(/행동을 수정하지 못했습니다/)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: '취소' }));
    await user.click(screen.getByRole('button', { name: '삭제' }));
    expect(await screen.findByText('행동을 삭제하지 못했습니다.')).toBeInTheDocument();
  });

  it('keeps the action when deletion is cancelled', async () => {
    vi.spyOn(window, 'confirm').mockReturnValue(false);
    const api = mockApi({ listActions: async () => ({ items: [action()] }) });
    renderWith(<ActionsPage />, api);
    await userEvent.click(await screen.findByRole('button', { name: '삭제' }));
    expect(api.deleteAction).not.toHaveBeenCalled();
  });

  it('tracks uncompletion', async () => {
    const api = mockApi({
      listActions: async () => ({ items: [action({ isCompleted: true })] }),
      updateAction: async () => action({ isCompleted: false }),
    });
    renderWith(<ActionsPage />, api);
    await userEvent.click(await screen.findByRole('checkbox'));
    await waitFor(() => expect(api.track).toHaveBeenCalledWith('action_uncompleted', ID));
  });
});

describe('App shell', () => {
  it('routes between screens, marks the current page and tracks page views', async () => {
    const api = mockApi();
    renderWith(<App />, api);
    expect(await screen.findByRole('heading', { name: '내 콘텐츠' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: '내 콘텐츠' })).toHaveAttribute('aria-current', 'page');
    window.location.hash = '#/new';
    window.dispatchEvent(new HashChangeEvent('hashchange'));
    expect(await screen.findByRole('heading', { name: '새 콘텐츠 저장' })).toBeInTheDocument();
    window.location.hash = '#/actions';
    window.dispatchEvent(new HashChangeEvent('hashchange'));
    expect(await screen.findByRole('heading', { name: '전체 Action Items' })).toBeInTheDocument();
    window.location.hash = `#/contents/${ID}`;
    window.dispatchEvent(new HashChangeEvent('hashchange'));
    expect(await screen.findByText('RAG 파이프라인 요약')).toBeInTheDocument();
    expect(api.track).toHaveBeenCalledWith('page_view');
  });
});
