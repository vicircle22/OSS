import type { Db } from './db.js';

const MIGRATIONS: { version: number; sql: string }[] = [
  {
    version: 1,
    sql: `
CREATE TABLE contents (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  input_type text NOT NULL CHECK (input_type IN ('URL', 'TEXT')),
  title text NOT NULL,
  source_url text,
  normalized_url text UNIQUE,
  source text,
  body text,
  body_version integer NOT NULL DEFAULT 1,
  category text NOT NULL DEFAULT '미분류',
  status text NOT NULL CHECK (status IN ('SAVED','EXTRACTING','NEEDS_TEXT','QUEUED','ANALYZING','READY','FAILED')),
  analysis_stale boolean NOT NULL DEFAULT false,
  error_code text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX contents_created_idx ON contents (created_at DESC);

CREATE TABLE summaries (
  content_id uuid PRIMARY KEY REFERENCES contents(id) ON DELETE CASCADE,
  body_version integer NOT NULL,
  headline text NOT NULL,
  key_points jsonb NOT NULL,
  importance text NOT NULL,
  technologies jsonb NOT NULL,
  keywords jsonb NOT NULL,
  no_action_reason text,
  provider text NOT NULL,
  model text NOT NULL,
  prompt_version text NOT NULL,
  generated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE action_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  content_id uuid NOT NULL REFERENCES contents(id) ON DELETE CASCADE,
  title text NOT NULL,
  description text NOT NULL,
  reference_url text,
  origin text NOT NULL DEFAULT 'AI',
  position integer NOT NULL DEFAULT 0,
  is_completed boolean NOT NULL DEFAULT false,
  completed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX action_items_content_idx ON action_items (content_id);

CREATE TABLE tags (
  id serial PRIMARY KEY,
  name text NOT NULL UNIQUE
);

CREATE TABLE content_tags (
  content_id uuid NOT NULL REFERENCES contents(id) ON DELETE CASCADE,
  tag_id integer NOT NULL REFERENCES tags(id) ON DELETE CASCADE,
  origin text NOT NULL CHECK (origin IN ('USER', 'AI')),
  PRIMARY KEY (content_id, tag_id)
);

CREATE TABLE analysis_jobs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  content_id uuid NOT NULL REFERENCES contents(id) ON DELETE CASCADE,
  body_version integer NOT NULL,
  status text NOT NULL CHECK (status IN ('QUEUED','ANALYZING','READY','FAILED')),
  attempt integer NOT NULL DEFAULT 0,
  provider text,
  error_code text,
  created_at timestamptz NOT NULL DEFAULT now(),
  started_at timestamptz,
  finished_at timestamptz,
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX analysis_jobs_one_active ON analysis_jobs (content_id) WHERE status IN ('QUEUED', 'ANALYZING');

CREATE TABLE events (
  id bigserial PRIMARY KEY,
  visitor_id text NOT NULL,
  name text NOT NULL,
  experiment text,
  variant text,
  content_id uuid,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX events_experiment_idx ON events (experiment, variant, name);
`,
  },
];

export async function migrate(db: Db): Promise<number[]> {
  await db.exec('CREATE TABLE IF NOT EXISTS schema_migrations (version integer PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now())');
  const done = new Set((await db.query<{ version: number }>('SELECT version FROM schema_migrations')).rows.map((r) => r.version));
  const applied: number[] = [];
  for (const m of MIGRATIONS) {
    if (done.has(m.version)) continue;
    await db.tx(async (q) => {
      for (const statement of m.sql.split(/;\s*\n/).map((s) => s.trim()).filter(Boolean)) await q.query(statement);
      await q.query('INSERT INTO schema_migrations (version) VALUES ($1)', [m.version]);
    });
    applied.push(m.version);
  }
  return applied;
}
