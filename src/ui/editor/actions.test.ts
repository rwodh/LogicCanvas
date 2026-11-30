import { describe, expect, it } from 'vitest';
import { createGraph } from '../../core/graph';
import { parseGraph, serializeGraph } from '../../io/json';
import { createEditorStore } from '../state';
import {
  addNodeAt,
  cancelPendingEdge,
  changeDirected,
  clickNodeWithEdgeTool,
  commitLabel,
  commitWeight,
  deleteSelection,
  deleteTarget,
  moveNodeTo,
  newGraph,
  parseWeightInput,
  renameGraph,
  replaceGraph,
  roundPos,
  select,
  setTool,
  toggleMarker,
} from './actions';

/** Store with n1 (0,0), n2 (30,40), n3 (100,0); no edges yet. */
function three() {
  const store = createEditorStore();
  addNodeAt(store, { x: 0, y: 0 });
  addNodeAt(store, { x: 30, y: 40 });
  addNodeAt(store, { x: 100, y: 0 });
  return store;
}

describe('adding and moving nodes', () => {
  it('addNodeAt creates a node, selects it, and rounds the position to 0.1', () => {
    const store = createEditorStore();
    addNodeAt(store, { x: 10.04, y: 20.06 });
    const st = store.getState();
    expect(st.graph.nodes).toEqual([{ id: 'n1', label: 'n1', pos: { x: 10, y: 20.1 } }]);
    expect(st.selection).toEqual({ kind: 'node', id: 'n1' });
  });

  it('moveNodeTo moves the node and leaves the original graph object untouched', () => {
    const store = three();
    const before = store.getState().graph;
    moveNodeTo(store, 'n2', { x: 5, y: 6 });
    expect(store.getState().graph.nodes[1]?.pos).toEqual({ x: 5, y: 6 });
    expect(before.nodes[1]?.pos).toEqual({ x: 30, y: 40 });
  });

  it('moveNodeTo to the same spot does not replace the graph', () => {
    const store = three();
    const before = store.getState().graph;
    moveNodeTo(store, 'n2', { x: 30, y: 40 });
    expect(store.getState().graph).toBe(before);
  });

  it('moving an unknown node reports an error and changes nothing', () => {
    const store = three();
    const before = store.getState().graph;
    moveNodeTo(store, 'zzz', { x: 1, y: 1 });
    expect(store.getState().graph).toBe(before);
    expect(store.getState().message?.kind).toBe('error');
  });

  it('roundPos keeps one decimal', () => {
    expect(roundPos({ x: 1.26, y: -3.04 })).toEqual({ x: 1.3, y: -3 });
  });
});

describe('Add edge tool', () => {
  it('first click picks the source, second click creates the edge with the rounded length', () => {
    const store = three();
    setTool(store, 'edge');
    clickNodeWithEdgeTool(store, 'n1');
    expect(store.getState().edgeFrom).toBe('n1');
    expect(store.getState().graph.edges).toHaveLength(0);
    clickNodeWithEdgeTool(store, 'n2');
    const st = store.getState();
    expect(st.graph.edges).toEqual([{ id: 'e1', from: 'n1', to: 'n2', weight: 50 }]);
    expect(st.selection).toEqual({ kind: 'edge', id: 'e1' });
    expect(st.edgeFrom).toBeNull();
  });

  it('clicking the same node again cancels without creating a self-loop', () => {
    const store = three();
    clickNodeWithEdgeTool(store, 'n1');
    clickNodeWithEdgeTool(store, 'n1');
    expect(store.getState().edgeFrom).toBeNull();
    expect(store.getState().graph.edges).toHaveLength(0);
    expect(store.getState().message).toBeNull();
  });

  it('cancelPendingEdge and a tool change both clear the pending edge', () => {
    const store = three();
    clickNodeWithEdgeTool(store, 'n1');
    cancelPendingEdge(store);
    expect(store.getState().edgeFrom).toBeNull();
    clickNodeWithEdgeTool(store, 'n1');
    setTool(store, 'select');
    expect(store.getState().edgeFrom).toBeNull();
  });

  it('allows parallel edges', () => {
    const store = three();
    clickNodeWithEdgeTool(store, 'n1');
    clickNodeWithEdgeTool(store, 'n2');
    clickNodeWithEdgeTool(store, 'n1');
    clickNodeWithEdgeTool(store, 'n2');
    expect(store.getState().graph.edges.map((e) => e.id)).toEqual(['e1', 'e2']);
  });

  it('a missing source node is reported and the pending edge is cleared', () => {
    const store = three();
    store.setState({ edgeFrom: 'ghost' });
    clickNodeWithEdgeTool(store, 'n1');
    expect(store.getState().message?.kind).toBe('error');
    expect(store.getState().edgeFrom).toBeNull();
    expect(store.getState().graph.edges).toHaveLength(0);
  });
});

