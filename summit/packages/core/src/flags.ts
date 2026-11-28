import type { Variant } from './experiment.js';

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

export function evaluateFlag(_flag: FlagDefinition, _ctx: FlagContext): FlagEvaluation {
  throw new Error('not implemented');
}

export function parseFlagOverrides(_raw: string | undefined): FlagOverrides {
  throw new Error('not implemented');
}

export function evaluateFlags(_defs: FlagDefinition[], _ctx: FlagContext, _overrides: FlagOverrides = {}): Record<string, FlagEvaluation> {
  throw new Error('not implemented');
}
