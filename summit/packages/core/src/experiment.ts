export interface Variant {
  name: string;
  weight: number;
}

/** FNV-1a 32-bit hash followed by a murmur3 finalizer for good avalanche on similar IDs. */
function hash32(input: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < input.length; i += 1) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  h ^= h >>> 16;
  h = Math.imul(h, 0x85ebca6b);
  h ^= h >>> 13;
  h = Math.imul(h, 0xc2b2ae35);
  h ^= h >>> 16;
  return h >>> 0;
}

/** Stable bucket 0..9999 for a user within a seed (flag or experiment key). */
export function bucket(seed: string, userId: string): number {
  return hash32(`${seed}:${userId}`) % 10000;
}

/**
 * Deterministically assigns a user to a weighted variant. The same user and
 * experiment always yield the same variant, so no assignment storage is needed.
 */
export function assignVariant(experiment: string, userId: string, variants: Variant[]): string {
  const active = variants.filter((v) => v.weight > 0);
  const total = active.reduce((sum, v) => sum + v.weight, 0);
  if (active.length === 0 || total <= 0) throw new Error('NO_VARIANTS');
  const point = (bucket(experiment, userId) / 10000) * total;
  let cumulative = 0;
  for (const v of active) {
    cumulative += v.weight;
    if (point < cumulative) return v.name;
  }
  /* c8 ignore next */
  return active[active.length - 1]!.name;
}