describe('deleting', () => {
  function withEdges() {
    const store = three();
    clickNodeWithEdgeTool(store, 'n1');
    clickNodeWithEdgeTool(store, 'n2');
    clickNodeWithEdgeTool(store, 'n2');
    clickNodeWithEdgeTool(store, 'n3');
    return store;
  }

  it('deleting a node removes its edges, markers and selection', () => {
    const store = withEdges();
    toggleMarker(store, 'start', 'n2');
    toggleMarker(store, 'end', 'n3');
    select(store, { kind: 'node', id: 'n2' });
    deleteSelection(store);
    const st = store.getState();
    expect(st.graph.nodes.map((n) => n.id)).toEqual(['n1', 'n3']);
    expect(st.graph.edges).toHaveLength(0);
    expect(st.graph.start).toBeUndefined();
    expect(st.graph.end).toBe('n3');
    expect(st.selection).toBeNull();
  });

  it('deleting an edge keeps the nodes', () => {
    const store = withEdges();
    deleteTarget(store, { kind: 'edge', id: 'e1' });
    expect(store.getState().graph.edges.map((e) => e.id)).toEqual(['e2']);
    expect(store.getState().graph.nodes).toHaveLength(3);
  });

  it('deleting something that is not selected keeps the selection', () => {
    const store = withEdges();
    select(store, { kind: 'node', id: 'n3' });
    deleteTarget(store, { kind: 'edge', id: 'e1' });
    expect(store.getState().selection).toEqual({ kind: 'node', id: 'n3' });
  });

  it('deleting the pending edge source clears the pending edge', () => {
    const store = three();
    clickNodeWithEdgeTool(store, 'n1');
    deleteTarget(store, { kind: 'node', id: 'n1' });
    expect(store.getState().edgeFrom).toBeNull();
  });

  it('deleteSelection with no selection does nothing', () => {
    const store = three();
    select(store, null);
    const before = store.getState().graph;
    deleteSelection(store);
    expect(store.getState().graph).toBe(before);
  });
});

describe('editing the selection', () => {
  it('parseWeightInput accepts numbers and rejects junk', () => {
    expect(parseWeightInput(' 12 ')).toBe(12);
    expect(parseWeightInput('2,5')).toBe(2.5);
    expect(parseWeightInput('-3')).toBe(-3);
    expect(parseWeightInput('0')).toBe(0);
    for (const bad of ['', '  ', 'abc', 'Infinity', 'NaN', '1e999']) expect(parseWeightInput(bad)).toBeNull();
  });

  it('commitWeight sets the weight; bad input leaves it and reports an error', () => {
    const store = three();
    clickNodeWithEdgeTool(store, 'n1');
    clickNodeWithEdgeTool(store, 'n2');
    expect(commitWeight(store, 'e1', '7.5')).toBe(true);
    expect(store.getState().graph.edges[0]?.weight).toBe(7.5);
    expect(commitWeight(store, 'e1', 'x')).toBe(false);
    expect(store.getState().graph.edges[0]?.weight).toBe(7.5);
    expect(store.getState().message?.kind).toBe('error');
  });

  it('commitLabel sets the label (empty is allowed)', () => {
    const store = three();
    expect(commitLabel(store, 'n1', 'Gate')).toBe(true);
    expect(store.getState().graph.nodes[0]?.label).toBe('Gate');
    expect(commitLabel(store, 'n1', '')).toBe(true);
    expect(store.getState().graph.nodes[0]?.label).toBe('');
    expect(commitLabel(store, 'ghost', 'x')).toBe(false);
  });

  it('toggleMarker sets, moves and clears start and end', () => {
    const store = three();
    toggleMarker(store, 'start', 'n1');
    expect(store.getState().graph.start).toBe('n1');
    toggleMarker(store, 'start', 'n2');
    expect(store.getState().graph.start).toBe('n2');
    toggleMarker(store, 'start', 'n2');
    expect(store.getState().graph.start).toBeUndefined();
    toggleMarker(store, 'end', 'n3');
    expect(store.getState().graph.end).toBe('n3');
  });

  it('renameGraph trims and falls back to Untitled for an empty name', () => {
    const store = createEditorStore();
    renameGraph(store, '  campus  ');
    expect(store.getState().graph.meta.name).toBe('campus');
    renameGraph(store, '   ');
    expect(store.getState().graph.meta.name).toBe('Untitled');
  });
});

