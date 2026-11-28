import { actionProgress, mergeTags, normalizeTag, type AnalysisResult, type Progress } from '@vicircle22/ai-summit-core';
import type { Db, Queryable } from './db.js';

export type ContentStatus = 'SAVED' | 'EXTRACTING' | 'NEEDS_TEXT' | 'QUEUED' | 'ANALYZING' | 'READY' | 'FAILED';
export type JobStatus = 'QUEUED' | 'ANALYZING' | 'READY' | 'FAILED';

export interface TagView {
  name: string;
  origin: 'USER' | 'AI';
}

export interface ActionItemView {
  id: string;
  contentId: string;
  contentTitle?: string;
  title: string;
  description: string;
  referenceUrl: string | null;
  isCompleted: boolean;
  completedAt: string | null;
  createdAt: string;
}

export interface SummaryView {
  bodyVersion: number;
  headline: string;
  keyPoints: string[];
  importance: string;
  technologies: string[];
  keywords: string[];
  noActionReason: string | null;
  provider: string;
  model: string;
  generatedAt: string;
}

export interface ContentListItem {
  id: string;
  inputType: 'URL' | 'TEXT';
  title: string;
  source: string | null;
  category: string;
  status: ContentStatus;
  analysisStale: boolean;
  tags: TagView[];
  progress: Progress;
  createdAt: string;
}

export interface ContentDetail extends ContentListItem {
  sourceUrl: string | null;
  body: string | null;
  bodyVersion: number;
  errorCode: string | null;
  updatedAt: string;
  summary: SummaryView | null;
  actionItems: ActionItemView[];
  activeJobId: string | null;
}

export interface JobView {
  id: string;
  contentId: string;
  bodyVersion: number;
  status: JobStatus;
  attempt: number;
  errorCode: string | null;
}

export interface NewContent {
  inputType: 'URL' | 'TEXT';
  title: string;
  sourceUrl: string | null;
  normalizedUrl: string | null;
  source: string | null;
  body: string | null;
  category: string;
  status: ContentStatus;
  tags: string[];
}

export interface ContentPatch {
  title?: string;
  category?: string;
  body?: string;
  sourceUrl?: string | null;
  normalizedUrl?: string | null;
  source?: string | null;
  tags?: string[];
}

export interface ListQuery {
  q?: string;
  category?: string;
  tag?: string;
  status?: string;
  page: number;
  size: number;
}

type Row = Record<string, unknown>;

const iso = (v: unknown): string => (v instanceof Date ? v.toISOString() : new Date(String(v)).toISOString());
const isoOrNull = (v: unknown): string | null => (v === null || v === undefined ? null : iso(v));
const jsonList = (v: unknown): string[] => (typeof v === 'string' ? (JSON.parse(v) as string[]) : (v as string[]));
const str = (v: unknown): string | null => (v === null || v === undefined ? null : String(v));

function toAction(r: Row): ActionItemView {
  return {
    id: r.id as string,
    contentId: r.content_id as string,
    ...(r.content_title !== undefined ? { contentTitle: r.content_title as string } : {}),
    title: r.title as string,
    description: r.description as string,
    referenceUrl: str(r.reference_url),
    isCompleted: r.is_completed as boolean,
    completedAt: isoOrNull(r.completed_at),
    createdAt: iso(r.created_at),
  };
}

function toJob(r: Row): JobView {
  return {
    id: r.id as string,
    contentId: r.content_id as string,
    bodyVersion: r.body_version as number,
    status: r.status as JobStatus,
    attempt: r.attempt as number,
    errorCode: str(r.error_code),
  };
}

const TAG_NAMES_SQL = 'SELECT t.name FROM content_tags ct JOIN tags t ON t.id = ct.tag_id WHERE ct.content_id = $1 AND ct.origin = $2';

