import { describe, expect, it } from 'vitest';
import { defaultEdgeWeight, euclidean } from './geometry';
import {
  addEdge,
  addNode,
  createGraph,
  moveNode,
  removeEdge,
  removeNode,
  setDirected,
  setEnd,
  setLabel,
  setStart,
  setWeight,
  type AddEdgeResult,
  type AddNodeResult,
  type OpResult,
} from './graph-ops';
import { createGraphView } from './graph-view';
import { maxNumericSuffix, nextEdgeId, nextNodeId } from './ids';
import type { Graph } from './types';

function ok<T extends OpResult | AddNodeResult | AddEdgeResult>(r: T): Extract<T, { ok: true }> {
  if (!r.ok) throw new Error(`expected ok, got error: ${r.error}`);
  return r as Extract<T, { ok: true }>;
}

/** Triangle n1(0,0) n2(30,40) n3(60,0) with edges e1 n1-n2 (50), e2 n2-n3 (50). */
function sample(): Graph {
  let g = createGraph('t');
  g = ok(addNode(g, { x: 0, y: 0 })).graph;
  g = ok(addNode(g, { x: 30, y: 40 })).graph;
  g = ok(addNode(g, { x: 60, y: 0 })).graph;
  g = ok(addEdge(g, 'n1', 'n2')).graph;
  g = ok(addEdge(g, 'n2', 'n3')).graph;
  return g;
}

describe('geometry', () => {
  it('computes euclidean length', () => {
    expect(euclidean({ x: 0, y: 0 }, { x: 3, y: 4 })).toBe(5);
  });
  it('default weight is the rounded length', () => {
    expect(defaultEdgeWeight({ x: 0, y: 0 }, { x: 3, y: 4 })).toBe(5);
    expect(defaultEdgeWeight({ x: 0, y: 0 }, { x: 1, y: 1 })).toBe(1); // 1.414…
    expect(defaultEdgeWeight({ x: 0, y: 0 }, { x: 0, y: 2.6 })).toBe(3);
    expect(defaultEdgeWeight({ x: 5, y: 5 }, { x: 5, y: 5 })).toBe(0);
  });
});

describe('id generation', () => {
  it('starts at n1 / e1 and uses max suffix + 1', () => {
    expect(nextNodeId({ nodes: [] })).toBe('n1');
    expect(nextEdgeId({ edges: [] })).toBe('e1');
    expect(nextNodeId({ nodes: [{ id: 'n1' }, { id: 'n7' }, { id: 'n3' }] })).toBe('n8');
  });
  it('ignores ids that do not match the n<k> / e<k> shape', () => {
    const nodes = [{ id: 'A' }, { id: 'osm:n99' }, { id: 'n2x' }, { id: 'x5' }, { id: 'n2' }];
    expect(nextNodeId({ nodes })).toBe('n3');
    expect(maxNumericSuffix('e', ['n5', 'e', 'E4'])).toBe(0);
  });
  it('reuses the highest id after it is deleted (documented limitation)', () => {
    const g = sample();
    const g2 = ok(removeNode(g, 'n3')).graph;
    expect(ok(addNode(g2, { x: 1, y: 1 })).id).toBe('n3');
  });
  it('is deterministic', () => {
    expect(ok(addNode(sample(), { x: 1, y: 1 })).id).toBe(ok(addNode(sample(), { x: 1, y: 1 })).id);
  });
});

