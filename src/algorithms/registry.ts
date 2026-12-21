import type { AlgorithmModule } from '../core/engine/types';
import { bfs } from './bfs';
import { dfs } from './dfs';
import { dijkstra } from './dijkstra';

/** The single list of available algorithm modules, in display order. */
export const algorithmRegistry: readonly AlgorithmModule[] = [bfs, dfs, dijkstra];

export function getAlgorithm(id: string): AlgorithmModule | undefined {
  return algorithmRegistry.find((algorithm) => algorithm.id === id);
}