async function setTags(q: Queryable, contentId: string, tags: TagView[]): Promise<void> {
  for (const t of tags) {
    const { rows } = await q.query<{ id: number }>(
      'INSERT INTO tags (name) VALUES ($1) ON CONFLICT (name) DO UPDATE SET name = EXCLUDED.name RETURNING id',
      [t.name],
    );
    await q.query(
      'INSERT INTO content_tags (content_id, tag_id, origin) VALUES ($1, $2, $3) ON CONFLICT (content_id, tag_id) DO UPDATE SET origin = EXCLUDED.origin',
      [contentId, rows[0]!.id, t.origin],
    );
  }
}

export class Store {
  constructor(private readonly db: Db) {}

  async createContent(input: NewContent): Promise<string> {
    return this.db.tx(async (q) => {
      const { rows } = await q.query<{ id: string }>(
        `INSERT INTO contents (input_type, title, source_url, normalized_url, source, body, category, status)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8) RETURNING id`,
        [input.inputType, input.title, input.sourceUrl, input.normalizedUrl, input.source, input.body, input.category, input.status],
      );
      const id = rows[0]!.id;
      await setTags(q, id, mergeTags(input.tags, [], Number.MAX_SAFE_INTEGER));
      return id;
    });
  }

  async findByNormalizedUrl(url: string, exceptId?: string): Promise<{ id: string; title: string } | null> {
    const { rows } = await this.db.query<{ id: string; title: string }>(
      'SELECT id, title FROM contents WHERE normalized_url = $1 AND id::text <> $2',
      [url, exceptId ?? ''],
    );
    return rows[0] ?? null;
  }

  private async tagsFor(ids: string[]): Promise<Map<string, TagView[]>> {
    const map = new Map<string, TagView[]>();
    if (ids.length === 0) return map;
    const { rows } = await this.db.query<Row>(
      `SELECT ct.content_id, t.name, ct.origin FROM content_tags ct JOIN tags t ON t.id = ct.tag_id
       WHERE ct.content_id = ANY($1::uuid[]) ORDER BY ct.origin DESC, t.name`,
      [ids],
    );
    for (const r of rows) {
      const list = map.get(r.content_id as string) ?? [];
      list.push({ name: r.name as string, origin: r.origin as TagView['origin'] });
      map.set(r.content_id as string, list);
    }
    return map;
  }

  private async progressFor(ids: string[]): Promise<Map<string, Progress>> {
    const grouped = new Map<string, { isCompleted: boolean }[]>();
    if (ids.length > 0) {
      const { rows } = await this.db.query<Row>('SELECT content_id, is_completed FROM action_items WHERE content_id = ANY($1::uuid[])', [ids]);
      for (const r of rows) {
        const list = grouped.get(r.content_id as string) ?? [];
        list.push({ isCompleted: r.is_completed as boolean });
        grouped.set(r.content_id as string, list);
      }
    }
    return new Map(ids.map((id) => [id, actionProgress(grouped.get(id) ?? [])]));
  }

