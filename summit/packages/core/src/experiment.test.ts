import { describe, expect, it } from 'vitest';
import { assignVariant, bucket } from './experiment.js';

const ab = [
  { name: 'control', weight: 50 },
  { name: 'treatment', weight: 50 },
];

describe('bucket', () => {
  it('is deterministic and stays within 0..9999', () => {
    expect(bucket('exp', 'user-1')).toBe(bucket('exp', 'user-1'));
    for (let i = 0; i < 1000; i += 1) {
      const b = bucket('exp', `u${i}`);
      expect(b).toBeGreaterThanOrEqual(0);
      expect(b).toBeLessThan(10000);
    }
  });

  it('depends on the seed so experiments are independent', () => {
    const same = Array.from({ length: 200 }, (_, i) => bucket('a', `u${i}`) === bucket('b', `u${i}`));
    expect(same.filter(Boolean).length).toBeLessThan(5);
  });
});

describe('assignVariant', () => {
  it('returns the same variant for the same user every time', () => {
    const first = assignVariant('summary_layout', 'visitor-42', ab);
    for (let i = 0; i < 20; i += 1) expect(assignVariant('summary_layout', 'visitor-42', ab)).toBe(first);
  });

  it('splits 10,000 users close to the configured weights', () => {
    const counts = { control: 0, treatment: 0 };
    for (let i = 0; i < 10000; i += 1) counts[assignVariant('summary_layout', `user-${i}`, ab) as keyof typeof counts] += 1;
    expect(counts.control).toBeGreaterThan(4700);
    expect(counts.control).toBeLessThan(5300);
  });

  it('honors uneven weights and ignores zero-weight variants', () => {
    const variants = [
      { name: 'a', weight: 90 },
      { name: 'b', weight: 10 },
      { name: 'off', weight: 0 },
    ];
    const tally: Record<string, number> = {};
    for (let i = 0; i < 10000; i += 1) {
      const v = assignVariant('uneven', `user-${i}`, variants);
      tally[v] = (tally[v] ?? 0) + 1;
    }
    expect(tally.off).toBeUndefined();
    expect(tally.b).toBeGreaterThan(800);
    expect(tally.b).toBeLessThan(1200);
  });

  it('rejects an empty or zero-weight variant list', () => {
    expect(() => assignVariant('x', 'u', [])).toThrow('NO_VARIANTS');
    expect(() => assignVariant('x', 'u', [{ name: 'a', weight: 0 }])).toThrow('NO_VARIANTS');
  });
});
