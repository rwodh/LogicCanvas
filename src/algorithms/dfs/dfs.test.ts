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
import { dfs } from './index';

function expectReplay(graph: Graph, trace: Trace): void {
  const replay = initialState(createGraphView(graph), dfs);
  expect(stateAt(trace, -1)).toEqual(replay);
  trace.steps.forEach((step, index) => {
    expect(dfs.pseudocode.some((line) => line.key === step.line)).toBe(true);
    apply(replay, step, index);
    expect(stateAt(trace, index)).toEqual(replay);
  });
}

function discoveryOrder(trace: Trace): string[] {
  return trace.steps.flatMap((step) => step.events.flatMap((event) =>
    event.t === 'node-label' && !event.text.includes('f=') ? [event.id] : []));
}

describe('DFS', () => {
  it.each([
    // Gate→Admin→Canteen visits Library first, then Hostel→Playground.
    ['campus', campusMap, campusNodes, 'Gate', 'Playground',
      ['Gate', 'Admin', 'Canteen', 'Library', 'Hostel', 'Playground'],
      ['Gate', 'Admin', 'Canteen', 'Hostel', 'Playground']],
    // a→b→c→d follows each first undiscovered neighbour before returning to a.
    ['home', homeMap, homeNodes, 'a', 'd', ['a', 'b', 'c', 'd'], ['a', 'b', 'c', 'd']],
    // A→B→C uses the first B–C edge; its parallel edge finds C already discovered.
    ['school', schoolMap, schoolNodes, 'A', 'C', ['A', 'B', 'C'], ['A', 'B', 'C']],
    // A→B→C→D→E follows the first undiscovered edge at each depth.
    ['test', testMap, testNodes, 'A', 'E', ['A', 'B', 'C', 'D', 'E'], ['A', 'B', 'C', 'D', 'E']],
  ] as const)('matches recursive adjacency order on %s', (name, map, nodes, source, target, order, path) => {
    const graph = importV1(map, nodes, name).graph!;
    const view = createGraphView(graph);
    const trace = record(dfs, view, { source, target }, { seed: 7 });
    expect(discoveryOrder(trace)).toEqual(order);
    expect(trace.result.path?.nodes).toEqual(path);
    expect(trace).toEqual(record(dfs, view, { source, target }, { seed: 7 }));
    expectReplay(graph, trace);
    // Starting at the target still explores the same reachable order from the source.
    const same = record(dfs, view, { source, target: source }, { seed: 7 });
    expect(discoveryOrder(same)).toEqual(order);
    expect(same.result.path).toEqual({ nodes: [source], edges: [], cost: 0 });
    expectReplay(graph, same);
    // Omitting the target preserves that order and produces no path.
    const all = record(dfs, view, { source }, { seed: 7 });
    expect(discoveryOrder(all)).toEqual(order);
    expect(all.result.path).toBeUndefined();
    expectReplay(graph, all);
  });

  it('records discovery and finish times while respecting direction', () => {
    // a→b→d finishes before a→c; d’s self-loop and the second a–b edge are already seen.
    const graph: Graph = {
      directed: true, coordSpace: { kind: 'canvas' }, meta: { name: 'directed', source: 'editor' },
      nodes: ['a', 'b', 'c', 'd', 'x'].map((id, x) => ({ id, label: id, pos: { x, y: 0 } })),
      edges: [
        { id: 'ab', from: 'a', to: 'b', weight: 2 }, { id: 'ac', from: 'a', to: 'c', weight: 0 },
        { id: 'bd', from: 'b', to: 'd', weight: 1 }, { id: 'cd', from: 'c', to: 'd', weight: 1 },
        { id: 'ab2', from: 'a', to: 'b', weight: -1 }, { id: 'dd', from: 'd', to: 'd', weight: 0 },
      ],
    };
    const view = createGraphView(graph);
    const trace = record(dfs, view, { source: 'a', target: 'd' }, { seed: 1 });
    expect(discoveryOrder(trace)).toEqual(['a', 'b', 'd', 'c']);
    expect(trace.result.path).toEqual({ nodes: ['a', 'b', 'd'], edges: ['ab', 'bd'], cost: 3 });
    const final = stateAt(trace, trace.steps.length - 1);
    expect([final.nodes.a?.label, final.nodes.b?.label, final.nodes.c?.label, final.nodes.d?.label])
      .toEqual(['d=1, f=8', 'd=2, f=5', 'd=6, f=7', 'd=3, f=4']);
    // d has only its self-loop outgoing, so a and x are unreachable.
    const reverse = record(dfs, view, { source: 'd', target: 'a' }, { seed: 1 });
    expect(discoveryOrder(reverse)).toEqual(['d']);
    expect(reverse.result.path).toBeUndefined();
    const isolated = record(dfs, view, { source: 'a', target: 'x' }, { seed: 1 });
    expect(discoveryOrder(isolated)).toEqual(['a', 'b', 'd', 'c']);
    expect(isolated.result.path).toBeUndefined();
    for (const item of [trace, reverse, isolated]) expectReplay(graph, item);
    // In the undirected graph d→b→a reaches c before returning to d.
    const undirected = { ...graph, directed: false };
    const back = record(dfs, createGraphView(undirected), { source: 'd', target: 'a' }, { seed: 1 });
    expect(discoveryOrder(back)).toEqual(['d', 'b', 'a', 'c']);
    expect(back.result.path?.edges).toEqual(['bd', 'ab']);
    expectReplay(undirected, back);
    expect(() => record(dfs, view, { source: 'missing' }, { seed: 1 })).toThrow(/source/);
    expect(() => record(dfs, view, { source: 'a', target: 'missing' }, { seed: 1 })).toThrow(/target/);
  });

  it('combines edge checking and skipping into one plain-English note', () => {
    const graph = importV1(homeMap, homeNodes, 'home').graph!;
    const trace = record(dfs, createGraphView(graph), { source: 'a' }, { seed: 1 });
    const skipIndex = trace.steps.findIndex((step) => step.line === 'skip');
    expect(trace.steps[skipIndex - 1]?.line).toBe('for-edge');
    expect(trace.steps[skipIndex - 1]?.note).toBeUndefined();
    expect(trace.steps[skipIndex]?.note).toContain('Check');
    expect(trace.steps[skipIndex]?.note).toContain('skip it because');
  });

  it('matches recursive discovery and finish times on seeded graphs', () => {
    const rng = createRng(13);
    for (let trial = 0; trial < 12; trial++) {
      const nodes = ['a', 'b', 'c', 'd', 'e'].map((id, x) => ({ id, label: id, pos: { x, y: 0 } }));
      const graph: Graph = {
        directed: trial % 2 === 0, coordSpace: { kind: 'canvas' },
        meta: { name: 'seeded', source: 'editor' }, nodes, edges: [],
      };
      for (const a of nodes) for (const b of nodes) {
        if (a.id === b.id || (!graph.directed && a.id > b.id) || rng.int(3) !== 0) continue;
        graph.edges.push({ id: 'e' + graph.edges.length, from: a.id, to: b.id, weight: rng.int(6) });
      }
      const view = createGraphView(graph);
      const order: string[] = [];
      const labels = new Map<string, string>();
      const seen = new Set<string>();
      let clock = 0;
      // The recursive reference follows out() order, marking each node before descending.
      const visit = (u: string): void => {
        seen.add(u);
        order.push(u);
        const discovery = ++clock;
        for (const { other } of view.out(u)) if (!seen.has(other)) visit(other);
        labels.set(u, 'd=' + discovery + ', f=' + ++clock);
      };
      visit('a');
      const trace = record(dfs, view, { source: 'a', target: 'e' }, { seed: 13 });
      expect(discoveryOrder(trace)).toEqual(order);
      const final = stateAt(trace, trace.steps.length - 1);
      for (const [id, label] of labels) expect(final.nodes[id]?.label).toBe(label);
      expectReplay(graph, trace);
    }
  });
});
