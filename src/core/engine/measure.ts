import type { GraphView } from '../graph/graph-view';
import { checkRequirements, resolveParams } from './requirements';
import { createRng } from './rng';
import type { AlgorithmModule } from './types';

export type Clock = () => number;

/** Run an algorithm five times without retaining steps and return the median duration in ms. */
export function measure<P extends Record<string, unknown>>(
  module: AlgorithmModule<P>,
  graph: GraphView,
  params: Record<string, unknown>,
  options: { seed: number; clock: Clock },
): number {
  const resolved = resolveParams(module, graph, params);
  const problems = checkRequirements(module, graph, resolved);
  if (problems.length) throw new Error('Requirements not met: ' + problems.join(' '));

  const durations: number[] = [];
  for (let runIndex = 0; runIndex < 5; runIndex++) {
    const start = options.clock();
    const run = module.run(graph, resolved as P, { rng: createRng(options.seed), params: resolved });
    let next = run.next();
    while (!next.done) next = run.next();
    const end = options.clock();
    const duration = end - start;
    if (!Number.isFinite(duration) || duration < 0) throw new RangeError('Clock returned an invalid duration.');
    durations.push(duration);
  }
  durations.sort((a, b) => a - b);
  return durations[2]!;
}