describe('graph ops', () => {
  it('adds nodes in order with label defaulting to id', () => {
    const g = sample();
    expect(g.nodes.map((n) => n.id)).toEqual(['n1', 'n2', 'n3']);
    expect(g.nodes[0]?.label).toBe('n1');
  });

  it('does not mutate its input', () => {
    const g = sample();
    const snapshot = structuredClone(g);
    ok(addNode(g, { x: 9, y: 9 }));
    ok(moveNode(g, 'n1', { x: 9, y: 9 }));
    ok(removeNode(g, 'n2'));
    ok(addEdge(g, 'n1', 'n3'));
    ok(setWeight(g, 'e1', 99));
    ok(setLabel(g, 'n1', 'X'));
    ok(setStart(g, 'n1'));
    setDirected(g, true);
    expect(g).toEqual(snapshot);
  });

  it('moves a node and keeps order', () => {
    const g = ok(moveNode(sample(), 'n2', { x: 5, y: 6 })).graph;
    expect(g.nodes.map((n) => n.id)).toEqual(['n1', 'n2', 'n3']);
    expect(g.nodes[1]?.pos).toEqual({ x: 5, y: 6 });
  });

  it('refuses unknown ids and non-finite numbers without throwing', () => {
    const g = sample();
    expect(moveNode(g, 'zz', { x: 0, y: 0 }).ok).toBe(false);
    expect(moveNode(g, 'n1', { x: NaN, y: 0 }).ok).toBe(false);
    expect(addNode(g, { x: Infinity, y: 0 }).ok).toBe(false);
    expect(setWeight(g, 'e1', NaN).ok).toBe(false);
    expect(setWeight(g, 'nope', 1).ok).toBe(false);
    expect(removeEdge(g, 'nope').ok).toBe(false);
    expect(setLabel(g, 'nope', 'x').ok).toBe(false);
    expect(setStart(g, 'nope').ok).toBe(false);
    expect(addEdge(g, 'n1', 'nope').ok).toBe(false);
  });

  it('uses the rounded length as the default edge weight', () => {
    const g = sample();
    expect(g.edges.map((e) => e.weight)).toEqual([50, 50]);
    const g2 = ok(addEdge(g, 'n1', 'n3')).graph;
    expect(g2.edges[2]?.weight).toBe(60);
  });

  it('accepts an explicit weight, including zero and negative', () => {
    let g = sample();
    g = ok(addEdge(g, 'n1', 'n3', 0)).graph;
    g = ok(addEdge(g, 'n1', 'n3', -2)).graph;
    expect(g.edges.slice(2).map((e) => e.weight)).toEqual([0, -2]);
  });

  it('rejects self-loops', () => {
    const r = addEdge(sample(), 'n1', 'n1');
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error).toMatch(/self-loop/i);
  });

  it('allows parallel edges with their own ids', () => {
    let g = sample();
    g = ok(addEdge(g, 'n1', 'n2', 7)).graph;
    g = ok(addEdge(g, 'n2', 'n1', 9)).graph;
    expect(g.edges.map((e) => e.id)).toEqual(['e1', 'e2', 'e3', 'e4']);
    const between = g.edges.filter((e) => [e.from, e.to].sort().join() === 'n1,n2');
    expect(between).toHaveLength(3);
  });

  it('setWeight, setLabel, setStart, setEnd (and clearing)', () => {
    let g = sample();
    g = ok(setWeight(g, 'e1', 12.5)).graph;
    g = ok(setLabel(g, 'n2', 'Gate')).graph;
    g = ok(setStart(g, 'n1')).graph;
    g = ok(setEnd(g, 'n3')).graph;
    expect(g.edges[0]?.weight).toBe(12.5);
    expect(g.nodes[1]?.label).toBe('Gate');
    expect([g.start, g.end]).toEqual(['n1', 'n3']);
    g = ok(setStart(g, null)).graph;
    expect('start' in g).toBe(false);
    expect(g.end).toBe('n3');
  });

  it('removeNode cascades to incident edges and markers', () => {
    let g = sample();
    g = ok(setStart(g, 'n2')).graph;
    g = ok(setEnd(g, 'n3')).graph;
    g = ok(addEdge(g, 'n1', 'n3')).graph; // e3
    const r = ok(removeNode(g, 'n2')).graph;
    expect(r.nodes.map((n) => n.id)).toEqual(['n1', 'n3']);
    expect(r.edges.map((e) => e.id)).toEqual(['e3']);
    expect('start' in r).toBe(false);
    expect(r.end).toBe('n3');
  });

  it('removeEdge keeps the nodes and the other edges in order', () => {
    const g = ok(removeEdge(sample(), 'e1')).graph;
    expect(g.edges.map((e) => e.id)).toEqual(['e2']);
    expect(g.nodes).toHaveLength(3);
  });
});

