import { describe, expect, it } from 'vitest';
import type { Graph } from '../core/graph';
import { computeEdgeShapes, formatWeight } from './edge-geometry';
import { EDGE_HIT_PX, NODE_HIT_PX, distToSegment, hitEdge, hitNode, hitTest } from './hit-test';
import { defaultViewport, type Viewport } from './viewport';

const vp1 = defaultViewport();

function graph(
  nodes: [string, number, number][],
  edges: [string, string, string][],
  directed = false,
): Graph {
  return {
    directed,
    coordSpace: { kind: 'canvas' },
    nodes: nodes.map(([id, x, y]) => ({ id, label: id, pos: { x, y } })),
    edges: edges.map(([id, from, to]) => ({ id, from, to, weight: 1 })),
    meta: { name: 't', source: 'editor' },
  };
}

describe('distToSegment', () => {
  it('measures to the body, clamps at the ends, and handles a zero-length segment', () => {
    const a = { x: 0, y: 0 };
    const b = { x: 10, y: 0 };
    expect(distToSegment({ x: 5, y: 3 }, a, b)).toBe(3);
    expect(distToSegment({ x: 14, y: 3 }, a, b)).toBe(5);
    expect(distToSegment({ x: -3, y: 4 }, a, b)).toBe(5);
    expect(distToSegment({ x: 3, y: 4 }, a, a)).toBe(5);
  });
});

describe('hitNode', () => {
  const g = graph([['a', 100, 100], ['b', 100, 100]], []);

  it('hits within the radius and misses just outside', () => {
    expect(hitNode(g, { x: 100 + NODE_HIT_PX, y: 100 }, vp1)).not.toBeNull();
    expect(hitNode(g, { x: 100 + NODE_HIT_PX + 0.5, y: 100 }, vp1)).toBeNull();
  });

  it('prefers the topmost (last) node when they overlap', () => {
    expect(hitNode(g, { x: 100, y: 100 }, vp1)).toBe('b');
  });

  it('keeps the tolerance in screen pixels at any zoom', () => {
    for (const zoom of [0.5, 1, 4]) {
      const vp: Viewport = { panX: 30, panY: -10, zoom };
      const screen = { x: 100 * zoom + 30, y: 100 * zoom - 10 };
      expect(hitNode(g, { x: screen.x + 11, y: screen.y }, vp)).not.toBeNull();
      expect(hitNode(g, { x: screen.x + 13, y: screen.y }, vp)).toBeNull();
    }
  });

  it('returns null for an empty graph', () => {
    expect(hitNode(graph([], []), { x: 0, y: 0 }, vp1)).toBeNull();
    expect(hitTest(graph([], []), { x: 0, y: 0 }, vp1)).toBeNull();
  });
});

describe('hitEdge', () => {
  const g = graph([['a', 0, 100], ['b', 300, 100]], [['e1', 'a', 'b']]);

  it('hits along the body within the tolerance, not beyond', () => {
    expect(hitEdge(g, { x: 150, y: 100 + EDGE_HIT_PX }, vp1)).toBe('e1');
    expect(hitEdge(g, { x: 150, y: 100 + EDGE_HIT_PX + 1 }, vp1)).toBeNull();
  });

  it('does not hit past the end of the segment', () => {
    expect(hitEdge(g, { x: 340, y: 100 }, vp1)).toBeNull();
  });

  it('hits a zero-length edge between coincident nodes without crashing', () => {
    const z = graph([['a', 50, 50], ['b', 50, 50]], [['e1', 'a', 'b']]);
    expect(() => hitEdge(z, { x: 52, y: 50 }, vp1)).not.toThrow();
  });
});

