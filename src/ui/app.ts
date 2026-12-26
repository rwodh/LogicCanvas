import type { Graph } from '../core/graph';
import { CanvasRenderer } from '../render/canvas-renderer';
import { fitToGraph } from '../render/viewport';
import { renameGraph, setTool } from './editor/actions';
import { attachEditorInput } from './editor/pointer';
import { downloadTextFile, readTextFile } from './file-io';
import { confirmDialog, showDialog } from './panels/dialog';
import { byId } from './panels/dom';
import { mountPlayback } from './panels/playback';
import { mountProperties } from './panels/properties';
import { TOOLS, createEditorStore, type EditorState, type Tool } from './state';
import { createPlaybackViewFlow, directionChangeFlow, importGraphFlow, newGraphFlow, openGraphFlow, saveGraphFlow } from './app-flows';

const HINTS: Record<Tool, string> = {
  select: 'Select / Move: click to select, drag a node to move it, drag empty space to pan.',
  node: 'Add node: click empty space to place a node.',
  edge: 'Add edge: click a node, then click a second node. Esc cancels.',
  delete: 'Delete: click a node (its edges go too) or an edge.',
};
const CURSORS: Record<Tool, string> = {
  select: 'default',
  node: 'crosshair',
  edge: 'crosshair',
  delete: 'pointer',
};

export { importSelectedV1 } from './app-flows';

export function startApp(): void {
  const store = createEditorStore();
  const canvas = byId<HTMLCanvasElement>('canvas');
  const renderer = new CanvasRenderer(canvas);
  let refresh = (): void => {};
  const playback = mountPlayback(store, () => refresh());
  const playbackView = createPlaybackViewFlow({
    getGraph: () => store.getState().graph,
    getViewport: () => store.getState().viewport,
    setViewport: (viewport) => store.setState({ viewport }),
    canvasSize: () => ({ width: canvas.clientWidth, height: canvas.clientHeight }),
    scheduleFrame: (callback) => { requestAnimationFrame(callback); },
    isPlaying: () => playback.visual() !== null,
  });
  attachEditorInput(canvas, store, () => playback.canEdit());
  mountProperties(store);

  const fitView = (): void => {
    const width = canvas.clientWidth;
    const height = canvas.clientHeight;
    store.setState({ viewport: fitToGraph(store.getState().graph.nodes, width, height) });
  };

  /** True when it is fine to throw away the current graph (empty, or the user agrees). */
  const okToReplace = async (action: string): Promise<boolean> => {
    if (store.getState().graph.nodes.length === 0) return true;
    return confirmDialog(
      `${action}?`,
      ['The current graph has unsaved changes that will be lost. Use Save first if you want to keep it.'],
      action,
    );
  };

  const flowPorts = {
    confirmReplace: okToReplace,
    confirmOpen: (title: string, confirmLabel: string, lines: string[], problems: string[]) =>
      confirmDialog(title, lines, confirmLabel, problems),
    report: async (title: string, lines: string[], items?: string[]) => {
      await showDialog({ title, lines, ...(items ? { items } : {}),
        buttons: [{ label: 'OK', value: 'ok', primary: true }] });
    },
    readFile: readTextFile,
    download: downloadTextFile,
    exitPlayback: () => playback.exit(),
    fitGraph: (_graph: Graph) => fitView(),
    fitEmpty: () => store.setState({ viewport: fitToGraph([], 0, 0) }),
  };

  // ---------------------------------------------------------------- render
  const nameInput = byId<HTMLInputElement>('graph-name');
  const dirRadios = Array.from(document.querySelectorAll<HTMLInputElement>('input[name="dir"]'));
  const toolButtons = Array.from(document.querySelectorAll<HTMLButtonElement>('#tools button'));
  const statusText = byId('status-text');
  const statusZoom = byId('status-zoom');
  const editorSections = ['editor-tools', 'editor-properties', 'editor-help'].map((id) => byId(id));

  const update = (st: Readonly<EditorState>): void => {
    playback.sync(st);
    const playing = playback.visual() !== null;
    playbackView(playing);
    const editing = playback.canEdit();
    renderer.setInput({
      graph: st.graph,
      viewport: st.viewport,
      selection: editing ? st.selection : null,
      edgeFrom: editing ? st.edgeFrom : null,
      cursor: editing ? st.cursor : null,
      visual: playback.visual(),
    });
    canvas.style.cursor = editing ? CURSORS[st.tool] : 'grab';
    canvas.setAttribute('aria-label', editing ? 'Graph editor canvas' : 'Algorithm playback canvas');
    nameInput.disabled = !editing;
    for (const section of editorSections) section.hidden = !editing;
    if (document.activeElement !== nameInput) nameInput.value = st.graph.meta.name;
    for (const r of dirRadios) {
      r.checked = (r.value === 'directed') === st.graph.directed;
      r.disabled = !editing;
    }
    for (const b of toolButtons) b.setAttribute('aria-pressed', String(b.dataset.tool === st.tool));
    statusText.textContent = !editing ? 'Playback: drag to pan, scroll to zoom. Back to edit to change the graph.'
      : st.message ? st.message.text : HINTS[st.tool];
    statusText.className = editing && st.message?.kind === 'error' ? 'error' : '';
    const g = st.graph;
    statusZoom.textContent = `${g.nodes.length} nodes, ${g.edges.length} edges · zoom ${Math.round(st.viewport.zoom * 100)}%`;
  };
  refresh = () => update(store.getState());
  store.subscribe(update);
  update(store.getState());

  // ---------------------------------------------------------------- tools
  for (const b of toolButtons) {
    b.addEventListener('click', () => {
      const tool = TOOLS.find((t) => t === b.dataset.tool);
      if (tool) setTool(store, tool);
    });
  }

  // ---------------------------------------------------------------- header
  nameInput.addEventListener('change', () => renameGraph(store, nameInput.value));
  nameInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') nameInput.blur();
  });

  byId('btn-new').addEventListener('click', () => { void newGraphFlow(store, flowPorts); });

  byId('btn-save').addEventListener('click', () => {
    saveGraphFlow(store, flowPorts);
  });

  const fileInput = byId<HTMLInputElement>('file-input');
  byId('btn-open').addEventListener('click', () => fileInput.click());
  fileInput.addEventListener('change', async () => {
    const file = fileInput.files?.[0];
    fileInput.value = ''; // lets the same file be picked again
    await openGraphFlow(store, file ?? null, flowPorts);
  });

  const v1Input = byId<HTMLInputElement>('v1-file-input');
  byId('btn-import-v1').addEventListener('click', () => v1Input.click());
  v1Input.addEventListener('change', () => {
    const files = Array.from(v1Input.files ?? []);
    v1Input.value = ''; // permits selecting the same files again
    void importGraphFlow(files, store, flowPorts);
  });

  const dirChange = (wantDirected: boolean): Promise<void> => directionChangeFlow(store, wantDirected, {
    report: flowPorts.report,
    confirmDirection: (title, lines) => confirmDialog(title, lines, 'Convert'),
    restoreDirectionControl: () => update(store.getState()),
  });
  for (const r of dirRadios) {
    r.addEventListener('change', () => void dirChange(r.value === 'directed'));
  }

  fitView();
}
