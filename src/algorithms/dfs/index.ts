import type { AlgoResult, AlgorithmModule, Step, VizEvent } from '../../core/engine/types';
import type { Incidence } from '../../core/graph/graph-view';
import type { GraphView } from '../../core/graph/graph-view';
import type { EdgeId, NodeId } from '../../core/graph/types';
import { formatDisplayNumber } from '../../core/engine/format-number';

function nodeName(g: GraphView, id: NodeId): string {
  const node = g.node(id);
  return node.label || node.id;
}

export const dfs: AlgorithmModule = {
  id: 'dfs',
  name: 'DFS',
  category: 'traversal',
  pseudocode: [
    { key: 'seed', text: 'discover s; stack.push(s)', indent: 0 },
    { key: 'for-edge', text: 'inspect the next edge leaving the stack top u', indent: 1 },
    { key: 'discover', text: 'if v is undiscovered: discover v; prev[v] ← u', indent: 2 },
    { key: 'push', text: 'stack.push(v)', indent: 3 },
    { key: 'skip', text: 'otherwise skip v', indent: 2 },
    { key: 'finish', text: 'when u has no edges left: finish u; stack.pop()', indent: 1 },
    { key: 'done', text: 'return traversal and path to target, if requested', indent: 0 },
  ],
  params: [
    { key: 'source', label: 'Source', kind: 'node', role: 'source' },
    { key: 'target', label: 'Target', kind: 'node', role: 'target' },
  ],
  defaults: {},
  requires: { graph: 'any', weights: 'ignored', source: 'required', target: 'optional' },
  stats: [
    { key: 'pushes', label: 'Stack pushes', kind: 'counter' },
    { key: 'pops', label: 'Stack pops', kind: 'counter' },
    { key: 'edgeChecks', label: 'Edge checks', kind: 'counter' },
    { key: 'visited', label: 'Visited', kind: 'counter' },
    { key: 'maxFrontier', label: 'Max frontier', kind: 'gauge' },
  ],
  frontier: 'stack',
  panels: ['frontier', 'log'],
  *run(g, params): Generator<Step, AlgoResult, void> {
    const source = params.source as NodeId;
    const target = params.target as NodeId | undefined;
    const parent = new Map<NodeId, { node: NodeId; edge: EdgeId } | null>([[source, null]]);
    const discovered = new Map<NodeId, number>();
    const treeEdges = new Set<EdgeId>();
    // Frames retain the next out() index, so discovery and finish order match recursive DFS.
    const stack: { node: NodeId; seq: number; edges: readonly Incidence[]; next: number }[] = [];
    let clock = 0;
    let nextSeq = 0;
    discovered.set(source, ++clock);
    stack.push({ node: source, seq: nextSeq++, edges: g.out(source), next: 0 });
    yield {
      line: 'seed', events: [
        { t: 'node-label', id: source, text: 'd=' + clock },
        { t: 'push', seq: 0, item: { kind: 'node', id: source } },
        { t: 'node', id: source, state: 'current' },
      ], stats: { pushes: 1, visited: 1 }, note: `Start at ${nodeName(g, source)} and push it onto the stack.`,
    };

    while (stack.length > 0) {
      const frame = stack[stack.length - 1]!;
      const incidence = frame.edges[frame.next++];
      if (!incidence) {
        stack.pop();
        const events: VizEvent[] = [
          { t: 'node-label', id: frame.node, text: 'd=' + discovered.get(frame.node) + ', f=' + ++clock },
          { t: 'node', id: frame.node, state: 'visited' },
          { t: 'pop', seq: frame.seq, item: { kind: 'node', id: frame.node } },
        ];
        const resumed = stack[stack.length - 1];
        if (resumed) events.push({ t: 'node', id: resumed.node, state: 'current' });
        yield {
          line: 'finish', events, stats: { pops: 1 },
          note: `Finish visiting ${nodeName(g, frame.node)} and remove it from the stack.`,
        };
        continue;
      }
      const { edge, other: v } = incidence;
      yield { line: 'for-edge', events: [{ t: 'edge', id: edge.id, state: 'considering' }], stats: { edgeChecks: 1 } };
      if (parent.has(v)) {
        yield {
          line: 'skip', events: [{ t: 'edge', id: edge.id, state: treeEdges.has(edge.id) ? 'tree' : 'idle' }],
          note: `Check ${nodeName(g, frame.node)} → ${nodeName(g, v)}: skip it because ${nodeName(g, v)} was already discovered.`,
        };
        continue;
      }
      parent.set(v, { node: frame.node, edge: edge.id });
      discovered.set(v, ++clock);
      treeEdges.add(edge.id);
      yield { line: 'discover', events: [
        { t: 'parent', node: v, parent: frame.node, via: edge.id },
        { t: 'node-label', id: v, text: 'd=' + clock },
        { t: 'edge', id: edge.id, state: 'tree' },
      ], stats: { visited: 1 }, note: `Check ${nodeName(g, frame.node)} → ${nodeName(g, v)}: discover ${nodeName(g, v)} from ${nodeName(g, frame.node)}.` };
      const seq = nextSeq++;
      stack.push({ node: v, seq, edges: g.out(v), next: 0 });
      yield { line: 'push', events: [
        { t: 'node', id: frame.node, state: 'frontier' },
        { t: 'push', seq, item: { kind: 'node', id: v } },
        { t: 'node', id: v, state: 'current' },
      ], stats: { pushes: 1 }, note: `Push ${nodeName(g, v)} onto the stack.` };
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
      if (!link) throw new Error('Missing DFS parent.');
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
