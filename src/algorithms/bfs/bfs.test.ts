import { describe, expect, it } from 'vitest';
import campusMap from '../../../tests/fixtures/v1/campus.map?raw';
import campusNodes from '../../../tests/fixtures/v1/campus.nodes?raw';
import homeMap from '../../../tests/fixtures/v1/home.map?raw';
import homeNodes from '../../../tests/fixtures/v1/home.nodes?raw';
import schoolMap from '../../../tests/fixtures/v1/school.map?raw';
import schoolNodes from '../../../tests/fixtures/v1/school.nodes?raw';
import testMap from '../../../tests/fixtures/v1/test.map?raw';
import testNodes from '../../../tests/fixtures/v1/test.nodes?raw';
import { apply, initialState } from '../../core/engine/reducer';
import { record } from '../../core/engine/recorder';
import { createRng } from '../../core/engine/rng';
import { stateAt } from '../../core/engine/seek';
import type { Trace } from '../../core/engine/types';
import { createGraphView } from '../../core/graph/graph-view';
import type { Graph } from '../../core/graph/types';
import { importV1 } from '../../io/v1-import';
import { algorithmRegistry, getAlgorithm } from '../registry';
import { bfs } from './index';

function expectReplay(graph: Graph, trace: Trace): void {
  const replay = initialState(createGraphView(graph), bfs);
  expect(stateAt(trace, -1)).toEqual(replay);
  trace.steps.forEach((step, index) => {
    expect(bfs.pseudocode.some((line) => line.key === step.line)).toBe(true);
    apply(replay, step, index);
    expect(stateAt(trace, index)).toEqual(replay);
  });
}

function visitOrder(trace: Trace): string[] {
  return trace.steps.flatMap((step) => step.events.flatMap((event) => event.t === 'pop' ? [event.item.id] : []));
}

