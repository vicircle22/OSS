export interface Progress {
  completed: number;
  total: number;
  percent: number;
  label: string;
}

export interface MergedTag {
  name: string;
  origin: 'USER' | 'AI';
}

export function actionProgress(_items: { isCompleted: boolean }[]): Progress {
  throw new Error('not implemented');
}

export function normalizeTag(_raw: string): string | null {
  throw new Error('not implemented');
}

export function mergeTags(_userTags: string[], _aiTags: string[], _max = 5): MergedTag[] {
  throw new Error('not implemented');
}
