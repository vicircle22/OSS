import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { flag, listItem, mockApi, renderWith } from '../test/fixtures';
import { ListPage } from './ListPage';

describe('ListPage', () => {
  it('shows the first-run empty state', async () => {
    renderWith(<ListPage />, mockApi());
    expect(await screen.findByText('아직 저장한 자료가 없습니다.')).toBeInTheDocument();
  });

  it('renders cards with status, progress and tags', async () => {
    const api = mockApi({ listContents: async () => ({ items: [listItem()], total: 1, page: 1, size: 20 }) });
    renderWith(<ListPage />, api);
    const card = (await screen.findByText('RAG 정리')).closest('li')!;
    expect(within(card).getByText('분석 완료')).toBeInTheDocument();
    expect(within(card).getByLabelText('행동 1개 완료, 전체 2개')).toBeInTheDocument();
    expect(within(card).getByText('#rag')).toBeInTheDocument();
  });

  it('applies search, filters and reset as AND conditions', async () => {
    const api = mockApi({ listTags: async () => ({ items: [{ name: 'rag', count: 1 }] }) });
    renderWith(<ListPage />, api);
    const user = userEvent.setup();
    await user.type(screen.getByPlaceholderText('제목·본문·요약·태그 검색'), ' rag ');
    await user.click(screen.getByRole('button', { name: '검색' }));
    await user.selectOptions(screen.getByLabelText('카테고리'), '학습');
    await user.selectOptions(screen.getByLabelText('분석 상태'), 'FAILED');
    await screen.findByRole('option', { name: '#rag (1)' });
    await user.selectOptions(screen.getByLabelText('태그'), 'rag');
    await waitFor(() =>
      expect(api.listContents).toHaveBeenLastCalledWith({ q: 'rag', category: '학습', status: 'FAILED', tag: 'rag', page: 1, size: 20 }),
    );
    expect(await screen.findByText('조건에 맞는 자료가 없습니다. 필터를 바꾸거나 초기화해 보세요.')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: '초기화' }));
    await waitFor(() => expect(api.listContents).toHaveBeenLastCalledWith({ q: '', category: '', status: '', tag: '', page: 1, size: 20 }));
  });

  it('filters by a tag clicked on a card', async () => {
    const api = mockApi({ listContents: async () => ({ items: [listItem()], total: 1, page: 1, size: 20 }) });
    renderWith(<ListPage />, api);
    await userEvent.click(await screen.findByRole('button', { name: '#rag' }));
    await waitFor(() => expect(api.listContents).toHaveBeenLastCalledWith(expect.objectContaining({ tag: 'rag' })));
  });

  it('paginates through 20-item pages', async () => {
    const api = mockApi({ listContents: async () => ({ items: [listItem()], total: 41, page: 1, size: 20 }) });
    renderWith(<ListPage />, api);
    const user = userEvent.setup();
    expect(await screen.findByText('1 / 3')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '이전' })).toBeDisabled();
    await user.click(screen.getByRole('button', { name: '다음' }));
    await waitFor(() => expect(api.listContents).toHaveBeenLastCalledWith(expect.objectContaining({ page: 2 })));
    await user.click(screen.getByRole('button', { name: '이전' }));
    await waitFor(() => expect(api.listContents).toHaveBeenLastCalledWith(expect.objectContaining({ page: 1 })));
  });

  it('shows an error when the list fails to load', async () => {
    renderWith(<ListPage />, mockApi({ listContents: () => Promise.reject(new Error('down')), listTags: () => Promise.reject(new Error('down')) }));
    expect(await screen.findByText('목록을 불러오지 못했습니다.')).toBeInTheDocument();
  });

  it('shows the beta insights panel only when the flag is on', async () => {
    const items = [listItem(), listItem({ id: '22222222-2222-4222-8222-222222222222', status: 'FAILED', progress: { completed: 0, total: 0, percent: 0, label: '행동 없음' } })];
    const api = mockApi({ listContents: async () => ({ items, total: 2, page: 1, size: 20 }) }, { insights_panel: flag('insights_panel', true) });
    renderWith(<ListPage />, api);
    const panel = await screen.findByRole('region', { name: '학습 현황 (베타)' });
    expect(within(panel).getByText('1/2')).toBeInTheDocument();

    const off = mockApi({ listContents: async () => ({ items, total: 2, page: 1, size: 20 }) }, { insights_panel: flag('insights_panel', false) });
    renderWith(<ListPage />, off);
    await waitFor(() => expect(screen.getAllByRole('region', { name: '학습 현황 (베타)' })).toHaveLength(1));
  });
});
