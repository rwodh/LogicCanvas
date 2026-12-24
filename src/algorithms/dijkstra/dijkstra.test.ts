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
import { checkRequirements } from '../../core/engine/requirements';
import { stateAt } from '../../core/engine/seek';
import { createRng } from '../../core/engine/rng';
import type { Step, Trace } from '../../core/engine/types';
import { createGraphView } from '../../core/graph/graph-view';
import type { Graph } from '../../core/graph/types';
import { importV1 } from '../../io/v1-import';
import { dijkstra } from './index';

function fixture(map: string, nodes: string, name: string): Graph {
  const result = importV1(map, nodes, name);
  if (!result.graph) throw new Error('Fixture failed to import: ' + name);
  return result.graph;
}

function expectReplay(graph: Graph, trace: Trace): void {
  const view = createGraphView(graph);
  const replay = initialState(view, dijkstra);
  expect(stateAt(trace, -1)).toEqual(replay);
  trace.steps.forEach((step, index) => {
    expect(dijkstra.pseudocode.some((line) => line.key === step.line)).toBe(true);
    apply(replay, step, index);
    expect(stateAt(trace, index)).toEqual(replay);
  });
}

// Transcribed from DESIGN §5.9, steps 0–28.
const homeGolden: Step[] = [
  { line: 'init', events: [
    { t: 'node-label', id: 'a', text: '∞' }, { t: 'node-label', id: 'b', text: '∞' },
    { t: 'node-label', id: 'c', text: '∞' }, { t: 'node-label', id: 'd', text: '∞' },
  ], note: 'Set every node distance to infinity.' },
  { line: 'seed', events: [
    { t: 'node-label', id: 'a', text: '0' },
    { t: 'push', seq: 0, item: { kind: 'node', id: 'a' }, key: 0 },
    { t: 'node', id: 'a', state: 'frontier' },
  ], stats: { pushes: 1 }, note: 'Set the distance of a to 0 and add it to the priority queue with key 0.' },
  { line: 'pop', events: [
    { t: 'pop', seq: 0, item: { kind: 'node', id: 'a' }, key: 0 },
    { t: 'node', id: 'a', state: 'current' },
  ], stats: { pops: 1 }, note: 'Remove a with key 0 from the priority queue.' },
  { line: 'settle', events: [{ t: 'node', id: 'a', state: 'settled' }], stats: { settled: 1 }, note: 'Settle a at distance 0.' },
  { line: 'for-edge', events: [{ t: 'edge', id: 'e1', state: 'considering' }] },
  { line: 'relax-test', events: [
    { t: 'relax', edge: 'e1', from: 'a', to: 'b', oldDist: Infinity, candidate: 1, improved: true },
  ], stats: { edgeChecks: 1 }, note: 'Relax a → b: 0 + 1 = 1 < ∞, so distance = 1.' },
  { line: 'relax-update', events: [
    { t: 'node-label', id: 'b', text: '1' }, { t: 'parent', node: 'b', parent: 'a', via: 'e1' },
    { t: 'edge', id: 'e1', state: 'tree' },
  ], stats: { relaxations: 1 }, note: 'Set the distance of b to 1 and record a as its predecessor.' },
  { line: 'push', events: [
    { t: 'push', seq: 1, item: { kind: 'node', id: 'b' }, key: 1 },
    { t: 'node', id: 'b', state: 'frontier' },
  ], stats: { pushes: 1 }, note: 'Add b to the priority queue with key 1.' },
  { line: 'for-edge', events: [{ t: 'edge', id: 'e4', state: 'considering' }] },
  { line: 'relax-test', events: [
    { t: 'relax', edge: 'e4', from: 'a', to: 'd', oldDist: Infinity, candidate: 4, improved: true },
  ], stats: { edgeChecks: 1 }, note: 'Relax a → d: 0 + 4 = 4 < ∞, so distance = 4.' },
  { line: 'relax-update', events: [
    { t: 'node-label', id: 'd', text: '4' }, { t: 'parent', node: 'd', parent: 'a', via: 'e4' },
    { t: 'edge', id: 'e4', state: 'tree' },
  ], stats: { relaxations: 1 }, note: 'Set the distance of d to 4 and record a as its predecessor.' },
  { line: 'push', events: [
    { t: 'push', seq: 2, item: { kind: 'node', id: 'd' }, key: 4 },
    { t: 'node', id: 'd', state: 'frontier' },
  ], stats: { pushes: 1 }, note: 'Add d to the priority queue with key 4.' },
  { line: 'for-edge', events: [{ t: 'edge', id: 'e6', state: 'considering' }] },
  { line: 'relax-test', events: [
    { t: 'relax', edge: 'e6', from: 'a', to: 'c', oldDist: Infinity, candidate: 5, improved: true },
  ], stats: { edgeChecks: 1 }, note: 'Relax a → c: 0 + 5 = 5 < ∞, so distance = 5.' },
  { line: 'relax-update', events: [
    { t: 'node-label', id: 'c', text: '5' }, { t: 'parent', node: 'c', parent: 'a', via: 'e6' },
    { t: 'edge', id: 'e6', state: 'tree' },
  ], stats: { relaxations: 1 }, note: 'Set the distance of c to 5 and record a as its predecessor.' },
  { line: 'push', events: [
    { t: 'push', seq: 3, item: { kind: 'node', id: 'c' }, key: 5 },
    { t: 'node', id: 'c', state: 'frontier' },
  ], stats: { pushes: 1 }, note: 'Add c to the priority queue with key 5.' },
  { line: 'pop', events: [
    { t: 'pop', seq: 1, item: { kind: 'node', id: 'b' }, key: 1 },
    { t: 'node', id: 'b', state: 'current' },
  ], stats: { pops: 1 }, note: 'Remove b with key 1 from the priority queue.' },
  { line: 'settle', events: [{ t: 'node', id: 'b', state: 'settled' }], stats: { settled: 1 }, note: 'Settle b at distance 1.' },
  { line: 'for-edge', events: [{ t: 'edge', id: 'e1', state: 'considering' }] },
  { line: 'relax-test', events: [
    { t: 'relax', edge: 'e1', from: 'b', to: 'a', oldDist: 0, candidate: 2, improved: false },
    { t: 'edge', id: 'e1', state: 'tree' },
  ], stats: { edgeChecks: 1 }, note: 'Relax b → a: 1 + 1 = 2 ≥ 0, so distance stays 0.' },
  { line: 'for-edge', events: [{ t: 'edge', id: 'e2', state: 'considering' }] },
  { line: 'relax-test', events: [
    { t: 'relax', edge: 'e2', from: 'b', to: 'c', oldDist: 5, candidate: 4, improved: true },
  ], stats: { edgeChecks: 1 }, note: 'Relax b → c: 1 + 3 = 4 < 5, so distance = 4.' },
  { line: 'relax-update', events: [
    { t: 'node-label', id: 'c', text: '4' }, { t: 'parent', node: 'c', parent: 'b', via: 'e2' },
    { t: 'edge', id: 'e6', state: 'idle' }, { t: 'edge', id: 'e2', state: 'tree' },
  ], stats: { relaxations: 1 }, note: 'Set the distance of c to 4 and record b as its predecessor.' },
  { line: 'push', events: [
    { t: 'push', seq: 4, item: { kind: 'node', id: 'c' }, key: 4 },
    { t: 'node', id: 'c', state: 'frontier' },
  ], stats: { pushes: 1 }, note: 'Add c to the priority queue with key 4.' },
  { line: 'for-edge', events: [{ t: 'edge', id: 'e5', state: 'considering' }] },
  { line: 'relax-test', events: [
    { t: 'relax', edge: 'e5', from: 'b', to: 'd', oldDist: 4, candidate: 10, improved: false },
    { t: 'edge', id: 'e5', state: 'idle' },
  ], stats: { edgeChecks: 1 }, note: 'Relax b → d: 1 + 9 = 10 ≥ 4, so distance stays 4.' },
  { line: 'pop', events: [
    { t: 'pop', seq: 2, item: { kind: 'node', id: 'd' }, key: 4 },
    { t: 'node', id: 'd', state: 'current' },
  ], stats: { pops: 1 }, note: 'Remove d with key 4 from the priority queue.' },
  { line: 'settle', events: [{ t: 'node', id: 'd', state: 'settled' }], stats: { settled: 1 }, note: 'Settle d at distance 4.' },
  { line: 'done', events: [
    { t: 'path', nodes: ['a', 'd'], edges: ['e4'], cost: 4 },
    { t: 'edge', id: 'e4', state: 'path' },
  ], note: 'The shortest path to d costs 4.' },
];

