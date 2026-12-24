import { describe, expect, it, vi } from 'vitest';
import { graphHash } from '../graph/hash';
import { createGraphView } from '../graph/graph-view';
import type { Graph } from '../graph/types';
import { apply, initialState } from './reducer';
import { record } from './recorder';
import { checkRequirements } from './requirements';
import { createRng } from './rng';
import { stateAt } from './seek';
import type { AlgoResult, AlgorithmModule, Requirements, Step, VizEvent } from './types';

function graph(): Graph {
  return {
    directed: false,
    coordSpace: { kind: 'canvas' },
    meta: { name: 'test', source: 'editor' },
    nodes: ['a', 'b', 'c'].map((id, i) => ({ id, label: id, pos: { x: i, y: 0 } })),
    edges: [
      { id: 'e1', from: 'a', to: 'b', weight: 1 },
      { id: 'e2', from: 'b', to: 'c', weight: 2 },
    ],
  };
}

const requirements: Requirements = {
  graph: 'any', weights: 'ignored', source: 'none', target: 'none',
};

/** A test-only generator, with no graph algorithm involved. */
function synthetic(count: number, requires: Requirements = requirements): AlgorithmModule {
  return {
    id: 'synthetic',
    name: 'Synthetic',
    category: 'traversal',
    pseudocode: [{ key: 'tick', text: 'tick', indent: 0 }],
    params: [],
    defaults: {},
    requires,
    stats: [{ key: 'ticks', label: 'Ticks', kind: 'counter' }],
    panels: [],
    *run(): Generator<Step, AlgoResult, void> {
      for (let i = 0; i < count; i++) {
        yield { line: 'tick', events: [{ t: 'node-label', id: 'a', text: String(i) }], stats: { ticks: 1 } };
      }
      return { summary: 'Completed ' + count };
    },
  };
}