  async listContents(query: ListQuery): Promise<{ items: ContentListItem[]; total: number }> {
    const where: string[] = [];
    const params: unknown[] = [];
    const add = (sql: string, value: unknown) => {
      params.push(value);
      where.push(sql.replaceAll('$?', `$${params.length}`));
    };
    if (query.q) {
      const like = `%${query.q.replace(/[\\%_]/g, (m) => '\\' + m)}%`;
      add(
        `(c.title ILIKE $? OR c.body ILIKE $?
          OR EXISTS (SELECT 1 FROM summaries s WHERE s.content_id = c.id AND (s.headline ILIKE $? OR s.key_points::text ILIKE $?
            OR s.keywords::text ILIKE $? OR s.technologies::text ILIKE $?))
          OR EXISTS (SELECT 1 FROM content_tags ct JOIN tags t ON t.id = ct.tag_id WHERE ct.content_id = c.id AND t.name ILIKE $?))`,
        like,
      );
    }
    if (query.category) add('c.category = $?', query.category);
    if (query.status) add('c.status = $?', query.status);
    if (query.tag) {
      add(
        'EXISTS (SELECT 1 FROM content_tags ct JOIN tags t ON t.id = ct.tag_id WHERE ct.content_id = c.id AND t.name = $?)',
        normalizeTag(query.tag) ?? '',
      );
    }
    const whereSql = where.length > 0 ? `WHERE ${where.join(' AND ')}` : '';
    const count = await this.db.query<{ n: string }>(`SELECT count(*) AS n FROM contents c ${whereSql}`, params);
    const { rows } = await this.db.query<Row>(
      `SELECT c.* FROM contents c ${whereSql} ORDER BY c.created_at DESC, c.id DESC LIMIT ${query.size} OFFSET ${(query.page - 1) * query.size}`,
      params,
    );
    const ids = rows.map((r) => r.id as string);
    const [tags, progress] = await Promise.all([this.tagsFor(ids), this.progressFor(ids)]);
    return {
      total: Number(count.rows[0]!.n),
      items: rows.map((r) => ({
        id: r.id as string,
        inputType: r.input_type as ContentListItem['inputType'],
        title: r.title as string,
        source: str(r.source),
        category: r.category as string,
        status: r.status as ContentStatus,
        analysisStale: r.analysis_stale as boolean,
        tags: tags.get(r.id as string) ?? [],
        progress: progress.get(r.id as string)!,
        createdAt: iso(r.created_at),
      })),
    };
  }

  async getContent(id: string): Promise<ContentDetail | null> {
    const { rows } = await this.db.query<Row>('SELECT * FROM contents WHERE id = $1', [id]);
    const r = rows[0];
    if (!r) return null;
    const tags = await this.tagsFor([id]);
    const summaryRows = await this.db.query<Row>('SELECT * FROM summaries WHERE content_id = $1', [id]);
    const actions = await this.db.query<Row>('SELECT * FROM action_items WHERE content_id = $1 ORDER BY created_at, position, id', [id]);
    const job = await this.db.query<{ id: string }>("SELECT id FROM analysis_jobs WHERE content_id = $1 AND status IN ('QUEUED','ANALYZING')", [id]);
    const s = summaryRows.rows[0];
    const actionItems = actions.rows.map(toAction);
    return {
      id,
      inputType: r.input_type as ContentDetail['inputType'],
      title: r.title as string,
      sourceUrl: str(r.source_url),
      source: str(r.source),
      body: str(r.body),
      bodyVersion: r.body_version as number,
      category: r.category as string,
      status: r.status as ContentStatus,
      analysisStale: r.analysis_stale as boolean,
      errorCode: str(r.error_code),
      createdAt: iso(r.created_at),
      updatedAt: iso(r.updated_at),
      tags: tags.get(id) ?? [],
      progress: actionProgress(actionItems),
      actionItems,
      activeJobId: job.rows[0]?.id ?? null,
      summary: s
        ? {
            bodyVersion: s.body_version as number,
            headline: s.headline as string,
            keyPoints: jsonList(s.key_points),
            importance: s.importance as string,
            technologies: jsonList(s.technologies),
            keywords: jsonList(s.keywords),
            noActionReason: str(s.no_action_reason),
            provider: s.provider as string,
            model: s.model as string,
            generatedAt: iso(s.generated_at),
          }
        : null,
    };
  }