describe('Dijkstra', () => {
  it('matches every step of DESIGN §5.9', () => {
    const graph = fixture(homeMap, homeNodes, 'home');
    const trace = record(dijkstra, createGraphView(graph), { source: 'a', target: 'd' }, { seed: 1 });
    expect(trace.steps).toHaveLength(29);
    expect(trace.steps).toEqual(homeGolden);
    expect(trace.result).toEqual({
      summary: 'a → d, cost 4', path: { nodes: ['a', 'd'], edges: ['e4'], cost: 4 },
    });
    const final = stateAt(trace, 28);
    expect(final.stats).toEqual({
      pushes: 5, pops: 3, edgeChecks: 6, relaxations: 4, settled: 3,
      maxFrontier: 3, frontierSize: 2, steps: 29,
    });
    expect(final.path).toEqual(trace.result.path);
    expect(final.frontier.map((entry) => entry.seq)).toEqual([3, 4]);
    expectReplay(graph, trace);
  });

  it.each([
    // Gate→Admin→Canteen→Hostel costs 4+3+4; Playground is cheaper via Admin (4+8).
    ['campus', campusMap, campusNodes, 'Gate', { Gate: 0, Admin: 4, Library: 6, Canteen: 7, Hostel: 11, Playground: 12 }],
    // From a, b costs 1 and c improves to 1+3; the direct a–d edge costs 4.
    ['home', homeMap, homeNodes, 'a', { a: 0, b: 1, c: 4, d: 4 }],
    // A–B costs 2; the parallel zero-weight B–C edge lowers C from 3 to 2.
    ['school', schoolMap, schoolNodes, 'A', { A: 0, B: 2, C: 2 }],
    // A–D costs 2, D–C adds 1, and D–E adds 3. A–B costs 5.
    ['test', testMap, testNodes, 'A', { A: 0, B: 5, C: 3, D: 2, E: 5 }],
  ] as const)('finds hand-checked distances on %s', (name, map, nodes, source, distances) => {
    const graph = fixture(map, nodes, name);
    const view = createGraphView(graph);
    for (const [target, cost] of Object.entries(distances)) {
      const trace = record(dijkstra, view, { source, target }, { seed: 17 });
      expect(trace.result.path?.cost).toBe(cost);
      expect(trace.result.path?.nodes[0]).toBe(source);
      expect(trace.result.path?.nodes.at(-1)).toBe(target);
      if (name === 'school' && target === 'C') {
        expect(trace.result.path).toEqual({ nodes: ['A', 'B', 'C'], edges: ['e1', 'e4'], cost: 2 });
      }
      expect(trace).toEqual(record(dijkstra, view, { source, target }, { seed: 17 }));
      expectReplay(graph, trace);
    }
  });

  it('honours direction, reports unreachable targets and pops stale entries', () => {
    const graph: Graph = {
      directed: true, coordSpace: { kind: 'canvas' }, meta: { name: 'directed', source: 'editor' },
      nodes: ['a', 'b', 'c', 'd', 'x'].map((id, x) => ({ id, label: id, pos: { x, y: 0 } })),
      edges: [
        { id: 'ab', from: 'a', to: 'b', weight: 10 },
        { id: 'ac', from: 'a', to: 'c', weight: 1 },
        { id: 'cb', from: 'c', to: 'b', weight: 1 },
        { id: 'bd', from: 'b', to: 'd', weight: 1 },
      ],
    };
    const view = createGraphView(graph);
    const toD = record(dijkstra, view, { source: 'a', target: 'd' }, { seed: 1 });
    expect(toD.result.path).toEqual({ nodes: ['a', 'c', 'b', 'd'], edges: ['ac', 'cb', 'bd'], cost: 3 });
    const toX = record(dijkstra, view, { source: 'a', target: 'x' }, { seed: 1 });
    expect(toX.result).toEqual({ summary: 'Target is unreachable.' });
    expect(toX.steps.flatMap((step) => step.events)).toContainEqual({
      t: 'pop', seq: 1, item: { kind: 'node', id: 'b' }, key: 10, stale: true,
    });
    expect(toX.steps.some((step) => step.line === 'stale')).toBe(false);
    const backwards = record(dijkstra, view, { source: 'd', target: 'a' }, { seed: 1 });
    expect(backwards.result.path).toBeUndefined();
    for (const trace of [toD, toX, backwards]) expectReplay(graph, trace);
  });

  it('rejects negative weights before running', () => {
    const graph = fixture(homeMap, homeNodes, 'home');
    graph.edges[0] = { ...graph.edges[0]!, weight: -1 };
    const view = createGraphView(graph);
    expect(checkRequirements(dijkstra, view, { source: 'a', target: 'd' }))
      .toContain('Edge weights must be non-negative.');
    expect(() => record(dijkstra, view, { source: 'a', target: 'd' }, { seed: 1 })).toThrow(/non-negative/);
  });

  it('formats decimal narration while retaining the unrounded distance and event', () => {
    const graph: Graph = {
      directed: true, coordSpace: { kind: 'canvas' }, meta: { name: 'decimals', source: 'editor' },
      nodes: [
        { id: 'a', label: 'A', pos: { x: 0, y: 0 } },
        { id: 'b', label: 'B', pos: { x: 1, y: 0 } },
        { id: 'c', label: 'C', pos: { x: 2, y: 0 } },
      ],
      edges: [
        { id: 'ab', from: 'a', to: 'b', weight: 0.1 },
        { id: 'bc', from: 'b', to: 'c', weight: 0.2 },
      ],
    };
    const trace = record(dijkstra, createGraphView(graph), { source: 'a', target: 'c' }, { seed: 1 });
    const relaxationIndex = trace.steps.findIndex((step) => step.events.some((event) =>
      event.t === 'relax' && event.from === 'b' && event.to === 'c'));
    const relaxation = trace.steps[relaxationIndex]!;
    expect(relaxation.note).toBe('Relax B → C: 0.1 + 0.2 = 0.3 < ∞, so distance = 0.3.');
    const event = relaxation.events.find((item) => item.t === 'relax');
    expect(event?.t === 'relax' ? event.candidate : undefined).toBe(0.1 + 0.2);
    expect(trace.result.path?.cost).toBe(0.1 + 0.2);
    expect(trace.steps.some((step) => step.events.some((item) =>
      item.t === 'node-label' && item.id === 'c' && item.text === String(0.1 + 0.2)))).toBe(true);
  });

  it('agrees with exhaustive simple paths on small seeded graphs', () => {
    const rng = createRng(23);
    for (let trial = 0; trial < 12; trial++) {
      const nodes = ['a', 'b', 'c', 'd', 'e'].map((id, x) => ({ id, label: id, pos: { x, y: 0 } }));
      const graph: Graph = {
        directed: trial % 2 === 0, coordSpace: { kind: 'canvas' },
        meta: { name: 'seeded', source: 'editor' }, nodes, edges: [],
      };
      for (const a of nodes) for (const b of nodes) {
        if (a.id === b.id || (!graph.directed && a.id > b.id)) continue;
        if (rng.int(3) !== 0) continue;
        graph.edges.push({ id: 'e' + graph.edges.length, from: a.id, to: b.id, weight: rng.int(6) });
      }
      const view = createGraphView(graph);
      for (const target of nodes.map((node) => node.id)) {
        let best = Infinity;
        const search = (u: string, cost: number, seen: Set<string>): void => {
          if (u === target) { best = Math.min(best, cost); return; }
          for (const { edge, other } of view.out(u)) {
            if (!seen.has(other)) search(other, cost + edge.weight, new Set([...seen, other]));
          }
        };
        search('a', 0, new Set(['a']));
        const trace = record(dijkstra, view, { source: 'a', target }, { seed: 23 });
        expect(trace.result.path?.cost ?? Infinity).toBe(best);
        expectReplay(graph, trace);
      }
    }
  });
});
