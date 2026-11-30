import { defaultEdgeWeight } from './geometry';
import { maxNumericSuffix, nextEdgeId, nextNodeId } from './ids';
import type { EdgeId, Graph, GraphEdge, GraphSource, NodeId, Vec2 } from './types';

/**
 * Pure graph operations. Every operation returns a NEW graph and never mutates its input.
 * Operations that can be refused return { ok: false, error } instead of throwing.
 */
export type OpResult = { ok: true; graph: Graph } | { ok: false; error: string };
export type AddNodeResult = { ok: true; graph: Graph; id: NodeId } | { ok: false; error: string };
export type AddEdgeResult = { ok: true; graph: Graph; id: EdgeId } | { ok: false; error: string };

const fail = (error: string): { ok: false; error: string } => ({ ok: false, error });
const isFinitePos = (p: Vec2): boolean => Number.isFinite(p.x) && Number.isFinite(p.y);

export function createGraph(
  name: string,
  opts: { directed?: boolean; source?: GraphSource } = {},
): Graph {
  return {
    directed: opts.directed ?? false,
    coordSpace: { kind: 'canvas' },
    nodes: [],
    edges: [],
    meta: { name, source: opts.source ?? 'editor' },
  };
}

function hasNode(g: Graph, id: NodeId): boolean {
  return g.nodes.some((n) => n.id === id);
}

export function addNode(g: Graph, pos: Vec2, label?: string): AddNodeResult {
  if (!isFinitePos(pos)) return fail('Node position must be finite numbers.');
  const id = nextNodeId(g);
  const node = { id, label: label ?? id, pos: { x: pos.x, y: pos.y } };
  return { ok: true, id, graph: { ...g, nodes: [...g.nodes, node] } };
}

export function moveNode(g: Graph, id: NodeId, pos: Vec2): OpResult {
  if (!isFinitePos(pos)) return fail('Node position must be finite numbers.');
  if (!hasNode(g, id)) return fail(`Unknown node "${id}".`);
  const nodes = g.nodes.map((n) => (n.id === id ? { ...n, pos: { x: pos.x, y: pos.y } } : n));
  return { ok: true, graph: { ...g, nodes } };
}

/** Removes the node, every edge touching it, and start/end markers pointing at it. */
export function removeNode(g: Graph, id: NodeId): OpResult {
  if (!hasNode(g, id)) return fail(`Unknown node "${id}".`);
  const { start, end, ...rest } = g;
  const next: Graph = {
    ...rest,
    nodes: g.nodes.filter((n) => n.id !== id),
    edges: g.edges.filter((e) => e.from !== id && e.to !== id),
  };
  if (start !== undefined && start !== id) next.start = start;
  if (end !== undefined && end !== id) next.end = end;
  return { ok: true, graph: next };
}

/** Self-loops are refused (DESIGN §4.4). Parallel edges are allowed. Default weight = rounded length. */
export function addEdge(g: Graph, from: NodeId, to: NodeId, weight?: number): AddEdgeResult {
  const a = g.nodes.find((n) => n.id === from);
  const b = g.nodes.find((n) => n.id === to);
  if (!a) return fail(`Unknown node "${from}".`);
  if (!b) return fail(`Unknown node "${to}".`);
  if (from === to) return fail('Self-loops cannot be created in the editor.');
  const w = weight ?? defaultEdgeWeight(a.pos, b.pos);
  if (!Number.isFinite(w)) return fail('Edge weight must be a finite number.');
  const id = nextEdgeId(g);
  return { ok: true, id, graph: { ...g, edges: [...g.edges, { id, from, to, weight: w }] } };
}

export function removeEdge(g: Graph, id: EdgeId): OpResult {
  if (!g.edges.some((e) => e.id === id)) return fail(`Unknown edge "${id}".`);
  return { ok: true, graph: { ...g, edges: g.edges.filter((e) => e.id !== id) } };
}

export function setWeight(g: Graph, id: EdgeId, weight: number): OpResult {
  if (!Number.isFinite(weight)) return fail('Edge weight must be a finite number.');
  if (!g.edges.some((e) => e.id === id)) return fail(`Unknown edge "${id}".`);
  return {
    ok: true,
    graph: { ...g, edges: g.edges.map((e) => (e.id === id ? { ...e, weight } : e)) },
  };
}

export function setLabel(g: Graph, id: NodeId, label: string): OpResult {
  if (!hasNode(g, id)) return fail(`Unknown node "${id}".`);
  return {
    ok: true,
    graph: { ...g, nodes: g.nodes.map((n) => (n.id === id ? { ...n, label } : n)) },
  };
}

function setMarker(g: Graph, key: 'start' | 'end', id: NodeId | null): OpResult {
  if (id !== null && !hasNode(g, id)) return fail(`Unknown node "${id}".`);
  const next: Graph = { ...g };
  delete next[key];
  if (id !== null) next[key] = id;
  return { ok: true, graph: next };
}

export const setStart = (g: Graph, id: NodeId | null): OpResult => setMarker(g, 'start', id);
export const setEnd = (g: Graph, id: NodeId | null): OpResult => setMarker(g, 'end', id);

export interface DirectionResult {
  graph: Graph;
  warnings: string[];
}

/**
 * Switches between undirected and directed (DESIGN §4.4); the editor asks the user first.
 * Undirected → directed: each original edge keeps its id as from→to; its reverse gets the next free
 * e<k> id and sits directly after the original in edges[]. Self-loops get no reverse.
 * Directed → undirected: each reverse pair of equal weight is merged (the earlier edge survives);
 * every other edge is kept as is and reported in warnings.
 */
export function setDirected(g: Graph, directed: boolean): DirectionResult {
  if (g.directed === directed) return { graph: g, warnings: [] };
  if (directed) {
    let counter = maxNumericSuffix('e', g.edges.map((e) => e.id));
    const edges: GraphEdge[] = [];
    for (const e of g.edges) {
      edges.push(e);
      if (e.from === e.to) continue;
      const rev: GraphEdge = { id: `e${++counter}`, from: e.to, to: e.from, weight: e.weight };
      if (e.tags) rev.tags = { ...e.tags };
      edges.push(rev);
    }
    return { graph: { ...g, directed: true, edges }, warnings: [] };
  }

  const consumed = new Set<number>(); // merged away
  const covered = new Set<number>(); // kept, already named in a warning
  const edges: GraphEdge[] = [];
  const warnings: string[] = [];
  g.edges.forEach((e, i) => {
    if (consumed.has(i)) return;
    edges.push(e);
    if (e.from === e.to || covered.has(i)) return;
    let sameWeight = -1;
    let otherWeight = -1;
    for (let j = i + 1; j < g.edges.length; j++) {
      const r = g.edges[j];
      if (!r || consumed.has(j) || r.from !== e.to || r.to !== e.from) continue;
      if (r.weight === e.weight) {
        sameWeight = j;
        break;
      }
      if (otherWeight < 0) otherWeight = j;
    }
    if (sameWeight >= 0) consumed.add(sameWeight);
    else if (otherWeight >= 0) {
      covered.add(otherWeight);
      warnings.push(
        `Edge ${e.id} (${e.from}→${e.to}, weight ${e.weight}) has a reverse edge with a different weight; both kept as separate undirected edges.`,
      );
    } else {
      warnings.push(`Edge ${e.id} (${e.from}→${e.to}) has no reverse edge; kept as an undirected edge.`);
    }
  });
  return { graph: { ...g, directed: false, edges }, warnings };
}