describe('setDirected', () => {
  it('undirected → directed: original keeps id, reverse follows with next e<k> id', () => {
    const g = sample(); // e1 n1-n2, e2 n2-n3
    const { graph, warnings } = setDirected(g, true);
    expect(warnings).toEqual([]);
    expect(graph.directed).toBe(true);
    expect(graph.edges.map((e) => [e.id, e.from, e.to, e.weight])).toEqual([
      ['e1', 'n1', 'n2', 50],
      ['e3', 'n2', 'n1', 50],
      ['e2', 'n2', 'n3', 50],
      ['e4', 'n3', 'n2', 50],
    ]);
  });

  it('converting the same graph twice gives identical results', () => {
    expect(setDirected(sample(), true)).toEqual(setDirected(sample(), true));
    const g = sample();
    expect(setDirected(g, true)).toEqual(setDirected(g, true));
  });

  it('gives self-loops no reverse and ignores non-numeric edge ids when numbering', () => {
    const g: Graph = {
      ...createGraph('x'),
      nodes: [
        { id: 'a', label: 'a', pos: { x: 0, y: 0 } },
        { id: 'b', label: 'b', pos: { x: 1, y: 0 } },
      ],
      edges: [
        { id: 'osm:w1:0', from: 'a', to: 'b', weight: 1 },
        { id: 'e5', from: 'a', to: 'a', weight: 2 },
      ],
    };
    const { graph } = setDirected(g, true);
    expect(graph.edges.map((e) => e.id)).toEqual(['osm:w1:0', 'e6', 'e5']);
  });

  it('directed → undirected merges equal-weight reverse pairs', () => {
    const roundTrip = setDirected(setDirected(sample(), true).graph, false);
    expect(roundTrip.warnings).toEqual([]);
    expect(roundTrip.graph.directed).toBe(false);
    expect(roundTrip.graph.edges.map((e) => [e.id, e.from, e.to, e.weight])).toEqual([
      ['e1', 'n1', 'n2', 50],
      ['e2', 'n2', 'n3', 50],
    ]);
  });

  it('directed → undirected warns about unmatched and different-weight edges, keeps them', () => {
    let g = createGraph('d', { directed: true });
    for (const x of [0, 10, 20]) g = ok(addNode(g, { x, y: 0 })).graph;
    g = ok(addEdge(g, 'n1', 'n2', 3)).graph; // e1
    g = ok(addEdge(g, 'n2', 'n1', 4)).graph; // e2 reverse, different weight
    g = ok(addEdge(g, 'n2', 'n3', 5)).graph; // e3 no reverse
    const { graph, warnings } = setDirected(g, false);
    expect(graph.edges.map((e) => e.id)).toEqual(['e1', 'e2', 'e3']);
    expect(warnings).toHaveLength(2);
    expect(warnings[0]).toContain('e1');
    expect(warnings[0]).toMatch(/different weight/);
    expect(warnings[1]).toContain('e3');
  });

  it('is a no-op when the flag already matches', () => {
    const g = sample();
    expect(setDirected(g, false)).toEqual({ graph: g, warnings: [] });
  });
});

describe('GraphView', () => {
  /** v1 home.map: a-b 1, b-c 3, c-d 6, a-d 4, b-d 9, a-c 5 */
  function home(): Graph {
    let g = createGraph('home');
    for (const [i, name] of ['a', 'b', 'c', 'd'].entries()) {
      g = ok(addNode(g, { x: i * 10, y: 0 }, name)).graph;
    }
    const e = (u: string, v: string, w: number): void => {
      g = ok(addEdge(g, u, v, w)).graph;
    };
    e('n1', 'n2', 1);
    e('n2', 'n3', 3);
    e('n3', 'n4', 6);
    e('n1', 'n4', 4);
    e('n2', 'n4', 9);
    e('n1', 'n3', 5);
    return g;
  }

  it('undirected: every incident edge, in edges[] order', () => {
    const v = createGraphView(home());
    expect(v.out('n1').map((i) => [i.other, i.edge.weight])).toEqual([
      ['n2', 1],
      ['n4', 4],
      ['n3', 5],
    ]);
    expect(v.in('n1')).toEqual(v.out('n1'));
    expect(v.nodeIndex.get('n3')).toBe(2);
  });

  it('directed: out uses from, in uses to', () => {
    const v = createGraphView(setDirected(home(), true).graph);
    expect(v.out('n1').map((i) => i.other)).toEqual(['n2', 'n4', 'n3']);
    expect(v.in('n4').map((i) => i.other)).toEqual(['n3', 'n1', 'n2']);
  });

  it('lists an undirected self-loop once; unknown nodes have no incidences', () => {
    const g: Graph = {
      ...createGraph('s'),
      nodes: [{ id: 'a', label: 'a', pos: { x: 0, y: 0 } }],
      edges: [{ id: 'e1', from: 'a', to: 'a', weight: 1 }],
    };
    const v = createGraphView(g);
    expect(v.out('a')).toHaveLength(1);
    expect(v.out('zzz')).toEqual([]);
  });

  it('node() and edge() look up by id and throw on unknown ids', () => {
    const v = createGraphView(home());
    expect(v.node('n2').label).toBe('b');
    expect(v.edge('e3').weight).toBe(6);
    expect(() => v.node('nope')).toThrow(/Unknown node/);
    expect(() => v.edge('nope')).toThrow(/Unknown edge/);
  });
});