describe('BFS', () => {
  it('is registered first, followed by DFS and Dijkstra', () => {
    expect(algorithmRegistry.map((module) => module.id)).toEqual(['bfs', 'dfs', 'dijkstra']);
    expect(getAlgorithm('bfs')).toBe(bfs);
    expect(getAlgorithm('missing')).toBeUndefined();
  });

  it.each([
    // Gate enqueues Admin and Library; Admin discovers Canteen and Playground, then Canteen discovers Hostel.
    ['campus', campusMap, campusNodes, 'Gate', 'Playground',
      ['Gate', 'Admin', 'Library', 'Canteen', 'Playground', 'Hostel'], ['Gate', 'Admin', 'Playground']],
    // a enqueues b, d, c in edge order.
    ['home', homeMap, homeNodes, 'a', 'd', ['a', 'b', 'd', 'c'], ['a', 'd']],
    // A discovers B and C directly, before the parallel B–C edges are examined.
    ['school', schoolMap, schoolNodes, 'A', 'C', ['A', 'B', 'C'], ['A', 'C']],
    // A discovers B, D, E; B then discovers C.
    ['test', testMap, testNodes, 'A', 'E', ['A', 'B', 'D', 'E', 'C'], ['A', 'E']],
  ] as const)('visits %s in FIFO order', (name, map, nodes, source, target, order, path) => {
    const graph = importV1(map, nodes, name).graph!;
    const view = createGraphView(graph);
    const trace = record(bfs, view, { source, target }, { seed: 7 });
    expect(visitOrder(trace)).toEqual(order);
    expect(trace.result.path?.nodes).toEqual(path);
    expect(trace).toEqual(record(bfs, view, { source, target }, { seed: 7 }));
    expectReplay(graph, trace);
    const same = record(bfs, view, { source, target: source }, { seed: 7 });
    expect(same.result.path).toEqual({ nodes: [source], edges: [], cost: 0 });
    expectReplay(graph, same);
    const all = record(bfs, view, { source }, { seed: 7 });
    expect(visitOrder(all)).toEqual(order);
    expect(all.result.path).toBeUndefined();
    expectReplay(graph, all);
  });

  it('respects direction and keeps the first parallel edge for its path', () => {
    const graph: Graph = {
      directed: true, coordSpace: { kind: 'canvas' }, meta: { name: 'edges', source: 'editor' },
      nodes: ['a', 'b', 'c', 'd', 'x'].map((id, x) => ({ id, label: id, pos: { x, y: 0 } })),
      edges: [
        { id: 'ab', from: 'a', to: 'b', weight: 2 }, { id: 'ac', from: 'a', to: 'c', weight: 0 },
        { id: 'bd', from: 'b', to: 'd', weight: 1 }, { id: 'cd', from: 'c', to: 'd', weight: 1 },
        { id: 'ab2', from: 'a', to: 'b', weight: -1 },
      ],
    };
    const directed = createGraphView(graph);
    const forward = record(bfs, directed, { source: 'a', target: 'd' }, { seed: 1 });
    expect(visitOrder(forward)).toEqual(['a', 'b', 'c', 'd']);
    expect(forward.result.path).toEqual({ nodes: ['a', 'b', 'd'], edges: ['ab', 'bd'], cost: 3 });
    const reverse = record(bfs, directed, { source: 'd', target: 'a' }, { seed: 1 });
    expect(visitOrder(reverse)).toEqual(['d']);
    expect(reverse.result.path).toBeUndefined();
    const isolated = record(bfs, directed, { source: 'a', target: 'x' }, { seed: 1 });
    expect(isolated.result.path).toBeUndefined();
    for (const trace of [forward, reverse, isolated]) expectReplay(graph, trace);
    const undirected = { ...graph, directed: false };
    const back = record(bfs, createGraphView(undirected), { source: 'd', target: 'a' }, { seed: 1 });
    expect(visitOrder(back)).toEqual(['d', 'b', 'c', 'a']);
    expect(back.result.path?.edges).toEqual(['bd', 'ab']);
    expectReplay(undirected, back);
    expect(() => record(bfs, directed, { source: 'missing' }, { seed: 1 })).toThrow(/source/);
    expect(() => record(bfs, directed, { source: 'a', target: 'missing' }, { seed: 1 })).toThrow(/target/);
  });

  it('combines edge checking and skipping into one plain-English note', () => {
    const graph = importV1(homeMap, homeNodes, 'home').graph!;
    const trace = record(bfs, createGraphView(graph), { source: 'a' }, { seed: 1 });
    const skipIndex = trace.steps.findIndex((step) => step.line === 'skip');
    expect(trace.steps[skipIndex - 1]?.line).toBe('for-edge');
    expect(trace.steps[skipIndex - 1]?.note).toBeUndefined();
    expect(trace.steps[skipIndex]?.note).toContain('Check');
    expect(trace.steps[skipIndex]?.note).toContain('skip it because');
  });

  it('finds minimum hop counts on small seeded graphs', () => {
    const rng = createRng(41);
    for (let trial = 0; trial < 8; trial++) {
      const nodes = ['a', 'b', 'c', 'd', 'e'].map((id, x) => ({ id, label: id, pos: { x, y: 0 } }));
      const graph: Graph = {
        directed: trial % 2 === 0, coordSpace: { kind: 'canvas' }, meta: { name: 'seeded', source: 'editor' },
        nodes, edges: [],
      };
      for (const a of nodes) for (const b of nodes) {
        if (a.id === b.id || (!graph.directed && a.id > b.id) || rng.int(3) !== 0) continue;
        graph.edges.push({ id: 'e' + graph.edges.length, from: a.id, to: b.id, weight: rng.int(6) });
      }
      const view = createGraphView(graph);
      for (const target of nodes.map((node) => node.id)) {
        let best = Infinity;
        const search = (u: string, hops: number, seen: Set<string>): void => {
          if (u === target) { best = Math.min(best, hops); return; }
          for (const { other } of view.out(u)) {
            if (!seen.has(other)) search(other, hops + 1, new Set([...seen, other]));
          }
        };
        search('a', 0, new Set(['a']));
        const trace = record(bfs, view, { source: 'a', target }, { seed: 41 });
        expect(trace.result.path?.edges.length ?? Infinity).toBe(best);
        expectReplay(graph, trace);
      }
    }
  });
});
