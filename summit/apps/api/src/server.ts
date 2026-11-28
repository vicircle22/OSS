import { PGlite } from '@electric-sql/pglite';
import pg from 'pg';
import { buildApp } from './app.js';
import { loadConfig } from './config.js';
import { pgDb, pgliteDb, type Db } from './db.js';
import { migrate } from './migrations.js';
import { Store } from './store.js';

const config = loadConfig();

async function openDb(): Promise<Db> {
  if (config.databaseUrl) {
    const ssl = /sslmode=require/.test(config.databaseUrl) || config.environment === 'production' ? { rejectUnauthorized: false } : undefined;
    return pgDb(new pg.Pool({ connectionString: config.databaseUrl, max: 10, ...(ssl ? { ssl } : {}) }));
  }
  // DB-less demo: embedded WASM Postgres, persisted to PGLITE_DIR when set.
  return pgliteDb(new PGlite(config.pgliteDir ?? undefined));
}

const db = await openDb();
const applied = await migrate(db);
const store = new Store(db);
const { app, runner } = await buildApp({ store, config });
const recovered = await store.recoverStaleJobs(0);
app.log.info(
  { applied, recovered, db: config.databaseUrl ? 'postgres' : 'pglite', llm: config.openaiApiKey ? config.openaiModel : 'mock', env: config.environment },
  'starting AI SUMMIT API',
);

const shutdown = async (signal: string) => {
  app.log.info({ signal }, 'shutting down');
  await app.close();
  await runner.drain();
  await db.close();
  process.exit(0);
};
process.on('SIGTERM', () => void shutdown('SIGTERM'));
process.on('SIGINT', () => void shutdown('SIGINT'));

await app.listen({ port: config.port, host: config.host });
