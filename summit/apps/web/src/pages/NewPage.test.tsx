import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { ApiError } from '../api';
import { ID, mockApi, renderWith } from '../test/fixtures';
import { NewPage } from './NewPage';

describe('NewPage', () => {
  it('saves trimmed input, tracks the event and opens the detail page', async () => {
    const api = mockApi({ createContent: async () => ({ id: ID, status: 'QUEUED', jobId: 'j' }) });
    renderWith(<NewPage />, api);
    const user = userEvent.setup();
    await user.type(screen.getByLabelText('링크 URL'), ' https://example.com ');
    await user.type(screen.getByLabelText('본문'), '본문입니다');
    await user.type(screen.getByLabelText('제목 (선택)'), ' 제목 ');
    await user.selectOptions(screen.getByLabelText('카테고리'), '학습');
    await user.type(screen.getByLabelText('태그 (쉼표로 구분)'), 'rag, , agent');
    await user.click(screen.getByRole('button', { name: '저장' }));
    await waitFor(() => expect(window.location.hash).toBe(`#/contents/${ID}`));
    expect(api.createContent).toHaveBeenCalledWith({
      sourceUrl: 'https://example.com',
      body: '본문입니다',
      title: '제목',
      category: '학습',
      tags: ['rag', 'agent'],
    });
    expect(api.track).toHaveBeenCalledWith('content_saved', ID);
  });

  it('shows field errors next to inputs and keeps the input', async () => {
    const api = mockApi({
      createContent: () =>
        Promise.reject(new ApiError(400, { code: 'VALIDATION_FAILED', message: 'x', fieldErrors: { body: '본문은 30자 이상', sourceUrl: 'URL 오류', title: '제목 오류', tags: '태그 오류' } })),
    });
    renderWith(<NewPage />, api);
    const user = userEvent.setup();
    await user.type(screen.getByLabelText('본문'), '짧음');
    await user.click(screen.getByRole('button', { name: '저장' }));
    expect(await screen.findByText('본문은 30자 이상')).toBeInTheDocument();
    expect(screen.getByText('URL 오류')).toBeInTheDocument();
    expect(screen.getByLabelText(/^본문/)).toHaveValue('짧음');
    expect(screen.getByLabelText(/^본문/)).toHaveAttribute('aria-invalid', 'true');
  });

  it('links to the existing item for duplicate URLs', async () => {
    const api = mockApi({
      createContent: () =>
        Promise.reject(new ApiError(409, { code: 'DUPLICATE_URL', message: '중복', fieldErrors: {}, existingContentId: ID, existingTitle: '기존 자료' })),
    });
    renderWith(<NewPage />, api);
    await userEvent.click(screen.getByRole('button', { name: '저장' }));
    expect(await screen.findByRole('link', { name: '기존 자료' })).toHaveAttribute('href', `#/contents/${ID}`);
  });

  it('shows a retryable message on network failure', async () => {
    renderWith(<NewPage />, mockApi({ createContent: () => Promise.reject(new TypeError('offline')) }));
    await userEvent.click(screen.getByRole('button', { name: '저장' }));
    expect(await screen.findByText('서버에 연결하지 못했습니다. 다시 시도해 주세요.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '저장' })).toBeEnabled();
  });
});
