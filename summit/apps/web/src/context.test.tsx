import { act, render, renderHook, screen, waitFor } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { getVisitorId, parseRoute, useApp, useRoute } from './context';
import { ID, mockApi, renderWith } from './test/fixtures';

describe('getVisitorId', () => {
  it('creates a stable ID once and reuses it', () => {
    const first = getVisitorId();
    expect(first).toMatch(/^[0-9a-f-]{36}$/);
    expect(getVisitorId()).toBe(first);
  });

  it('replaces a tampered value', () => {
    localStorage.setItem('ai-summit-visitor', 'bad id!');
    expect(getVisitorId()).not.toBe('bad id!');
  });
});

describe('routing', () => {
  it('parses known routes and falls back to the list', () => {
    expect(parseRoute(`#/contents/${ID}`)).toEqual({ name: 'detail', id: ID });
    expect(parseRoute('#/new')).toEqual({ name: 'new' });
    expect(parseRoute('#/actions')).toEqual({ name: 'actions' });
    expect(parseRoute('#/contents/not-an-id')).toEqual({ name: 'list' });
    expect(parseRoute('')).toEqual({ name: 'list' });
  });

  it('follows hash changes', async () => {
    const { result } = renderHook(() => useRoute());
    act(() => {
      window.location.hash = '#/actions';
      window.dispatchEvent(new HashChangeEvent('hashchange'));
    });
    await waitFor(() => expect(result.current).toEqual({ name: 'actions' }));
  });
});

describe('AppProvider', () => {
  function Flags() {
    const { flags } = useApp();
    return <span>{Object.keys(flags).join(',') || 'none'}</span>;
  }

  it('loads flags and tolerates a failing flag endpoint', async () => {
    renderWith(<Flags />, mockApi({}, { summary_layout: { key: 'summary_layout', enabled: true, variant: 'classic', reason: 'ON' } }));
    expect(await screen.findByText('summary_layout')).toBeInTheDocument();
  });

  it('falls back to no flags when the request fails', async () => {
    renderWith(<Flags />, mockApi({ flags: () => Promise.reject(new Error('x')) }));
    expect(await screen.findByText('none')).toBeInTheDocument();
  });

  it('throws when used outside the provider', () => {
    const spy = console.error;
    console.error = () => {};
    expect(() => render(<Flags />)).toThrow('useApp must be used inside AppProvider');
    console.error = spy;
  });
});
