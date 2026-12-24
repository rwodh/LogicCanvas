import type { AlgoResult, AlgorithmModule, Step, VizEvent } from '../../core/engine/types';
import type { EdgeId, NodeId } from '../../core/graph/types';
import type { GraphView } from '../../core/graph/graph-view';
import { formatDisplayNumber } from '../../core/engine/format-number';

function nodeName(g: GraphView, id: NodeId): string {
  const node = g.node(id);
  return node.label || node.id;
}

export const bfs: AlgorithmModule = {
  id: 'bfs',
  name: 'BFS',
  category: 'traversal',
  pseudocode: [
    { key: 'seed', text: 'mark s discovered; queue.push(s)', indent: 0 },
    { key: 'pop', text: 'u ← queue.pop()', indent: 1 },
    { key: 'for-edge', text: 'for each edge (u, v) leaving u:', indent: 1 },
    { key: 'discover', text: 'if v is undiscovered: mark v discovered; prev[v] ← u', indent: 2 },
    { key: 'push', text: 'queue.push(v)', indent: 3 },
    { key: 'skip', text: 'otherwise skip v', indent: 2 },
    { key: 'finish', text: 'mark u visited', indent: 1 },
    { key: 'done', text: 'return traversal and path to target, if requested', indent: 0 },
  ],
  params: [
    { key: 'source', label: 'Source', kind: 'node', role: 'source' },
    { key: 'target', label: 'Target', kind: 'node', role: 'target' },
  ],
  defaults: {},
  requires: { graph: 'any', weights: 'ignored', source: 'required', target: 'optional' },
  stats: [
    { key: 'pushes', label: 'Queue pushes', kind: 'counter' },
    { key: 'pops', label: 'Queue pops', kind: 'counter' },
    { key: 'edgeChecks', label: 'Edge checks', kind: 'counter' },
    { key: 'visited', label: 'Visited', kind: 'counter' },
    { key: 'maxFrontier', label: 'Max frontier', kind: 'gauge' },
  ],
  frontier: 'queue',
  panels: ['frontier', 'log'],
  *run(g, params): Generator<Step, AlgoResult, void> {
    const source = params.source as NodeId;
    const target = params.target as NodeId | undefined;
    const parent = new Map<NodeId, { node: NodeId; edge: EdgeId } | null>([[source, null]]);
    const treeEdges = new Set<EdgeId>();
    const queue: { node: NodeId; seq: number }[] = [{ node: source, seq: 0 }];
    let head = 0;
    let nextSeq = 1;
    yield {
      line: 'seed', events: [
        { t: 'push', seq: 0, item: { kind: 'node', id: source } },
        { t: 'node', id: source, state: 'frontier' },
      ], stats: { pushes: 1 }, note: `Start at ${nodeName(g, source)} and add it to the queue.`,
    };
    while (head < queue.length) {
      const { node: u, seq } = queue[head++]!;
      yield {
        line: 'pop', events: [
          { t: 'pop', seq, item: { kind: 'node', id: u } },
          { t: 'node', id: u, state: 'current' },
        ], stats: { pops: 1 }, note: `Remove ${nodeName(g, u)} from the queue to visit it.`,
      };
      for (const { edge, other: v } of g.out(u)) {
        yield { line: 'for-edge', events: [{ t: 'edge', id: edge.id, state: 'considering' }], stats: { edgeChecks: 1 } };
        if (parent.has(v)) {
          yield {
            line: 'skip', events: [{ t: 'edge', id: edge.id, state: treeEdges.has(edge.id) ? 'tree' : 'idle' }],
            note: `Check ${nodeName(g, u)} → ${nodeName(g, v)}: skip it because ${nodeName(g, v)} was already discovered.`,
          };
          continue;
        }
        parent.set(v, { node: u, edge: edge.id });
        treeEdges.add(edge.id);
        yield { line: 'discover', events: [
          { t: 'parent', node: v, parent: u, via: edge.id },
          { t: 'edge', id: edge.id, state: 'tree' },
        ], note: `Check ${nodeName(g, u)} → ${nodeName(g, v)}: discover ${nodeName(g, v)} from ${nodeName(g, u)}.` };
        const next = nextSeq++;
        queue.push({ node: v, seq: next });
        yield {
          line: 'push', events: [
            { t: 'push', seq: next, item: { kind: 'node', id: v } },
            { t: 'node', id: v, state: 'frontier' },
          ], stats: { pushes: 1 }, note: `Add ${nodeName(g, v)} to the queue.`,
        };
      }
      yield {
        line: 'finish', events: [{ t: 'node', id: u, state: 'visited' }], stats: { visited: 1 },
        note: `Finish visiting ${nodeName(g, u)}.`,
      };
    }

    if (target === undefined || !parent.has(target)) {
      yield {
        line: 'done', events: [],
        note: target === undefined ? `Traversal finished after visiting ${parent.size} nodes.` : 'The target is unreachable.',
      };
      return { summary: target === undefined ? 'Visited ' + parent.size + ' nodes.' : 'Target is unreachable.' };
    }
    const nodes: NodeId[] = [target];
    const edges: EdgeId[] = [];
    let current = target;
    let cost = 0;
    while (current !== source) {
      const link = parent.get(current)!;
      if (!link) throw new Error('Missing BFS parent.');
      edges.push(link.edge);
      cost += g.edge(link.edge).weight;
      nodes.push(link.node);
      current = link.node;
    }
    nodes.reverse();
    edges.reverse();
    const path = { nodes, edges, cost };
    const events: VizEvent[] = [{ t: 'path', ...path }, ...edges.map((id): VizEvent => ({ t: 'edge', id, state: 'path' }))];
    yield { line: 'done', events, note: `The path to ${nodeName(g, target)} costs ${formatDisplayNumber(cost)}.` };
    return { summary: nodes.join(' → ') + ', cost ' + cost, path };
  },
};