  /** Applies allowed edits. A body change bumps bodyVersion and marks an existing analysis stale. */
  async updateContent(id: string, patch: ContentPatch): Promise<boolean> {
    return this.db.tx(async (q) => {
      const { rows } = await q.query<Row>('SELECT body, status FROM contents WHERE id = $1 FOR UPDATE', [id]);
      const current = rows[0];
      if (!current) return false;
      const sets: string[] = ['updated_at = now()'];
      const params: unknown[] = [];
      const set = (col: string, value: unknown) => {
        params.push(value);
        sets.push(`${col} = $${params.length}`);
      };
      if (patch.title !== undefined) set('title', patch.title);
      if (patch.category !== undefined) set('category', patch.category);
      if (patch.sourceUrl !== undefined) {
        set('source_url', patch.sourceUrl);
        set('normalized_url', patch.normalizedUrl ?? null);
        set('source', patch.source ?? null);
      }
      if (patch.body !== undefined && patch.body !== current.body) {
        set('body', patch.body);
        sets.push('body_version = body_version + 1');
        const hasSummary = (await q.query('SELECT 1 FROM summaries WHERE content_id = $1', [id])).rows.length > 0;
        if (hasSummary) sets.push('analysis_stale = true');
        if (current.status === 'NEEDS_TEXT') sets.push("status = 'SAVED'");
      }
      params.push(id);
      await q.query(`UPDATE contents SET ${sets.join(', ')} WHERE id = $${params.length}`, params);
      if (patch.tags !== undefined) {
        await q.query("DELETE FROM content_tags WHERE content_id = $1 AND origin = 'USER'", [id]);
        await setTags(q, id, mergeTags(patch.tags, [], Number.MAX_SAFE_INTEGER));
      }
      return true;
    });
  }

  async deleteContent(id: string): Promise<boolean> {
    const { rows } = await this.db.query('DELETE FROM contents WHERE id = $1 RETURNING id', [id]);
    return rows.length > 0;
  }

  /** Returns the active job for the content, or creates one (one active job per content). */
  async enqueueAnalysis(contentId: string): Promise<{ job: JobView; created: boolean } | null> {
    return this.db.tx(async (q) => {
      const { rows } = await q.query<Row>('SELECT body_version FROM contents WHERE id = $1 FOR UPDATE', [contentId]);
      if (!rows[0]) return null;
      const active = await q.query<Row>("SELECT * FROM analysis_jobs WHERE content_id = $1 AND status IN ('QUEUED','ANALYZING')", [contentId]);
      if (active.rows[0]) return { job: toJob(active.rows[0]), created: false };
      const inserted = await q.query<Row>(
        "INSERT INTO analysis_jobs (content_id, body_version, status) VALUES ($1, $2, 'QUEUED') RETURNING *",
        [contentId, rows[0].body_version],
      );
      await q.query("UPDATE contents SET status = 'QUEUED', error_code = NULL, updated_at = now() WHERE id = $1", [contentId]);
      return { job: toJob(inserted.rows[0]!), created: true };
    });
  }

  async getJob(id: string): Promise<JobView | null> {
    const { rows } = await this.db.query<Row>('SELECT * FROM analysis_jobs WHERE id = $1', [id]);
    return rows[0] ? toJob(rows[0]) : null;
  }

  async markJobAnalyzing(jobId: string, provider: string): Promise<JobView | null> {
    return this.db.tx(async (q) => {
      const { rows } = await q.query<Row>(
        `UPDATE analysis_jobs SET status = 'ANALYZING', attempt = attempt + 1, provider = $2, started_at = now(), updated_at = now()
         WHERE id = $1 AND status = 'QUEUED' RETURNING *`,
        [jobId, provider],
      );
      if (!rows[0]) return null;
      await q.query("UPDATE contents SET status = 'ANALYZING', updated_at = now() WHERE id = $1", [rows[0].content_id]);
      return toJob(rows[0]);
    });
  }

  async failJob(jobId: string, errorCode: string): Promise<void> {
    await this.db.tx(async (q) => {
      const { rows } = await q.query<Row>(
        "UPDATE analysis_jobs SET status = 'FAILED', error_code = $2, finished_at = now(), updated_at = now() WHERE id = $1 RETURNING content_id",
        [jobId, errorCode],
      );
      if (rows[0]) {
        await q.query("UPDATE contents SET status = 'FAILED', error_code = $2, updated_at = now() WHERE id = $1", [rows[0].content_id, errorCode]);
      }
    });
  }

