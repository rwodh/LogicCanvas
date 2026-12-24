import { serializeGraph, parseGraph, type JsonProblem } from '../io/json';
import { safeFileName } from '../io/file-name';
import { importV1 } from '../io/v1-import';
import type { Graph } from '../core/graph';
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
import { selectV1Files } from './v1-file-selection';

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

type V1InputFile = Pick<File, 'name' | 'text'>;

interface V1ImportActions {
  report(title: string, lines: string[], items?: string[]): Promise<void>;
  confirm(fileName: string, messages: string[]): Promise<boolean>;
  load(graph: Graph, fileName: string): void;
}

/** Only load after selection, reading, parsing and any confirmation have succeeded. */
export async function importSelectedV1(files: readonly V1InputFile[], actions: V1ImportActions): Promise<void> {
  if (files.length === 0) return; // A cancelled picker leaves the app untouched.
  const selection = selectV1Files(files);
  if (!selection.ok) {
    await actions.report('Could not import v1 files', ['Nothing was loaded.'], selection.errors);
    return;
  }
  const { map, nodes } = selection;
  let mapText: string;
  let nodesText: string | undefined;
  let reading = map.name;
  try {
    mapText = await map.text();
    if (nodes) {
      reading = nodes.name;
      nodesText = await nodes.text();
    }
  } catch (error) {
    await actions.report(`Could not read ${reading}`, [error instanceof Error ? error.message : String(error)]);
    return;
  }
  const result = importV1(mapText, nodesText, map.name.slice(0, -4) || 'Untitled');
  const messages = [
    ...selection.warnings.map((warning) => `Warning: ${warning}`),
    ...result.problems.map((problem) => {
      const file = problem.file === 'map' ? map.name : nodes?.name ?? '.nodes (not selected)';
      const level = problem.level[0]!.toUpperCase() + problem.level.slice(1);
      return `${level} at ${file}, line ${problem.line}: ${problem.message}`;
    }),
  ];
  if (!result.graph) {
    await actions.report('Could not import v1 files', ['Nothing was loaded.'], messages);
    return;
  }
  if (!(await actions.confirm(map.name, messages))) return;
  actions.load(result.graph, map.name);
}

export function startApp(): void {
  const store = createEditorStore();
  const canvas = byId<HTMLCanvasElement>('canvas');
  const renderer = new CanvasRenderer(canvas);
  let refresh = (): void => {};
  const playback = mountPlayback(store, () => refresh());
  attachEditorInput(canvas, store, () => playback.canEdit());
  mountProperties(store);
  let wasPlaying = false;
  let editViewport: Readonly<EditorState['viewport']> | null = null;
  let editGraph: Graph | null = null;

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
    if (playing && !wasPlaying) {
      editViewport = st.viewport;
      editGraph = st.graph;
      requestAnimationFrame(() => {
        if (playback.visual() !== null) fitView();
      });
    } else if (!playing && wasPlaying && editViewport !== null) {
      const restore = editViewport;
      const restoreGraph = editGraph;
      editViewport = null;
      editGraph = null;
      wasPlaying = false;
      requestAnimationFrame(() => {
        if (playback.visual() === null && store.getState().graph === restoreGraph) {
          store.setState({ viewport: restore });
        }
      });
    }
    wasPlaying = playing;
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

  const v1Input = byId<HTMLInputElement>('v1-file-input');
  byId('btn-import-v1').addEventListener('click', () => v1Input.click());
  v1Input.addEventListener('change', () => {
    const files = Array.from(v1Input.files ?? []);
    v1Input.value = ''; // permits selecting the same files again
    void importSelectedV1(files, {
      report: async (title, lines, items) => {
        await showDialog({ title, lines, ...(items ? { items } : {}),
          buttons: [{ label: 'OK', value: 'ok', primary: true }] });
      },
      confirm: async (fileName, messages) => {
        const hasNodes = store.getState().graph.nodes.length > 0;
        if (!hasNodes && messages.length === 0) return true;
        const lines: string[] = [];
        if (messages.length > 0) lines.push('The import includes these messages:');
        if (hasNodes) lines.push('The current graph has unsaved changes that will be lost. Use Save first if you want to keep it.');
        return confirmDialog(`Import ${fileName}?`, lines, 'Import', messages);
      },
      load: (graph, fileName) => {
        playback.exit();
        replaceGraph(store, graph, `Imported ${fileName}`);
        fitView();
      },
    });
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
