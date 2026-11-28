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

const MAX_TAG_LENGTH = 30;

/** Shared progress so list, detail and action board always agree (PRD F-04). */
export function actionProgress(items: { isCompleted: boolean }[]): Progress {
  const total = items.length;
  const completed = items.filter((i) => i.isCompleted).length;
  if (total === 0) return { completed: 0, total: 0, percent: 0, label: '행동 없음' };
  return { completed, total, percent: Math.round((completed / total) * 100), label: `${completed}/${total}` };
}

export function normalizeTag(raw: string): string | null {
  const name = raw.trim().replace(/^#+/, '').replace(/\s+/g, ' ').trim().toLowerCase();
  if (name === '' || name.length > MAX_TAG_LENGTH) return null;
  return name;
}

/** User tags are always kept; AI tags only fill the remaining slots up to `max`. */
export function mergeTags(userTags: string[], aiTags: string[], max = 5): MergedTag[] {
  const seen = new Set<string>();
  const out: MergedTag[] = [];
  const add = (raw: string, origin: MergedTag['origin']) => {
    const name = normalizeTag(raw);
    if (name === null || seen.has(name)) return;
    seen.add(name);
    out.push({ name, origin });
  };
  userTags.forEach((t) => add(t, 'USER'));
  for (const t of aiTags) {
    if (out.length >= max) break;
    add(t, 'AI');
  }
  return out;
}
