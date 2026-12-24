import type { AlgoResult, AlgorithmModule, Step, VizEvent } from '../../core/engine/types';
import type { GraphView } from '../../core/graph/graph-view';
import type { EdgeId, NodeId } from '../../core/graph/types';
import { PriorityQueue } from '../shared/priority-queue';
import { formatDisplayNumber } from '../../core/engine/format-number';

function nodeName(g: GraphView, id: NodeId): string {
  const node = g.node(id);
  return node.label || node.id;
}

export const dijkstra: AlgorithmModule = {
  id: 'dijkstra',
  name: 'Dijkstra',
  category: 'shortest-path',
  pseudocode: [
    { key: 'init', text: 'for each v in V: dist[v] ← ∞; prev[v] ← nil', indent: 0 },
    { key: 'seed', text: 'dist[s] ← 0; PQ.push(s, 0)', indent: 0 },
    { key: 'loop', text: 'while PQ is not empty:', indent: 0, silent: true },
    { key: 'pop', text: '(d, u) ← PQ.popMin()', indent: 1 },
    { key: 'stale', text: 'if d > dist[u]: continue', indent: 1, silent: true },
    { key: 'settle', text: 'mark u settled; if u = t: break', indent: 1 },
    { key: 'for-edge', text: 'for each edge (u, v, w) leaving u:', indent: 1 },
    { key: 'relax-test', text: 'if dist[u] + w < dist[v]:', indent: 2 },
    { key: 'relax-update', text: 'dist[v] ← dist[u] + w; prev[v] ← u', indent: 3 },
    { key: 'push', text: 'PQ.push(v, dist[v])', indent: 3 },
    { key: 'done', text: 'return path from prev, dist[t]', indent: 0 },
  ],
  params: [
    { key: 'source', label: 'Source', kind: 'node', role: 'source' },
    { key: 'target', label: 'Target', kind: 'node', role: 'target' },
  ],
  defaults: {},
  requires: { graph: 'any', weights: 'non-negative', source: 'required', target: 'required' },
  stats: [
    { key: 'pushes', label: 'PQ pushes', kind: 'counter' },
    { key: 'pops', label: 'PQ pops', kind: 'counter' },
    { key: 'edgeChecks', label: 'Edge checks', kind: 'counter' },
    { key: 'relaxations', label: 'Relaxations', kind: 'counter' },
    { key: 'settled', label: 'Settled', kind: 'counter' },
    { key: 'maxFrontier', label: 'Max frontier', kind: 'gauge' },
  ],
  frontier: 'priority-queue',
  panels: ['frontier', 'log'],
  *run(g, params): Generator<Step, AlgoResult, void> {
    const source = params.source as NodeId;
    const target = params.target as NodeId;
    const dist = new Map<NodeId, number>();
    const prev = new Map<NodeId, { node: NodeId; edge: EdgeId }>();
    const treeEdges = new Set<EdgeId>();
    const queue = new PriorityQueue<NodeId>();

    const labels: VizEvent[] = [];
    for (const node of g.graph.nodes) {
      dist.set(node.id, Infinity);
      labels.push({ t: 'node-label', id: node.id, text: '∞' });
    }
    yield { line: 'init', events: labels, note: 'Set every node distance to infinity.' };
    dist.set(source, 0);
    const first = queue.push(source, 0);
    yield {
      line: 'seed', events: [
        { t: 'node-label', id: source, text: '0' },
        { t: 'push', seq: first, item: { kind: 'node', id: source }, key: 0 },
        { t: 'node', id: source, state: 'frontier' },
      ], stats: { pushes: 1 }, note: `Set the distance of ${nodeName(g, source)} to 0 and add it to the priority queue with key 0.`,
    };

    while (queue.size > 0) {
      const entry = queue.pop()!;
      const u = entry.value;
      const stale = entry.key > dist.get(u)!;
      const pop: VizEvent = { t: 'pop', seq: entry.seq, item: { kind: 'node', id: u }, key: entry.key };
      if (stale) pop.stale = true;
      yield {
        line: 'pop', events: stale ? [pop] : [pop, { t: 'node', id: u, state: 'current' }],
        stats: { pops: 1 },
        note: stale
          ? `Discard outdated ${nodeName(g, u)} entry with key ${formatDisplayNumber(entry.key)}; its current distance is ${formatDisplayNumber(dist.get(u)!)}.`
          : `Remove ${nodeName(g, u)} with key ${formatDisplayNumber(entry.key)} from the priority queue.`,
      };
      if (stale) {
        continue;
      }
      yield {
        line: 'settle', events: [{ t: 'node', id: u, state: 'settled' }], stats: { settled: 1 },
        note: `Settle ${nodeName(g, u)} at distance ${formatDisplayNumber(dist.get(u)!)}.`,
      };
      if (u === target) break;

      for (const { edge, other: v } of g.out(u)) {
        yield { line: 'for-edge', events: [{ t: 'edge', id: edge.id, state: 'considering' }] };
        const oldDist = dist.get(v)!;
        const candidate = dist.get(u)! + edge.weight;
        const improved = candidate < oldDist;
        const fromDist = dist.get(u)!;
        const testEvents: VizEvent[] = [{ t: 'relax', edge: edge.id, from: u, to: v, oldDist, candidate, improved }];
        if (!improved) testEvents.push({ t: 'edge', id: edge.id, state: treeEdges.has(edge.id) ? 'tree' : 'idle' });
        const result = improved
          ? `so distance = ${formatDisplayNumber(candidate)}`
          : `so distance stays ${formatDisplayNumber(oldDist)}`;
        yield {
          line: 'relax-test', events: testEvents, stats: { edgeChecks: 1 },
          note: `Relax ${nodeName(g, u)} → ${nodeName(g, v)}: ${formatDisplayNumber(fromDist)} + ${formatDisplayNumber(edge.weight)} = ${formatDisplayNumber(candidate)} ${improved ? '<' : '≥'} ${formatDisplayNumber(oldDist)}, ${result}.`,
        };
        if (!improved) continue;

        const oldParent = prev.get(v);
        dist.set(v, candidate);
        prev.set(v, { node: u, edge: edge.id });
        const update: VizEvent[] = [
          { t: 'node-label', id: v, text: String(candidate) },
          { t: 'parent', node: v, parent: u, via: edge.id },
        ];
        if (oldParent) {
          treeEdges.delete(oldParent.edge);
          update.push({ t: 'edge', id: oldParent.edge, state: 'idle' });
        }
        treeEdges.add(edge.id);
        update.push({ t: 'edge', id: edge.id, state: 'tree' });
        yield {
          line: 'relax-update', events: update, stats: { relaxations: 1 },
          note: `Set the distance of ${nodeName(g, v)} to ${formatDisplayNumber(candidate)} and record ${nodeName(g, u)} as its predecessor.`,
        };
        const seq = queue.push(v, candidate);
        yield {
          line: 'push', events: [
            { t: 'push', seq, item: { kind: 'node', id: v }, key: candidate },
            { t: 'node', id: v, state: 'frontier' },
          ], stats: { pushes: 1 },
          note: `Add ${nodeName(g, v)} to the priority queue with key ${formatDisplayNumber(candidate)}.`,
        };
      }
    }

    const cost = dist.get(target)!;
    if (!Number.isFinite(cost)) {
      yield { line: 'done', events: [], note: `The target ${nodeName(g, target)} is unreachable.` };
      return { summary: 'Target is unreachable.' };
    }
    const nodes: NodeId[] = [target];
    const edges: EdgeId[] = [];
    let current = target;
    while (current !== source) {
      const parent = prev.get(current)!;
      edges.push(parent.edge);
      nodes.push(parent.node);
      current = parent.node;
    }
    nodes.reverse();
    edges.reverse();
    const path = { nodes, edges, cost };
    const events: VizEvent[] = [{ t: 'path', ...path }, ...edges.map((id): VizEvent => ({ t: 'edge', id, state: 'path' }))];
    yield {
      line: 'done', events,
      note: `The shortest path to ${nodeName(g, target)} costs ${formatDisplayNumber(cost)}.`,
    };
    return { summary: nodes.join(' → ') + ', cost ' + cost, path };
  },
};
