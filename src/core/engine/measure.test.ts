import { describe, expect, it, vi } from 'vitest';
import type { AlgorithmModule, Step } from './types';
import type { Graph } from '../graph/types';
import { createGraphView } from '../graph/graph-view';
import { measure } from './measure';

const graph: Graph = {
  directed: false, coordSpace: { kind: 'canvas' }, meta: { name: 'one', source: 'editor' },
  nodes: [{ id: 'a', label: 'A', pos: { x: 0, y: 0 } }], edges: [],
};

describe('measure', () => {
  it('discards five runs and returns their median using the injected clock', () => {
    let calls = 0;
    const durations = [5, 1, 4, 3, 2];
    const run = vi.fn(function* (): Generator<Step, { summary: string }, void> {
      yield { line: 'step', events: [] };
      return { summary: 'done' };
    });
    const module: AlgorithmModule = {
      id: 'measured', name: 'Measured', category: 'traversal',
      pseudocode: [{ key: 'step', text: 'step', indent: 0 }], params: [], defaults: {},
      requires: { graph: 'any', weights: 'any', source: 'none', target: 'none' },
      stats: [], panels: [], run,
    };
    const result = measure(module, createGraphView(graph), {}, {
      seed: 4,
      clock: () => {
        const call = calls++;
        const runIndex = Math.floor(call / 2);
        return call % 2 === 0 ? runIndex * 10 : runIndex * 10 + durations[runIndex]!;
      },
    });
    expect(result).toBe(3);
    expect(run).toHaveBeenCalledTimes(5);
    expect(calls).toBe(10);
  });

  it('rejects an invalid injected clock result', () => {
    const module: AlgorithmModule = {
      id: 'empty', name: 'Empty', category: 'traversal', pseudocode: [], params: [], defaults: {},
      requires: { graph: 'any', weights: 'any', source: 'none', target: 'none' },
      stats: [], panels: [], *run() { return { summary: 'done' }; },
    };
    expect(() => measure(module, createGraphView(graph), {}, { seed: 1, clock: () => NaN })).toThrow(/invalid duration/);
  });
});