  /**
   * Saves summary, tags and actions in one transaction. Discards the result when the
   * content was deleted or its body changed after the job started (PRD F-02/F-05).
   * Completed actions survive re-analysis; incomplete ones are replaced.
   */
  async completeJob(job: JobView, result: AnalysisResult, meta: { provider: string; model: string; promptVersion: string }): Promise<'SAVED' | 'DISCARDED'> {
    return this.db.tx(async (q) => {
      const { rows } = await q.query<Row>('SELECT body_version FROM contents WHERE id = $1 FOR UPDATE', [job.contentId]);
      if (!rows[0] || rows[0].body_version !== job.bodyVersion) {
        await q.query(
          "UPDATE analysis_jobs SET status = 'FAILED', error_code = 'STALE_BODY', finished_at = now(), updated_at = now() WHERE id = $1",
          [job.id],
        );
        if (rows[0]) await q.query("UPDATE contents SET status = 'FAILED', error_code = 'STALE_BODY', updated_at = now() WHERE id = $1", [job.contentId]);
        return 'DISCARDED';
      }
      await q.query(
        `INSERT INTO summaries (content_id, body_version, headline, key_points, importance, technologies, keywords, no_action_reason, provider, model, prompt_version)
         VALUES ($1,$2,$3,$4::jsonb,$5,$6::jsonb,$7::jsonb,$8,$9,$10,$11)
         ON CONFLICT (content_id) DO UPDATE SET body_version = EXCLUDED.body_version, headline = EXCLUDED.headline,
           key_points = EXCLUDED.key_points, importance = EXCLUDED.importance, technologies = EXCLUDED.technologies,
           keywords = EXCLUDED.keywords, no_action_reason = EXCLUDED.no_action_reason, provider = EXCLUDED.provider,
           model = EXCLUDED.model, prompt_version = EXCLUDED.prompt_version, generated_at = now()`,
        [
          job.contentId,
          job.bodyVersion,
          result.headline,
          JSON.stringify(result.keyPoints),
          result.importance,
          JSON.stringify(result.technologies),
          JSON.stringify(result.keywords),
          result.noActionReason,
          meta.provider,
          meta.model,
          meta.promptVersion,
        ],
      );
      await q.query('DELETE FROM action_items WHERE content_id = $1 AND is_completed = false', [job.contentId]);
      for (const [position, a] of result.actionItems.entries()) {
        await q.query('INSERT INTO action_items (content_id, title, description, reference_url, position) VALUES ($1,$2,$3,$4,$5)', [
          job.contentId,
          a.title,
          a.description,
          a.referenceUrl,
          position,
        ]);
      }
      const userTags = await q.query<{ name: string }>(TAG_NAMES_SQL, [job.contentId, 'USER']);
      await q.query("DELETE FROM content_tags WHERE content_id = $1 AND origin = 'AI'", [job.contentId]);
      const merged = mergeTags(userTags.rows.map((t) => t.name), result.suggestedTags);
      await setTags(q, job.contentId, merged.filter((t) => t.origin === 'AI'));
      await q.query("UPDATE contents SET status = 'READY', analysis_stale = false, error_code = NULL, updated_at = now() WHERE id = $1", [job.contentId]);
      await q.query("UPDATE analysis_jobs SET status = 'READY', finished_at = now(), updated_at = now() WHERE id = $1", [job.id]);
      return 'SAVED';
    });
  }

  /** Marks jobs stuck in progress (e.g. after a restart) as FAILED so users can retry. */
  async recoverStaleJobs(olderThanSeconds: number): Promise<number> {
    const { rows } = await this.db.query<{ id: string }>(
      "SELECT id FROM analysis_jobs WHERE status IN ('QUEUED','ANALYZING') AND updated_at <= now() - make_interval(secs => $1)",
      [olderThanSeconds],
    );
    for (const r of rows) await this.failJob(r.id, 'INTERRUPTED');
    return rows.length;
  }

