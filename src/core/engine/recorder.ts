import { graphHash } from '../graph/hash';
import type { GraphView } from '../graph/graph-view';
import { cloneValue } from './reducer';
import { checkRequirements, resolveParams } from './requirements';
import { createRng } from './rng';
import { buildKeyframes } from './seek';
import type { AlgorithmModule, Step, Trace } from './types';

const DEFAULT_MAX_STEPS = 200_000;
const DEFAULT_MAX_ITERATIONS = 20_000_000;

function limit(value: number | undefined, fallback: number, name: string): number {
  if (value === undefined) return fallback;
  if (!Number.isSafeInteger(value) || value < 0) {
    throw new RangeError(name + ' must be a non-negative safe integer.');
  }
  return value;
}

export function record<P extends Record<string, unknown>>(
  m: AlgorithmModule<P>,
  g: GraphView,
  params: Record<string, unknown>,
  opts: { seed: number; maxSteps?: number; maxIterations?: number },
): Trace {
  const maxSteps = limit(opts.maxSteps, DEFAULT_MAX_STEPS, 'maxSteps');
  const maxIterations = limit(opts.maxIterations, DEFAULT_MAX_ITERATIONS, 'maxIterations');
  const resolved = resolveParams(m, g, params);
  const problems = checkRequirements(m, g, resolved);
  if (problems.length) throw new Error('Requirements not met: ' + problems.join(' '));
  const rng = createRng(opts.seed);
  const savedParams = cloneValue(resolved);
  const run = m.run(g, resolved as P, { rng, params: resolved });
  const steps: Step[] = [];
  let totalSteps = 0;
  let next = run.next();
  while (!next.done) {
    if (totalSteps >= maxIterations) {
      run.return({ summary: 'Run aborted.' });
      throw new Error('Run exceeded maxIterations (' + maxIterations + ').');
    }
    if (totalSteps < maxSteps) steps.push(cloneValue(next.value));
    totalSteps++;
    next = run.next();
  }
  return {
    algorithmId: m.id,
    params: savedParams,
    seed: rng.seed,
    graphHash: graphHash(g.graph),
    steps,
    totalSteps,
    truncated: totalSteps > steps.length,
    result: cloneValue(next.value),
    meta: {},
    keyframes: buildKeyframes(g, m, steps),
  };
}