describe('parallel edges share one offset rule (drawing and hit-testing)', () => {
  const horizontal = (second: [string, string, string], directed = false): Graph =>
    graph([['A', 0, 0], ['B', 200, 0]], [['e1', 'A', 'B'], second], directed);

  it('two parallel undirected edges can be picked separately', () => {
    const g = horizontal(['e2', 'A', 'B']);
    const shapes = computeEdgeShapes(g, vp1);
    const s1 = shapes.get('e1');
    const s2 = shapes.get('e2');
    expect(s1?.kind === 'line' && s2?.kind === 'line').toBe(true);
    if (s1?.kind !== 'line' || s2?.kind !== 'line') return;
    expect(s1.mid.y).not.toBe(s2.mid.y);
    expect(hitEdge(g, s1.mid, vp1)).toBe('e1');
    expect(hitEdge(g, s2.mid, vp1)).toBe('e2');
    // A point past the outer edge of the fan hits neither.
    expect(hitEdge(g, { x: 100, y: -30 }, vp1)).toBeNull();
  });

  it('an edge stored as B->A fans out on the same lines as A->B', () => {
    const g = horizontal(['e2', 'B', 'A']);
    const shapes = computeEdgeShapes(g, vp1);
    const s1 = shapes.get('e1');
    const s2 = shapes.get('e2');
    if (s1?.kind !== 'line' || s2?.kind !== 'line') throw new Error('expected lines');
    expect(s1.mid.y).not.toBe(s2.mid.y);
    expect(hitEdge(g, s1.mid, vp1)).toBe('e1');
    expect(hitEdge(g, s2.mid, vp1)).toBe('e2');
    // from/to follow the stored direction, so an arrowhead would point the right way
    expect(s1.to.x).toBeGreaterThan(s1.from.x);
    expect(s2.to.x).toBeLessThan(s2.from.x);
  });

  it('works the same in a directed graph', () => {
    const g = horizontal(['e2', 'B', 'A'], true);
    const shapes = computeEdgeShapes(g, vp1);
    const s2 = shapes.get('e2');
    if (s2?.kind !== 'line') throw new Error('expected a line');
    expect(hitEdge(g, s2.mid, vp1)).toBe('e2');
  });

  it('a single edge stays on the straight line between the nodes', () => {
    const g = graph([['A', 0, 0], ['B', 200, 0]], [['e1', 'A', 'B']]);
    const s = computeEdgeShapes(g, vp1).get('e1');
    if (s?.kind !== 'line') throw new Error('expected a line');
    expect(s.mid.y).toBe(0);
  });

  it('keeps the separation in screen pixels when zoomed out', () => {
    const g = horizontal(['e2', 'A', 'B']);
    const vp: Viewport = { panX: 0, panY: 0, zoom: 0.5 };
    const shapes = computeEdgeShapes(g, vp);
    const s1 = shapes.get('e1');
    const s2 = shapes.get('e2');
    if (s1?.kind !== 'line' || s2?.kind !== 'line') throw new Error('expected lines');
    expect(Math.abs(s1.mid.y - s2.mid.y)).toBeCloseTo(10, 9);
    expect(hitEdge(g, s2.mid, vp)).toBe('e2');
  });
});

describe('self-loops and bad data', () => {
  it('draws a self-loop as a ring beside its node and can pick it', () => {
    const g = graph([['A', 100, 100]], [['L', 'A', 'A']]);
    const s = computeEdgeShapes(g, vp1).get('L');
    if (s?.kind !== 'loop') throw new Error('expected a loop');
    expect(hitEdge(g, { x: s.center.x, y: s.center.y - s.radius }, vp1)).toBe('L');
    expect(hitEdge(g, { x: s.center.x, y: s.center.y }, vp1)).toBeNull(); // the middle of the ring
    expect(hitTest(g, { x: s.center.x, y: s.center.y - s.radius }, vp1)).toEqual({ kind: 'edge', id: 'L' });
  });

  it('gives several loops on one node different positions', () => {
    const g = graph([['A', 0, 0]], [['L1', 'A', 'A'], ['L2', 'A', 'A']]);
    const shapes = computeEdgeShapes(g, vp1);
    const l1 = shapes.get('L1');
    const l2 = shapes.get('L2');
    if (l1?.kind !== 'loop' || l2?.kind !== 'loop') throw new Error('expected loops');
    expect(l1.center).not.toEqual(l2.center);
  });

  it('a node still wins over a loop drawn on top of it', () => {
    const g = graph([['A', 100, 100]], [['L', 'A', 'A']]);
    expect(hitTest(g, { x: 100, y: 100 }, vp1)).toEqual({ kind: 'node', id: 'A' });
  });

  it('skips edges whose endpoints do not exist instead of crashing', () => {
    const g = graph([['A', 0, 0]], [['bad', 'A', 'ghost'], ['bad2', 'ghost', 'ghost']]);
    expect(() => computeEdgeShapes(g, vp1)).not.toThrow();
    expect(computeEdgeShapes(g, vp1).size).toBe(0);
    expect(hitEdge(g, { x: 0, y: 0 }, vp1)).toBeNull();
  });

  it('survives coincident nodes with several edges', () => {
    const g = graph([['A', 5, 5], ['B', 5, 5]], [['e1', 'A', 'B'], ['e2', 'A', 'B'], ['e3', 'B', 'A']]);
    for (const s of computeEdgeShapes(g, vp1).values()) {
      if (s.kind === 'line') expect([s.from.x, s.from.y, s.to.x, s.to.y].every(Number.isFinite)).toBe(true);
    }
  });
});

describe('hitTest priority', () => {
  it('prefers a node over an edge that passes through it', () => {
    const g = graph([['a', 0, 0], ['b', 100, 0], ['c', 200, 0]], [['e1', 'a', 'c']]);
    expect(hitTest(g, { x: 100, y: 0 }, vp1)).toEqual({ kind: 'node', id: 'b' });
    expect(hitTest(g, { x: 50, y: 0 }, vp1)).toEqual({ kind: 'edge', id: 'e1' });
    expect(hitTest(g, { x: 50, y: 40 }, vp1)).toBeNull();
  });
});

describe('formatWeight', () => {
  it('prints integers as is and trims decimals', () => {
    expect(formatWeight(5)).toBe('5');
    expect(formatWeight(-3)).toBe('-3');
    expect(formatWeight(2.5)).toBe('2.5');
    expect(formatWeight(1 / 3)).toBe('0.333');
    expect(formatWeight(0)).toBe('0');
  });
});
