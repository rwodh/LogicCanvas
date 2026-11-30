import type { EdgeId, Graph, GraphEdge, GraphNode, NodeId } from './types';

export interface Incidence {
  edge: GraphEdge;
  other: NodeId;
}

export interface GraphView {
  readonly graph: Readonly<Graph>;
  readonly nodeIndex: ReadonlyMap<NodeId, number>;
  node(id: NodeId): GraphNode;
  edge(id: EdgeId): GraphEdge;
  /** Undirected: every incident edge. Directed: edges with from === u. Always in edges[] order. */
  out(u: NodeId): readonly Incidence[];
  /** Directed: edges with to === u. Undirected: same as out(u). */
  in(u: NodeId): readonly Incidence[];
}

const NONE: readonly Incidence[] = [];

/** Builds the indexed read-only view. Edges whose endpoints are missing are left out of adjacency. */
export function createGraphView(graph: Readonly<Graph>): GraphView {
  const nodeIndex = new Map<NodeId, number>();
  graph.nodes.forEach((n, i) => nodeIndex.set(n.id, i));
  const edgeById = new Map<EdgeId, GraphEdge>();
  for (const e of graph.edges) edgeById.set(e.id, e);

  const outMap = new Map<NodeId, Incidence[]>();
  const inMap = new Map<NodeId, Incidence[]>();
  const push = (m: Map<NodeId, Incidence[]>, u: NodeId, inc: Incidence): void => {
    const list = m.get(u);
    if (list) list.push(inc);
    else m.set(u, [inc]);
  };

  for (const edge of graph.edges) {
    if (!nodeIndex.has(edge.from) || !nodeIndex.has(edge.to)) continue;
    if (graph.directed) {
      push(outMap, edge.from, { edge, other: edge.to });
      push(inMap, edge.to, { edge, other: edge.from });
    } else {
      push(outMap, edge.from, { edge, other: edge.to });
      if (edge.to !== edge.from) push(outMap, edge.to, { edge, other: edge.from });
    }
  }

  return {
    graph,
    nodeIndex,
    node(id) {
      const i = nodeIndex.get(id);
      const n = i === undefined ? undefined : graph.nodes[i];
      if (!n) throw new Error(`Unknown node id "${id}"`);
      return n;
    },
    edge(id) {
      const e = edgeById.get(id);
      if (!e) throw new Error(`Unknown edge id "${id}"`);
      return e;
    },
    out: (u) => outMap.get(u) ?? NONE,
    in: (u) => (graph.directed ? (inMap.get(u) ?? NONE) : (outMap.get(u) ?? NONE)),
  };
}
