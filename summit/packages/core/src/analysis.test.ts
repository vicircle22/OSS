import { describe, expect, it } from 'vitest';
import { validateAnalysis } from './analysis.js';

const valid = {
  headline: 'MCP 서버를 만드는 방법을 소개한다.',
  keyPoints: ['도구 정의', '전송 방식'],
  importance: '에이전트에 사내 도구를 연결할 때 참고할 수 있다.',
  technologies: ['MCP', 'TypeScript'],
  keywords: ['agent', 'tool'],
  suggestedTags: ['개발'],
  actionItems: [
    { title: '예제 서버를 실행한다', description: '본문 예제를 실행하고 응답을 기록하면 완료', referenceUrl: 'https://example.com/mcp' },
  ],
  noActionReason: null,
};

describe('validateAnalysis', () => {
  it('accepts a valid object and a valid JSON string', () => {
    const fromObject = validateAnalysis(valid, { allowedUrls: ['https://example.com/mcp'] });
    expect(fromObject.ok).toBe(true);
    const fromString = validateAnalysis(JSON.stringify(valid), { allowedUrls: ['https://example.com/mcp'] });
    expect(fromString).toEqual(fromObject);
  });

  it('rejects broken JSON and non-objects', () => {
    expect(validateAnalysis('{oops')).toEqual({ ok: false, errors: ['INVALID_JSON'] });
    expect(validateAnalysis([1, 2])).toEqual({ ok: false, errors: ['NOT_AN_OBJECT'] });
  });

  it('reports every missing or empty required field', () => {
    const result = validateAnalysis({ ...valid, headline: '  ', keyPoints: [], importance: 3 });
    expect(result).toEqual({ ok: false, errors: ['headline', 'keyPoints', 'importance'] });
  });

  it('rejects more than five key points or action items', () => {
    const many = Array.from({ length: 6 }, (_, i) => `point ${i}`);
    const items = Array.from({ length: 6 }, () => valid.actionItems[0]);
    expect(validateAnalysis({ ...valid, keyPoints: many })).toEqual({ ok: false, errors: ['keyPoints'] });
    expect(validateAnalysis({ ...valid, actionItems: items })).toEqual({ ok: false, errors: ['actionItems'] });
  });

  it('trims, dedupes and caps tag-like lists at five', () => {
    const result = validateAnalysis({
      ...valid,
      technologies: [' MCP ', 'mcp', 'A', 'B', 'C', 'D', 'E'],
      keywords: undefined,
    });
    expect(result.ok && result.value.technologies).toEqual(['MCP', 'A', 'B', 'C', 'D']);
    expect(result.ok && result.value.keywords).toEqual([]);
  });

  it('requires a reason when there are no action items', () => {
    expect(validateAnalysis({ ...valid, actionItems: [], noActionReason: null })).toEqual({
      ok: false,
      errors: ['noActionReason'],
    });
    const ok = validateAnalysis({ ...valid, actionItems: [], noActionReason: '정보성 글이다.' });
    expect(ok.ok && ok.value.noActionReason).toBe('정보성 글이다.');
  });

  it('flags action items without title or description', () => {
    const result = validateAnalysis({ ...valid, actionItems: [{ title: '', description: 'x' }] });
    expect(result).toEqual({ ok: false, errors: ['actionItems[0]'] });
  });

  it('drops reference URLs that do not appear in the source', () => {
    const result = validateAnalysis(valid, { allowedUrls: ['https://other.example/'] });
    expect(result.ok && result.value.actionItems[0]?.referenceUrl).toBeNull();
  });
});
