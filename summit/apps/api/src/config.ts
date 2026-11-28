export interface Config {
  port: number;
  host: string;
  environment: string;
  databaseUrl: string | null;
  pgliteDir: string | null;
  openaiApiKey: string | null;
  openaiModel: string;
  corsOrigins: string[];
  flagOverrides: string | undefined;
  betaUsers: string[];
  version: string;
}

const list = (raw: string | undefined): string[] =>
  (raw ?? '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  return {
    port: Number(env.PORT ?? 8080),
    host: env.HOST ?? '0.0.0.0',
    environment: env.APP_ENV ?? 'development',
    databaseUrl: env.DATABASE_URL || null,
    pgliteDir: env.PGLITE_DIR || null,
    openaiApiKey: env.OPENAI_API_KEY || null,
    openaiModel: env.OPENAI_MODEL || 'gpt-4.1-mini',
    corsOrigins: list(env.CORS_ORIGINS ?? 'http://localhost:5173'),
    flagOverrides: env.FLAG_OVERRIDES,
    betaUsers: list(env.BETA_USERS),
    version: env.APP_VERSION ?? env.RENDER_GIT_COMMIT?.slice(0, 7) ?? 'dev',
  };
}