describe('visual reducer', () => {
  it('applies appearance, frontier, phase, result, gauge and message events in order', () => {
    const state = initialState(createGraphView(graph()), synthetic(0));
    expect(state.index).toBe(-1);
    expect(state.nodes.a?.state).toBe('idle');
    const events: VizEvent[] = [
      { t: 'node', id: 'a', state: 'current' },
      { t: 'node-label', id: 'b', text: '4' },
      { t: 'edge', id: 'e1', state: 'considering' },
      { t: 'parent', node: 'b', parent: 'a', via: 'e1' },
      { t: 'push', seq: 0, item: { kind: 'node', id: 'a' }, key: 0 },
      { t: 'push', seq: 1, item: { kind: 'edge', id: 'e1' }, key: 1 },
      { t: 'pop', seq: 0, item: { kind: 'node', id: 'a' }, stale: true },
      { t: 'phase', name: 'round', index: 1, of: 3 },
      { t: 'negative-cycle', nodes: ['a', 'b'], edges: ['e1'] },
      { t: 'path', nodes: ['a', 'b'], edges: ['e1'], cost: 1 },
      { t: 'gauge', key: 'temperature', value: 0.5 },
      { t: 'message', level: 'warn', text: 'warning' },
    ];
    apply(state, { line: 'tick', events, stats: { ticks: 2 }, note: 'narration' }, 0);
    expect(state.nodes.a?.state).toBe('current');
    expect(state.nodes.b).toEqual({ state: 'idle', label: '4', parent: 'a' });
    expect(state.edges.e1).toBe('considering');
    expect(state.frontier).toEqual([{ seq: 1, item: { kind: 'edge', id: 'e1' }, key: 1 }]);
    expect(state.phase).toEqual({ name: 'round', index: 1, of: 3 });
    expect(state.negativeCycle).toEqual({ nodes: ['a', 'b'], edges: ['e1'] });
    expect(state.path).toEqual({ nodes: ['a', 'b'], edges: ['e1'], cost: 1 });
    expect(state.stats).toMatchObject({ ticks: 2, steps: 1, frontierSize: 1, maxFrontier: 2, temperature: 0.5 });
    expect(state.log).toEqual([
      { index: 0, level: 'warn', text: 'warning' },
      { index: 0, level: 'info', text: 'narration' },
    ]);
    expect(state.line).toBe('tick');
  });

  it('updates matrices, union-find, MST and tours without retaining event arrays', () => {
    const state = initialState(createGraphView(graph()), synthetic(0));
    const values = [[0, Infinity], [2, 0]];
    const nodes = ['a', 'b'];
    apply(state, { line: 'tick', events: [
      { t: 'matrix-init', id: 'dist', rows: ['a', 'b'], cols: ['a', 'b'], values },
      { t: 'matrix-cell', id: 'dist', row: 0, col: 1, old: Infinity, value: 1, via: 'a' },
      { t: 'matrix-focus', id: 'dist', row: 0, col: 1, k: 0 },
      { t: 'mst-accept', edge: 'e1', total: 1 },
      { t: 'mst-reject', edge: 'e2', reason: 'cycle' },
      { t: 'uf-find', node: 'b', root: 'b', path: ['b'] },
      { t: 'uf-union', a: 'a', b: 'b', newRoot: 'a' },
      { t: 'tour', role: 'best', nodes, cost: 1 },
    ] }, 0);
    values[0]![1] = 99;
    nodes.push('c');
    expect(state.matrices.dist).toEqual({
      rows: ['a', 'b'], cols: ['a', 'b'], values: [[0, 1], [2, 0]],
      focus: { row: 0, col: 1, k: 0 },
    });
    expect(state.unionFind).toEqual({ a: 'a', b: 'a', c: 'c' });
    expect(state.edges).toEqual({ e1: 'tree', e2: 'rejected' });
    expect(state.stats.mstTotal).toBe(1);
    expect(state.tours.best).toEqual({ nodes: ['a', 'b'], cost: 1 });
  });

  it('handles operation events and updates an initialized DP table', () => {
    const state = initialState(createGraphView(graph()), synthetic(0));
    apply(state, { line: 'tick', events: [
      { t: 'relax', edge: 'e1', from: 'a', to: 'b', oldDist: Infinity, candidate: 1, improved: true },
      { t: 'two-opt', i: 0, j: 2, delta: -1, accepted: true },
      { t: 'anneal', iteration: 1, temperature: 2, delta: 1, acceptProbability: 0.5, draw: 0.2, accepted: true },
      { t: 'matrix-init', id: 'dp', rows: ['3'], cols: ['a', 'b'], values: [[0, Infinity]] },
      { t: 'dp-cell', table: 'dp', subset: 3, end: 'b', value: 4, from: 'a' },
    ] }, 0);
    expect(state.matrices.dp?.values).toEqual([[0, 4]]);
    expect(state.stats.steps).toBe(1);
  });

  it('creates DP tables from cell events and preserves other cells', () => {
    const state = initialState(createGraphView(graph()), synthetic(0));
    apply(state, { line: 'tick', events: [
      { t: 'dp-cell', table: '__proto__', subset: 3, end: 'a', value: 2 },
      { t: 'dp-cell', table: '__proto__', subset: 5, end: 'b', value: 4 },
      { t: 'dp-cell', table: '__proto__', subset: 3, end: 'b', value: 3 },
    ] }, 0);
    expect(state.matrices['__proto__']).toEqual({
      rows: ['3', '5'], cols: ['a', 'b'], values: [[2, 3], [Infinity, 4]],
    });
  });

  it('rejects invalid frontier and matrix operations', () => {
    const state = initialState(createGraphView(graph()), synthetic(0));
    expect(() => apply(state, {
      line: 'tick', events: [{ t: 'pop', seq: 9, item: { kind: 'node', id: 'a' } }],
    }, 0)).toThrow(/frontier/);
    expect(() => apply(state, {
      line: 'tick', events: [{ t: 'matrix-cell', id: 'missing', row: 0, col: 0, old: 0, value: 1 }],
    }, 1)).toThrow(/matrix/);
  });
});

describe('recording and seeking', () => {
  const view = () => createGraphView(graph());

  it('continues counting and preserves the result after the storage cap', () => {
    const trace = record(synthetic(5), view(), {}, { seed: 1, maxSteps: 2 });
    expect(trace.steps).toHaveLength(2);
    expect(trace.totalSteps).toBe(5);
    expect(trace.truncated).toBe(true);
    expect(trace.result.summary).toBe('Completed 5');
    const empty = record(synthetic(2), view(), {}, { seed: 1, maxSteps: 0 });
    expect(empty.steps).toHaveLength(0);
    expect(empty.totalSteps).toBe(2);
    expect(stateAt(empty, -1).index).toBe(-1);
  });

  it('aborts on the first step beyond the iteration limit', () => {
    expect(() => record(synthetic(5), view(), {}, { seed: 1, maxIterations: 4 })).toThrow(/maxIterations/);
    expect(record(synthetic(5), view(), {}, { seed: 1, maxIterations: 5 }).truncated).toBe(false);
    expect(record(synthetic(0), view(), {}, { seed: 1, maxIterations: 0 }).totalSteps).toBe(0);
    expect(() => record(synthetic(1), view(), {}, { seed: 1, maxSteps: -1 })).toThrow(/maxSteps/);
    expect(() => record(synthetic(1), view(), {}, { seed: 1, maxIterations: 1.5 })).toThrow(/maxIterations/);
  });

  it('seeks from keyframes with the same state as full replay at every index', () => {
    const module = synthetic(140);
    const trace = record(module, view(), {}, { seed: 42 });
    expect(trace.keyframes.map((frame) => frame.index)).toEqual([-1, 63, 127]);
    const replay = initialState(view(), module);
    expect(stateAt(trace, -1)).toEqual(replay);
    trace.steps.forEach((step, i) => {
      apply(replay, step, i);
      expect(stateAt(trace, i)).toEqual(replay);
    });
    const snapshot = stateAt(trace, 63);
    snapshot.nodes.a!.label = 'changed';
    expect(stateAt(trace, 63).nodes.a?.label).toBe('63');
    expect(() => stateAt(trace, -2)).toThrow(RangeError);
    expect(() => stateAt(trace, 140)).toThrow(RangeError);
    expect(() => stateAt(trace, 0.5)).toThrow(RangeError);
  });

  it('keeps keyframes log-free and restores both notes and message events when seeking', () => {
    const module: AlgorithmModule = {
      ...synthetic(130),
      *run(): Generator<Step, AlgoResult, void> {
        for (let index = 0; index < 130; index++) {
          yield {
            line: 'tick',
            events: index === 64 ? [{ t: 'message', level: 'warn', text: 'Message at 64' }] : [],
            ...(index === 63 || index === 64 ? { note: 'Note at ' + index } : {}),
          };
        }
        return { summary: 'Finished' };
      },
    };
    const trace = record(module, view(), {}, { seed: 1 });
    expect(trace.keyframes.every((frame) => frame.state.log.length === 0)).toBe(true);
    const replay = initialState(view(), module);
    trace.steps.forEach((step, index) => {
      apply(replay, step, index);
      expect(stateAt(trace, index)).toEqual(replay);
    });
    expect(stateAt(trace, 64).log).toEqual([
      { index: 63, level: 'info', text: 'Note at 63' },
      { index: 64, level: 'warn', text: 'Message at 64' },
      { index: 64, level: 'info', text: 'Note at 64' },
    ]);
  });
});

