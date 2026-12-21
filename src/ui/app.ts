import { serializeGraph, parseGraph, type JsonProblem } from '../io/json';
import { safeFileName } from '../io/file-name';
import { CanvasRenderer } from '../render/canvas-renderer';
import { fitToGraph } from '../render/viewport';
import { changeDirected, newGraph, renameGraph, replaceGraph, setTool } from './editor/actions';
import { attachEditorInput } from './editor/pointer';
import { downloadTextFile, readTextFile } from './file-io';
import { confirmDialog, showDialog } from './panels/dialog';
import { byId } from './panels/dom';
import { mountPlayback } from './panels/playback';
import { mountProperties } from './panels/properties';
import { TOOLS, createEditorStore, type EditorState, type Tool } from './state';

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

const formatProblem = (p: JsonProblem): string =>
  `${p.level === 'error' ? 'Error' : 'Warning'} at ${p.path === '' ? '(whole file)' : p.path}: ${p.message}`;

export function startApp(): void {
  const store = createEditorStore();
  const canvas = byId<HTMLCanvasElement>('canvas');
  const renderer = new CanvasRenderer(canvas);
  let refresh = (): void => {};
  const playback = mountPlayback(store, () => refresh());
  attachEditorInput(canvas, store, () => playback.canEdit());
  mountProperties(store);

  const fitView = (): void => {
    const { width, height } = renderer.size;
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

  // ---------------------------------------------------------------- render
  const nameInput = byId<HTMLInputElement>('graph-name');
  const dirRadios = Array.from(document.querySelectorAll<HTMLInputElement>('input[name="dir"]'));
  const toolButtons = Array.from(document.querySelectorAll<HTMLButtonElement>('#tools button'));
  const statusText = byId('status-text');
  const statusZoom = byId('status-zoom');
  const editorSections = ['editor-tools', 'editor-properties', 'editor-help'].map((id) => byId(id));

  const update = (st: Readonly<EditorState>): void => {
    playback.sync(st);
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

  byId('btn-new').addEventListener('click', async () => {
    if (!(await okToReplace('New graph'))) return;
    playback.exit();
    newGraph(store);
    store.setState({ viewport: fitToGraph([], 0, 0) });
  });

  byId('btn-save').addEventListener('click', () => {
    const g = store.getState().graph;
    const fileName = safeFileName(g.meta.name);
    downloadTextFile(fileName, serializeGraph(g));
    store.setState({ message: { kind: 'info', text: `Saved ${fileName}` } });
  });

  const fileInput = byId<HTMLInputElement>('file-input');
  byId('btn-open').addEventListener('click', () => fileInput.click());
  fileInput.addEventListener('change', async () => {
    const file = fileInput.files?.[0];
    fileInput.value = ''; // lets the same file be picked again
    if (!file) return;
    let text: string;
    try {
      text = await readTextFile(file);
    } catch (err) {
      await showDialog({
        title: 'Could not read the file',
        lines: [err instanceof Error ? err.message : String(err)],
        buttons: [{ label: 'OK', value: 'ok', primary: true }],
      });
      return;
    }
    const result = parseGraph(text);
    const problems = result.problems.map(formatProblem);
    const graph = result.graph;
    if (!graph) {
      await showDialog({
        title: `Could not open ${file.name}`,
        lines: [`${problems.length} problem${problems.length === 1 ? '' : 's'} found. Nothing was loaded.`],
        items: problems,
        buttons: [{ label: 'OK', value: 'ok', primary: true }],
      });
      return;
    }
    const hasNodes = store.getState().graph.nodes.length > 0;
    if (hasNodes || problems.length > 0) {
      const lines: string[] = [];
      if (problems.length > 0) lines.push('The file loads, with these warnings:');
      if (hasNodes) lines.push('The current graph has unsaved changes that will be lost. Use Save first if you want to keep it.');
      const ok = await confirmDialog(`Open ${file.name}?`, lines, 'Open', problems);
      if (!ok) return;
    }
    playback.exit();
    replaceGraph(store, graph, `Opened ${file.name}`);
    fitView();
  });

  const dirChange = async (wantDirected: boolean): Promise<void> => {
    const g = store.getState().graph;
    if (g.directed === wantDirected) return;
    if (g.edges.length > 0) {
      const ok = await confirmDialog(
        wantDirected ? 'Convert to a directed graph?' : 'Convert to an undirected graph?',
        wantDirected
          ? ['Each edge will be replaced by two directed edges, one in each direction, with the same weight.']
          : [
              'Pairs of opposite edges with the same weight are merged into one edge.',
              'Any other edge is kept as an undirected edge, and you will see a warning for it.',
            ],
        'Convert',
      );
      if (!ok) {
        update(store.getState()); // put the radio buttons back
        return;
      }
    }
    const warnings = changeDirected(store, wantDirected);
    if (warnings.length > 0) {
      await showDialog({
        title: 'Converted, with warnings',
        items: warnings,
        buttons: [{ label: 'OK', value: 'ok', primary: true }],
      });
    }
  };
  for (const r of dirRadios) {
    r.addEventListener('change', () => void dirChange(r.value === 'directed'));
  }

  fitView();
}
