import type { Graph } from '../../core/graph';
import { formatWeight } from '../../render/edge-geometry';
import { commitLabel, commitWeight, toggleMarker } from '../editor/actions';
import type { EditorState } from '../state';
import type { Store } from '../store';
import { byId } from './dom';

/** Side panel for the current selection: node label and start/end, edge weight. */
export function mountProperties(store: Store<EditorState>): void {
  const empty = byId('props-empty');
  const nodeBox = byId('props-node');
  const edgeBox = byId('props-edge');
  const nodeSummary = byId('node-summary');
  const edgeSummary = byId('edge-summary');
  const labelInput = byId<HTMLInputElement>('node-label');
  const weightInput = byId<HTMLInputElement>('edge-weight');
  const startBtn = byId<HTMLButtonElement>('btn-start');
  const endBtn = byId<HTMLButtonElement>('btn-end');

  const nameOf = (g: Graph, id: string): string => {
    const n = g.nodes.find((x) => x.id === id);
    return n ? (n.label === '' ? n.id : n.label) : id;
  };

  const render = (st: Readonly<EditorState>): void => {
    const sel = st.selection;
    const g = st.graph;
    const node = sel?.kind === 'node' ? g.nodes.find((n) => n.id === sel.id) : undefined;
    const edge = sel?.kind === 'edge' ? g.edges.find((e) => e.id === sel.id) : undefined;
    empty.hidden = Boolean(node || edge);
    nodeBox.hidden = !node;
    edgeBox.hidden = !edge;
    if (node) {
      nodeSummary.textContent = `Node ${node.id} at (${node.pos.x}, ${node.pos.y})`;
      if (document.activeElement !== labelInput) labelInput.value = node.label;
      startBtn.lastChild!.textContent = g.start === node.id ? ' Clear start' : ' Set start';
      endBtn.lastChild!.textContent = g.end === node.id ? ' Clear end' : ' Set end';
    }
    if (edge) {
      const arrow = g.directed ? '→' : '—';
      edgeSummary.textContent = `Edge ${edge.id}: ${nameOf(g, edge.from)} ${arrow} ${nameOf(g, edge.to)}`;
      if (document.activeElement !== weightInput) weightInput.value = formatWeight(edge.weight);
    }
  };

  labelInput.addEventListener('change', () => {
    const sel = store.getState().selection;
    if (sel?.kind === 'node') commitLabel(store, sel.id, labelInput.value);
  });
  weightInput.addEventListener('change', () => {
    const sel = store.getState().selection;
    if (sel?.kind !== 'edge') return;
    commitWeight(store, sel.id, weightInput.value);
    // On a rejected value, put the real weight back.
    const e = store.getState().graph.edges.find((x) => x.id === sel.id);
    if (e) weightInput.value = formatWeight(e.weight);
  });
  for (const input of [labelInput, weightInput]) {
    input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') input.blur();
      if (e.key === 'Escape') {
        render(store.getState());
        input.blur();
      }
    });
  }
  startBtn.addEventListener('click', () => {
    const sel = store.getState().selection;
    if (sel?.kind === 'node') toggleMarker(store, 'start', sel.id);
  });
  endBtn.addEventListener('click', () => {
    const sel = store.getState().selection;
    if (sel?.kind === 'node') toggleMarker(store, 'end', sel.id);
  });

  store.subscribe(render);
  render(store.getState());
}
