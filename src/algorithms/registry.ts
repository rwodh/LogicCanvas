import type { AlgorithmModule } from '../core/engine/types';

/** The single list of available algorithm modules, in display order. */
export const algorithmRegistry: readonly AlgorithmModule[] = [];

export function getAlgorithm(id: string): AlgorithmModule | undefined {
  return algorithmRegistry.find((algorithm) => algorithm.id === id);
}