describe('direction switch', () => {
  it('doubles edges going directed and returns no warnings', () => {
    const store = three();
    clickNodeWithEdgeTool(store, 'n1');
    clickNodeWithEdgeTool(store, 'n2');
    expect(changeDirected(store, true)).toEqual([]);
    const g = store.getState().graph;
    expect(g.directed).toBe(true);
    expect(g.edges.map((e) => `${e.id}:${e.from}>${e.to}`)).toEqual(['e1:n1>n2', 'e2:n2>n1']);
  });

  it('returns the setDirected warnings going undirected, and drops a merged selected edge', () => {
    const store = three();
    clickNodeWithEdgeTool(store, 'n1');
    clickNodeWithEdgeTool(store, 'n2');
    changeDirected(store, true);
    commitWeight(store, 'e2', '99'); // reverse edge now differs
    clickNodeWithEdgeTool(store, 'n2');
    clickNodeWithEdgeTool(store, 'n3'); // e3 has no reverse
    const warnings = changeDirected(store, false);
    expect(warnings).toHaveLength(2);
    expect(warnings.join(' ')).toContain('different weight');
    expect(warnings.join(' ')).toContain('no reverse');
    expect(store.getState().graph.directed).toBe(false);
  });

  it('merging equal reverse pairs removes the second edge from the selection', () => {
    const store = three();
    clickNodeWithEdgeTool(store, 'n1');
    clickNodeWithEdgeTool(store, 'n2');
    changeDirected(store, true);
    select(store, { kind: 'edge', id: 'e2' });
    expect(changeDirected(store, false)).toEqual([]);
    expect(store.getState().graph.edges.map((e) => e.id)).toEqual(['e1']);
    expect(store.getState().selection).toBeNull();
  });
});

describe('new and open', () => {
  it('newGraph resets graph, selection and pending edge', () => {
    const store = three();
    clickNodeWithEdgeTool(store, 'n1');
    newGraph(store);
    const st = store.getState();
    expect(st.graph.nodes).toHaveLength(0);
    expect(st.graph.meta.name).toBe('Untitled');
    expect(st.selection).toBeNull();
    expect(st.edgeFrom).toBeNull();
  });

  it('replaceGraph loads a parsed graph and shows a message', () => {
    const store = three();
    const g = createGraph('other');
    replaceGraph(store, g, 'Opened other.json');
    expect(store.getState().graph).toBe(g);
    expect(store.getState().message).toEqual({ kind: 'info', text: 'Opened other.json' });
  });

  it('save then open gives back the same graph (editor round trip)', () => {
    const store = three();
    clickNodeWithEdgeTool(store, 'n1');
    clickNodeWithEdgeTool(store, 'n3');
    toggleMarker(store, 'start', 'n1');
    commitLabel(store, 'n3', 'Library');
    const text = serializeGraph(store.getState().graph);
    const res = parseGraph(text);
    expect(res.problems).toEqual([]);
    expect(res.graph).toEqual(store.getState().graph);
    expect(serializeGraph(res.graph!)).toBe(text);
  });

  it('opening a file with a self-loop still works with the editor actions', () => {
    const text = JSON.stringify({
      format: 'map-navigator-graph',
      version: 1,
      directed: false,
      coordSpace: { kind: 'canvas' },
      meta: { name: 'loop', source: 'editor' },
      nodes: [{ id: 'A', label: 'A', pos: { x: 0, y: 0 } }],
      edges: [{ id: 'e1', from: 'A', to: 'A', weight: 2 }],
    });
    const res = parseGraph(text);
    expect(res.graph).toBeDefined();
    const store = createEditorStore(res.graph);
    expect(commitWeight(store, 'e1', '3')).toBe(true);
    expect(changeDirected(store, true)).toEqual([]);
    expect(store.getState().graph.edges).toHaveLength(1); // a loop gets no reverse edge
  });
});
