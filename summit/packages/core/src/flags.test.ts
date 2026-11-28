import { describe, expect, it } from 'vitest';
import { evaluateFlag, evaluateFlags, parseFlagOverrides, type FlagDefinition } from './flags.js';

const ctx = { userId: 'visitor-1', environment: 'production' };

describe('evaluateFlag', () => {
  it('is off when the master switch is off, even for allow-listed users', () => {
    const flag: FlagDefinition = { key: 'f', enabled: false, allowUsers: ['visitor-1'] };
    expect(evaluateFlag(flag, ctx)).toEqual({ key: 'f', enabled: false, variant: null, reason: 'DISABLED' });
  });

  it('is off outside the listed environments', () => {
    const flag: FlagDefinition = { key: 'f', enabled: true, environments: ['development', 'preview'] };
    expect(evaluateFlag(flag, ctx).reason).toBe('ENVIRONMENT');
    expect(evaluateFlag(flag, { ...ctx, environment: 'preview' }).enabled).toBe(true);
  });

  it('applies deny before allow and allow before rollout', () => {
    const flag: FlagDefinition = { key: 'f', enabled: true, rolloutPercent: 0, allowUsers: ['a', 'b'], denyUsers: ['b'] };
    expect(evaluateFlag(flag, { ...ctx, userId: 'a' })).toMatchObject({ enabled: true, reason: 'TARGETED' });
    expect(evaluateFlag(flag, { ...ctx, userId: 'b' })).toMatchObject({ enabled: false, reason: 'DENIED' });
    expect(evaluateFlag(flag, { ...ctx, userId: 'c' })).toMatchObject({ enabled: false, reason: 'ROLLOUT' });
  });

  it('rolls out to roughly the configured percentage of users, stably', () => {
    const flag: FlagDefinition = { key: 'canary', enabled: true, rolloutPercent: 10 };
    let on = 0;
    for (let i = 0; i < 10000; i += 1) if (evaluateFlag(flag, { ...ctx, userId: `u${i}` }).enabled) on += 1;
    expect(on).toBeGreaterThan(850);
    expect(on).toBeLessThan(1150);
    expect(evaluateFlag(flag, ctx)).toEqual(evaluateFlag(flag, ctx));
  });

  it('keeps users who were in at 10% when the rollout grows to 50%', () => {
    const at = (p: number, u: string) => evaluateFlag({ key: 'canary', enabled: true, rolloutPercent: p }, { ...ctx, userId: u }).enabled;
    for (let i = 0; i < 2000; i += 1) if (at(10, `u${i}`)) expect(at(50, `u${i}`)).toBe(true);
  });

  it('assigns a variant when the flag defines an experiment', () => {
    const flag: FlagDefinition = {
      key: 'summary_layout',
      enabled: true,
      variants: [
        { name: 'classic', weight: 50 },
        { name: 'action_first', weight: 50 },
      ],
    };
    const result = evaluateFlag(flag, ctx);
    expect(result.enabled).toBe(true);
    expect(['classic', 'action_first']).toContain(result.variant);
  });

  it('is fully on with no extra rules', () => {
    expect(evaluateFlag({ key: 'f', enabled: true }, ctx)).toEqual({ key: 'f', enabled: true, variant: null, reason: 'ON' });
  });
});

describe('parseFlagOverrides and evaluateFlags', () => {
  it('parses KEY=on|off|percent pairs and ignores junk', () => {
    expect(parseFlagOverrides('ai_analysis=off, canary=25 ,beta=on,bad,x=maybe')).toEqual({
      ai_analysis: { enabled: false },
      canary: { enabled: true, rolloutPercent: 25 },
      beta: { enabled: true },
    });
    expect(parseFlagOverrides(undefined)).toEqual({});
  });

  it('applies overrides on top of definitions and evaluates them all', () => {
    const defs: FlagDefinition[] = [
      { key: 'ai_analysis', enabled: true },
      { key: 'canary', enabled: false },
    ];
    const result = evaluateFlags(defs, ctx, parseFlagOverrides('ai_analysis=off,canary=100'));
    expect(result.ai_analysis?.enabled).toBe(false);
    expect(result.canary?.enabled).toBe(true);
  });
});