describe('requirements', () => {
  it('rejects graph kind, negative weights, endpoints, size and disconnection before running', () => {
    const g = graph();
    g.edges = [{ id: 'e1', from: 'a', to: 'b', weight: -1 }];
    const module = synthetic(1, {
      graph: 'directed', weights: 'non-negative', source: 'required', target: 'required',
      maxNodes: 2, connected: true,
    });
    const run = vi.spyOn(module, 'run');
    const problems = checkRequirements(module, createGraphView(g), { source: 'missing' });
    expect(problems).toHaveLength(6);
    expect(() => record(module, createGraphView(g), { source: 'missing' }, { seed: 1 })).toThrow(/Requirements/);
    expect(run).not.toHaveBeenCalled();
  });

  it('checks optional targets, custom parameter names and graph markers', () => {
    const g = { ...graph(), directed: true, start: 'a', end: 'c' };
    const module = synthetic(1, {
      graph: 'directed', weights: 'non-negative', source: 'required', target: 'optional', connected: true,
    });
    module.params = [
      { key: 'startNode', label: 'Start', kind: 'node', role: 'source' },
      { key: 'endNode', label: 'End', kind: 'node', role: 'target' },
    ];
    const view = createGraphView(g);
    expect(checkRequirements(module, view, {})).toEqual([]);
    expect(record(module, view, {}, { seed: 1 }).params).toEqual({ startNode: 'a', endNode: 'c' });
    expect(checkRequirements(module, view, { endNode: 'bad' })).toHaveLength(1);
    module.requires = { ...module.requires, graph: 'undirected' };
    expect(checkRequirements(module, view, {})).toContain('An undirected graph is required.');
  });
});

describe('determinism', () => {
  it('produces repeatable mulberry32 values and bounded integers', () => {
    const a = createRng(1);
    const b = createRng(1);
    const c = createRng(2);
    const sequence = Array.from({ length: 20 }, () => a.next());
    expect(sequence).toEqual(Array.from({ length: 20 }, () => b.next()));
    expect(sequence[0]).toBe(0.6270739405881613);
    expect(sequence).not.toEqual(Array.from({ length: 20 }, () => c.next()));
    expect(sequence.every((n) => n >= 0 && n < 1)).toBe(true);
    expect(Array.from({ length: 20 }, () => a.int(5)).every((n) => n >= 0 && n < 5)).toBe(true);
    expect(() => a.int(0)).toThrow(RangeError);
    expect(() => createRng(NaN)).toThrow(RangeError);
  });

  it('hashes canonical object keys while preserving array order and graph edits', () => {
    const a = graph();
    a.nodes[0]!.tags = { z: 'last', a: 'first' };
    const b = graph();
    b.nodes[0] = { tags: { a: 'first', z: 'last' }, pos: { y: 0, x: 0 }, label: 'a', id: 'a' };
    expect(graphHash(a)).toBe(graphHash(b));
    b.edges.reverse();
    expect(graphHash(a)).not.toBe(graphHash(b));
    b.edges.reverse();
    b.edges[0]!.weight = 9;
    expect(graphHash(a)).not.toBe(graphHash(b));
  });
});
