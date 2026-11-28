import { normalizeUrl } from './url.js';

export interface ActionItemDraft {
  title: string;
  description: string;
  referenceUrl: string | null;
}

export interface AnalysisResult {
  headline: string;
  keyPoints: string[];
  importance: string;
  technologies: string[];
  keywords: string[];
  suggestedTags: string[];
  actionItems: ActionItemDraft[];
  noActionReason: string | null;
}

export type ValidateAnalysisResult = { ok: true; value: AnalysisResult } | { ok: false; errors: string[] };

const MAX_ITEMS = 5;

function text(value: unknown): string | null {
  return typeof value === 'string' && value.trim() !== '' ? value.trim() : null;
}

function uniqueList(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of value) {
    const t = text(item);
    if (t === null || seen.has(t.toLowerCase())) continue;
    seen.add(t.toLowerCase());
    out.push(t);
  }
  return out.slice(0, MAX_ITEMS);
}

function canonical(url: string): string | null {
  const n = normalizeUrl(url);
  return n.ok ? n.url : null;
}

/**
 * Validates the structured LLM response (PRD F-03/F-04). Structural problems are
 * errors; list noise is cleaned. Reference URLs not present in the source are dropped
 * so the model cannot invent documentation links.
 */
export function validateAnalysis(raw: unknown, ctx: { allowedUrls?: string[] } = {}): ValidateAnalysisResult {
  let data = raw;
  if (typeof raw === 'string') {
    try {
      data = JSON.parse(raw);
    } catch {
      return { ok: false, errors: ['INVALID_JSON'] };
    }
  }
  if (typeof data !== 'object' || data === null || Array.isArray(data)) {
    return { ok: false, errors: ['NOT_AN_OBJECT'] };
  }
  const obj = data as Record<string, unknown>;
  const errors: string[] = [];

  const headline = text(obj.headline);
  if (headline === null) errors.push('headline');

  const keyPoints = Array.isArray(obj.keyPoints) ? obj.keyPoints.map(text) : [];
  if (keyPoints.length < 1 || keyPoints.length > MAX_ITEMS || keyPoints.some((p) => p === null)) {
    errors.push('keyPoints');
  }

  const importance = text(obj.importance);
  if (importance === null) errors.push('importance');

  const allowed = new Set((ctx.allowedUrls ?? []).map(canonical).filter((u): u is string => u !== null));
  const rawItems = Array.isArray(obj.actionItems) ? obj.actionItems : null;
  const actionItems: ActionItemDraft[] = [];
  if (rawItems === null || rawItems.length > MAX_ITEMS) {
    errors.push('actionItems');
  } else {
    rawItems.forEach((item, i) => {
      const entry = (typeof item === 'object' && item !== null ? item : {}) as Record<string, unknown>;
      const title = text(entry.title);
      const description = text(entry.description);
      if (title === null || description === null) {
        errors.push(`actionItems[${i}]`);
        return;
      }
      const ref = typeof entry.referenceUrl === 'string' ? canonical(entry.referenceUrl) : null;
      actionItems.push({ title, description, referenceUrl: ref !== null && allowed.has(ref) ? ref : null });
    });
  }

  const noActionReason = text(obj.noActionReason);
  if (rawItems !== null && rawItems.length === 0 && noActionReason === null) errors.push('noActionReason');

  if (errors.length > 0) return { ok: false, errors };
  return {
    ok: true,
    value: {
      headline: headline as string,
      keyPoints: keyPoints as string[],
      importance: importance as string,
      technologies: uniqueList(obj.technologies),
      keywords: uniqueList(obj.keywords),
      suggestedTags: uniqueList(obj.suggestedTags),
      actionItems,
      noActionReason: actionItems.length === 0 ? noActionReason : null,
    },
  };
}
