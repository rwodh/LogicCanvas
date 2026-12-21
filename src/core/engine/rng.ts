import type { Rng } from './types';

/** Seeded mulberry32. The seed is stored as an unsigned 32-bit integer. */
export function createRng(seed: number): Rng {
  if (!Number.isSafeInteger(seed)) throw new RangeError('Seed must be a safe integer.');
  const initialSeed = seed >>> 0;
  let state = initialSeed;
  const next = (): number => {
    state = (state + 0x6d2b79f5) >>> 0;
    let value = state;
    value = Math.imul(value ^ (value >>> 15), value | 1);
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  };
  return {
    seed: initialSeed,
    next,
    int(n) {
      if (!Number.isSafeInteger(n) || n <= 0) throw new RangeError('n must be a positive safe integer.');
      return Math.floor(next() * n);
    },
  };
}
