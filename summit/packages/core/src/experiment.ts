export interface Variant {
  name: string;
  weight: number;
}

export function bucket(_seed: string, _userId: string): number {
  throw new Error('not implemented');
}

export function assignVariant(_experiment: string, _userId: string, _variants: Variant[]): string {
  throw new Error('not implemented');
}
