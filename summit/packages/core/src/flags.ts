import { assignVariant, bucket, type Variant } from './experiment.js';

export interface FlagDefinition {
  key: string;
  description?: string;
  enabled: boolean;
  environments?: string[];
  allowUsers?: string[];
  denyUsers?: string[];
  rolloutPercent?: number;
  variants?: Variant[];
}

export interface FlagContext {
  userId: string;
  environment: string;
}

export type FlagReason = 'DISABLED' | 'ENVIRONMENT' | 'DENIED' | 'TARGETED' | 'ROLLOUT' | 'ON';

export interface FlagEvaluation {
  key: string;
  enabled: boolean;
  variant: string | null;
  reason: FlagReason;
}

export type FlagOverrides = Record<string, Partial<Pick<FlagDefinition, 'enabled' | 'rolloutPercent'>>>;

/**
 * Evaluation order: master switch → environment → deny list → allow list →
 * percentage rollout → variant assignment. Rollout uses a stable bucket, so a
 * user included at 10% stays included at 50% (canary safety).
 */
export function evaluateFlag(flag: FlagDefinition, ctx: FlagContext): FlagEvaluation {
  const off = (reason: FlagReason): FlagEvaluation => ({ key: flag.key, enabled: false, variant: null, reason });
  const on = (reason: FlagReason): FlagEvaluation => ({
    key: flag.key,
    enabled: true,
    variant: flag.variants && flag.variants.length > 0 ? assignVariant(flag.key, ctx.userId, flag.variants) : null,
    reason,
  });

  if (!flag.enabled) return off('DISABLED');
  if (flag.environments && !flag.environments.includes(ctx.environment)) return off('ENVIRONMENT');
  if (flag.denyUsers?.includes(ctx.userId)) return off('DENIED');
  if (flag.allowUsers?.includes(ctx.userId)) return on('TARGETED');
  if (flag.rolloutPercent !== undefined) {
    return bucket(`rollout:${flag.key}`, ctx.userId) < flag.rolloutPercent * 100 ? on('ROLLOUT') : off('ROLLOUT');
  }
  return on('ON');
}

/** Parses "key=on,key2=off,key3=25" (e.g. from the FLAG_OVERRIDES env var). */
export function parseFlagOverrides(raw: string | undefined): FlagOverrides {
  const out: FlagOverrides = {};
  for (const pair of (raw ?? '').split(',')) {
    const [key, value] = pair.split('=').map((s) => s.trim());
    if (!key || !value) continue;
    if (value === 'on') out[key] = { enabled: true };
    else if (value === 'off') out[key] = { enabled: false };
    else if (/^\d{1,3}$/.test(value) && Number(value) <= 100) out[key] = { enabled: true, rolloutPercent: Number(value) };
  }
  return out;
}

export function evaluateFlags(defs: FlagDefinition[], ctx: FlagContext, overrides: FlagOverrides = {}): Record<string, FlagEvaluation> {
  const out: Record<string, FlagEvaluation> = {};
  for (const def of defs) out[def.key] = evaluateFlag({ ...def, ...overrides[def.key] }, ctx);
  return out;
}
