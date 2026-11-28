import { describe, expect, it } from 'vitest';
import { actionProgress, mergeTags, normalizeTag } from './content.js';

describe('actionProgress', () => {
  it('counts completed items out of all items', () => {
    expect(actionProgress([{ isCompleted: true }, { isCompleted: false }, { isCompleted: false }])).toEqual({
      completed: 1,
      total: 3,
      percent: 33,
      label: '1/3',
    });
  });

  it('returns a no-action state without dividing by zero', () => {
    expect(actionProgress([])).toEqual({ completed: 0, total: 0, percent: 0, label: '행동 없음' });
  });

  it('reports 100 percent when everything is done', () => {
    expect(actionProgress([{ isCompleted: true }, { isCompleted: true }]).percent).toBe(100);
  });
});

describe('normalizeTag', () => {
  it('trims, collapses spaces, strips a leading # and lowercases latin letters', () => {
    expect(normalizeTag('  #Large   Language Model ')).toBe('large language model');
    expect(normalizeTag('개발')).toBe('개발');
  });

  it('returns null for empty or over-long tags', () => {
    expect(normalizeTag('   ')).toBeNull();
    expect(normalizeTag('#')).toBeNull();
    expect(normalizeTag('x'.repeat(31))).toBeNull();
  });
});

describe('mergeTags', () => {
  it('keeps user tags first and fills remaining slots with AI tags', () => {
    expect(mergeTags(['MCP', 'agent'], ['mcp', 'llm', 'tool', 'rag', 'eval', 'extra'])).toEqual([
      { name: 'mcp', origin: 'USER' },
      { name: 'agent', origin: 'USER' },
      { name: 'llm', origin: 'AI' },
      { name: 'tool', origin: 'AI' },
      { name: 'rag', origin: 'AI' },
    ]);
  });

  it('never drops user tags even beyond the limit and skips invalid tags', () => {
    const user = ['a', 'b', 'c', 'd', 'e', 'f'];
    expect(mergeTags(user, ['g']).map((t) => t.name)).toEqual(user);
    expect(mergeTags(['', '#'], ['  '])).toEqual([]);
  });
});