  async listActionItems(filter: { completed?: boolean; contentId?: string }): Promise<ActionItemView[]> {
    const where: string[] = [];
    const params: unknown[] = [];
    if (filter.completed !== undefined) {
      params.push(filter.completed);
      where.push(`a.is_completed = $${params.length}`);
    }
    if (filter.contentId) {
      params.push(filter.contentId);
      where.push(`a.content_id = $${params.length}`);
    }
    const { rows } = await this.db.query<Row>(
      `SELECT a.*, c.title AS content_title FROM action_items a JOIN contents c ON c.id = a.content_id
       ${where.length ? `WHERE ${where.join(' AND ')}` : ''} ORDER BY a.is_completed, c.created_at DESC, a.created_at, a.position, a.id`,
      params,
    );
    return rows.map(toAction);
  }

  /** The server decides completedAt; repeating the same completion keeps the first timestamp. */
  async updateActionItem(id: string, patch: { title?: string; description?: string; isCompleted?: boolean }): Promise<ActionItemView | null> {
    const sets: string[] = ['updated_at = now()'];
    const params: unknown[] = [];
    if (patch.title !== undefined) {
      params.push(patch.title);
      sets.push(`title = $${params.length}`);
    }
    if (patch.description !== undefined) {
      params.push(patch.description);
      sets.push(`description = $${params.length}`);
    }
    if (patch.isCompleted !== undefined) {
      params.push(patch.isCompleted);
      sets.push(`completed_at = CASE WHEN $${params.length}::boolean THEN COALESCE(completed_at, now()) ELSE NULL END`);
      sets.push(`is_completed = $${params.length}::boolean`);
    }
    params.push(id);
    const { rows } = await this.db.query<Row>(`UPDATE action_items SET ${sets.join(', ')} WHERE id = $${params.length} RETURNING *`, params);
    return rows[0] ? toAction(rows[0]) : null;
  }

  async deleteActionItem(id: string): Promise<boolean> {
    const { rows } = await this.db.query('DELETE FROM action_items WHERE id = $1 RETURNING id', [id]);
    return rows.length > 0;
  }

  async listTags(): Promise<{ name: string; count: number }[]> {
    const { rows } = await this.db.query<{ name: string; count: string }>(
      `SELECT t.name, count(ct.content_id) AS count FROM tags t JOIN content_tags ct ON ct.tag_id = t.id
       GROUP BY t.name ORDER BY count(ct.content_id) DESC, t.name`,
    );
    return rows.map((r) => ({ name: r.name, count: Number(r.count) }));
  }

  async recordEvent(e: { visitorId: string; name: string; experiment: string | null; variant: string | null; contentId: string | null }): Promise<void> {
    await this.db.query('INSERT INTO events (visitor_id, name, experiment, variant, content_id) VALUES ($1,$2,$3,$4,$5)', [
      e.visitorId,
      e.name,
      e.experiment,
      e.variant,
      e.contentId,
    ]);
  }

  /** Distinct visitors and raw event counts per variant and event name, for A/B readouts. */
  async experimentStats(experiment: string): Promise<{ variant: string; name: string; visitors: number; events: number }[]> {
    const { rows } = await this.db.query<Row>(
      `SELECT variant, name, count(DISTINCT visitor_id) AS visitors, count(*) AS events FROM events
       WHERE experiment = $1 AND variant IS NOT NULL GROUP BY variant, name ORDER BY variant, name`,
      [experiment],
    );
    return rows.map((r) => ({ variant: r.variant as string, name: r.name as string, visitors: Number(r.visitors), events: Number(r.events) }));
  }

  async ping(): Promise<void> {
    await this.db.query('SELECT 1');
  }
}
