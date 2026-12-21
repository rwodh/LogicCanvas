import type { GraphView } from '../graph/graph-view';
import type { AlgorithmModule } from './types';

function roleKey(m: AlgorithmModule, role: 'source' | 'target'): string {
  return m.params.find((p) => p.kind === 'node' && p.role === role)?.key ?? role;
}

/** Apply module defaults and the graph's start/end markers to missing parameters. */
export function resolveParams(
  m: AlgorithmModule, g: GraphView, params: Record<string, unknown>,
): Record<string, unknown> {
  const resolved = { ...m.defaults, ...params };
  const source = roleKey(m, 'source');
  const target = roleKey(m, 'target');
  if (m.requires.source !== 'none' && resolved[source] === undefined && g.graph.start !== undefined) {
    resolved[source] = g.graph.start;
  }
  if (m.requires.target !== 'none' && resolved[target] === undefined && g.graph.end !== undefined) {
    resolved[target] = g.graph.end;
  }
  return resolved;
}

/** Connectivity here means connectivity of the underlying undirected graph. */
function connected(g: GraphView): boolean {
  const parents = new Map(g.graph.nodes.map((n) => [n.id, n.id]));
  const root = (id: string): string | undefined => {
    let current = id;
    while (parents.has(current)) {
      const parent = parents.get(current) as string;
      if (parent === current) {
        let child = id;
        while (child !== current) {
          const next = parents.get(child) as string;
          parents.set(child, current);
          child = next;
        }
        return current;
      }
      current = parent;
    }
    return undefined;
  };
  for (const edge of g.graph.edges) {
    const a = root(edge.from);
    const b = root(edge.to);
    if (a !== undefined && b !== undefined && a !== b) parents.set(a, b);
  }
  const first = g.graph.nodes[0];
  return first === undefined || g.graph.nodes.every((n) => root(n.id) === root(first.id));
}

export function checkRequirements(
  m: AlgorithmModule, g: GraphView, params: Record<string, unknown>,
): string[] {
  const values = resolveParams(m, g, params);
  const req = m.requires;
  const problems: string[] = [];
  if (req.graph === 'directed' && !g.graph.directed) problems.push('A directed graph is required.');
  if (req.graph === 'undirected' && g.graph.directed) problems.push('An undirected graph is required.');
  if (req.weights !== 'ignored' && g.graph.edges.some((edge) => !Number.isFinite(edge.weight))) {
    problems.push('All edge weights must be finite.');
  }
  if (req.weights === 'non-negative' && g.graph.edges.some((edge) => edge.weight < 0)) {
    problems.push('Edge weights must be non-negative.');
  }
  const checkNode = (role: 'source' | 'target', required: boolean): void => {
    const value = values[roleKey(m, role)];
    if (value === undefined && !required) return;
    if (typeof value !== 'string' || !g.nodeIndex.has(value)) {
      problems.push(role === 'source' ? 'A valid source node is required.' : 'A valid target node is required.');
    }
  };
  if (req.source === 'required') checkNode('source', true);
  if (req.target !== 'none') checkNode('target', req.target === 'required');
  if (req.maxNodes !== undefined && g.graph.nodes.length > req.maxNodes) {
    problems.push('At most ' + req.maxNodes + ' nodes are allowed.');
  }
  if (req.connected && !connected(g)) problems.push('A connected graph is required.');
  return problems;
}
