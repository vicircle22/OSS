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

export function validateAnalysis(_raw: unknown, _ctx: { allowedUrls?: string[] } = {}): ValidateAnalysisResult {
  throw new Error('not implemented');
}
