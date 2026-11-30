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
  type Graph,
  type NodeId,
  type OpResult,
  type Vec2,
} from '../../core/graph';
import type { Selection } from '../../render/canvas-renderer';
import { DEFAULT_NAME, type EditorState, type Tool } from '../state';
import type { Store } from '../store';

/**
 * Every graph change made by the UI goes through here, and every one of them calls a pure op from
 * src/core/graph. No DOM in this file, so it is unit-tested in Node.
 */
type S = Store<EditorState>;

/** World coordinates are kept to 0.1 so saved files stay readable. */
export const roundPos = (p: Vec2): Vec2 => ({
  x: Math.round(p.x * 10) / 10,
  y: Math.round(p.y * 10) / 10,
});

function selectionExists(g: Graph, sel: Selection): boolean {
  if (!sel) return true;
  return sel.kind === 'node'
    ? g.nodes.some((n) => n.id === sel.id)
    : g.edges.some((e) => e.id === sel.id);
}

/** Stores a new graph, dropping a selection / pending edge that no longer exists. */
function commit(store: S, graph: Graph, extra: Partial<EditorState> = {}): void {
  const st = store.getState();
  const selection = selectionExists(graph, st.selection) ? st.selection : null;
  const edgeFrom = st.edgeFrom !== null && graph.nodes.some((n) => n.id === st.edgeFrom) ? st.edgeFrom : null;
  store.setState({ graph, selection, edgeFrom, message: null, ...extra });
}

function fail(store: S, text: string): void {
  store.setState({ message: { kind: 'error', text } });
}

function applyOp(store: S, res: OpResult, extra: Partial<EditorState> = {}): boolean {
  if (!res.ok) {
    fail(store, res.error);
    return false;
  }
  commit(store, res.graph, extra);
  return true;
}

export function setTool(store: S, tool: Tool): void {
  store.setState({ tool, edgeFrom: null, cursor: null, message: null });
}

export function select(store: S, selection: Selection): void {
  store.setState({ selection });
}

export function setCursor(store: S, cursor: Vec2 | null): void {
  store.setState({ cursor });
}

export function addNodeAt(store: S, world: Vec2): void {
  const res = addNode(store.getState().graph, roundPos(world));
  if (!res.ok) return fail(store, res.error);
  commit(store, res.graph, { selection: { kind: 'node', id: res.id } });
}

export function moveNodeTo(store: S, id: NodeId, world: Vec2): void {
  const g = store.getState().graph;
  const pos = roundPos(world);
  const node = g.nodes.find((n) => n.id === id);
  if (node && node.pos.x === pos.x && node.pos.y === pos.y) return;
  applyOp(store, moveNode(g, id, pos));
}

/** Add edge tool, one click on a node: first click picks the source, second click creates the edge. */
export function clickNodeWithEdgeTool(store: S, id: NodeId): void {
  const st = store.getState();
  if (st.edgeFrom === null) {
    store.setState({ edgeFrom: id, selection: { kind: 'node', id }, message: null });
    return;
  }
  if (st.edgeFrom === id) {
    store.setState({ edgeFrom: null, cursor: null });
    return;
  }
  const res = addEdge(st.graph, st.edgeFrom, id);
  if (!res.ok) {
    store.setState({ edgeFrom: null, cursor: null, message: { kind: 'error', text: res.error } });
    return;
  }
  commit(store, res.graph, { selection: { kind: 'edge', id: res.id }, edgeFrom: null, cursor: null });
}

export function cancelPendingEdge(store: S): void {
  if (store.getState().edgeFrom !== null) store.setState({ edgeFrom: null, cursor: null });
}

export function deleteTarget(store: S, target: Selection): void {
  if (!target) return;
  const g = store.getState().graph;
  applyOp(store, target.kind === 'node' ? removeNode(g, target.id) : removeEdge(g, target.id));
}

export function deleteSelection(store: S): void {
  deleteTarget(store, store.getState().selection);
}

/** Parses what the user typed into the weight field. null = not a finite number. */
export function parseWeightInput(text: string): number | null {
  const t = text.trim().replace(',', '.');
  if (t === '') return null;
  const n = Number(t);
  return Number.isFinite(n) ? n : null;
}

export function commitWeight(store: S, edgeId: string, text: string): boolean {
  const w = parseWeightInput(text);
  if (w === null) {
    fail(store, 'Weight must be a finite number.');
    return false;
  }
  return applyOp(store, setWeight(store.getState().graph, edgeId, w));
}

export function commitLabel(store: S, nodeId: NodeId, label: string): boolean {
  return applyOp(store, setLabel(store.getState().graph, nodeId, label));
}

/** Sets the marker on the node, or clears it when that node already holds it. */
export function toggleMarker(store: S, which: 'start' | 'end', nodeId: NodeId): void {
  const g = store.getState().graph;
  const clear = g[which] === nodeId;
  applyOp(store, which === 'start' ? setStart(g, clear ? null : nodeId) : setEnd(g, clear ? null : nodeId));
}

/** Converts the graph. The UI asks the user first. Returns setDirected's warnings. */
export function changeDirected(store: S, directed: boolean): string[] {
  const res = setDirected(store.getState().graph, directed);
  commit(store, res.graph);
  return res.warnings;
}

export function renameGraph(store: S, name: string): void {
  const g = store.getState().graph;
  const next = name.trim() === '' ? DEFAULT_NAME : name.trim();
  if (next === g.meta.name) return;
  commit(store, { ...g, meta: { ...g.meta, name: next } });
}

/** Replaces the whole graph (New / Open). The caller sets the viewport. */
export function replaceGraph(store: S, graph: Graph, message: string | null = null): void {
  store.setState({
    graph,
    selection: null,
    edgeFrom: null,
    cursor: null,
    message: message === null ? null : { kind: 'info', text: message },
  });
}

export function newGraph(store: S): void {
  replaceGraph(store, createGraph(DEFAULT_NAME));
}
