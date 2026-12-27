import { serializeGraph, parseGraph, type JsonProblem } from '../io/json';
import { safeFileName } from '../io/file-name';
import { importV1 } from '../io/v1-import';
import type { Graph } from '../core/graph/types';
import { fitToGraph, type Viewport } from '../render/viewport';
import { changeDirected, newGraph, replaceGraph } from './editor/actions';
import type { EditorState } from './state';
import type { Store } from './store';
import { selectV1Files } from './v1-file-selection';

const formatProblem = (p: JsonProblem): string =>
  `${p.level === 'error' ? 'Error' : 'Warning'} at ${p.path === '' ? '(whole file)' : p.path}: ${p.message}`;

export interface V1InputFile { name: string; text(): Promise<string> }
export interface V1ImportActions {
  readFile(file: V1InputFile): Promise<string>;
  report(title: string, lines: string[], items?: string[]): Promise<void>;
  confirm(fileName: string, messages: string[]): Promise<boolean>;
  load(graph: Graph, fileName: string): void;
}

/** Only load after selection, reading, parsing and any confirmation have succeeded. */
export async function importSelectedV1(files: readonly V1InputFile[], actions: V1ImportActions): Promise<void> {
  if (files.length === 0) return;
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
    mapText = await actions.readFile(map);
    if (nodes) { reading = nodes.name; nodesText = await actions.readFile(nodes); }
  } catch (error) {
    await actions.report(`Could not read ${reading}`, [error instanceof Error ? error.message : String(error)]);
    return;
  }
  const result = importV1(mapText, nodesText, map.name.slice(0, -4) || 'Untitled');
  const messages = [
    ...selection.warnings.map((warning) => `Warning: ${warning}`),
    ...result.problems.map((problem) => {
      const file = problem.file === 'map' ? map.name : nodes?.name ?? '.nodes (not selected)';
      return `${problem.level[0]!.toUpperCase() + problem.level.slice(1)} at ${file}, line ${problem.line}: ${problem.message}`;
    }),
  ];
  if (!result.graph) {
    await actions.report('Could not import v1 files', ['Nothing was loaded.'], messages);
    return;
  }
  if (!(await actions.confirm(map.name, messages))) return;
  actions.load(result.graph, map.name);
}

export interface AppFlowPorts {
  confirmReplace(action: string): Promise<boolean>;
  confirmOpen(title: string, confirmLabel: string, lines: string[], problems: string[]): Promise<boolean>;
  report(title: string, lines: string[], items?: string[]): Promise<void>;
  readFile(file: { text(): Promise<string> }): Promise<string>;
  download(fileName: string, text: string): void;
  exitPlayback(): void;
  fitGraph(graph: Graph): void;
  fitEmpty(): void;
}

export async function newGraphFlow(store: Store<EditorState>, ports: AppFlowPorts): Promise<void> {
  if (!(await ports.confirmReplace('New graph'))) return;
  ports.exitPlayback();
  newGraph(store);
  ports.fitEmpty();
}

export function saveGraphFlow(store: Store<EditorState>, ports: Pick<AppFlowPorts, 'download'>): void {
  const fileName = safeFileName(store.getState().graph.meta.name);
  ports.download(fileName, serializeGraph(store.getState().graph));
  store.setState({ message: { kind: 'info', text: `Saved ${fileName}` } });
}

export async function openGraphFlow(store: Store<EditorState>, file: V1InputFile | null,
  ports: AppFlowPorts): Promise<void> {
  if (!file) return;
  let text: string;
  try { text = await ports.readFile(file); }
  catch (error) {
    await ports.report('Could not read the file', [error instanceof Error ? error.message : String(error)]);
    return;
  }
  const result = parseGraph(text);
  const problems = result.problems.map(formatProblem);
  const graph = result.graph;
  if (!graph) {
    await ports.report(`Could not open ${file.name}`,
      [`${problems.length} problem${problems.length === 1 ? '' : 's'} found. Nothing was loaded.`], problems);
    return;
  }
  const hasNodes = store.getState().graph.nodes.length > 0;
  if ((hasNodes || problems.length > 0) && !(await ports.confirmOpen(`Open ${file.name}?`, 'Open', [
    ...(problems.length > 0 ? ['The file loads, with these warnings:'] : []),
    ...(hasNodes ? ['The current graph has unsaved changes that will be lost. Use Save first if you want to keep it.'] : []),
  ], problems))) return;
  ports.exitPlayback();
  replaceGraph(store, graph, `Opened ${file.name}`);
  ports.fitGraph(graph);
}

export async function importGraphFlow(files: readonly V1InputFile[], store: Store<EditorState>, ports: AppFlowPorts): Promise<void> {
  await importSelectedV1(files, {
    readFile: ports.readFile,
    report: ports.report,
    confirm: async (fileName, messages) => {
      const hasNodes = store.getState().graph.nodes.length > 0;
      if (!hasNodes && messages.length === 0) return true;
      const lines = [
        ...(messages.length > 0 ? ['The import includes these messages:'] : []),
        ...(hasNodes ? ['The current graph has unsaved changes that will be lost. Use Save first if you want to keep it.'] : []),
      ];
      return ports.confirmOpen(`Import ${fileName}?`, 'Import', lines, messages);
    },
    load: (graph, fileName) => {
      ports.exitPlayback();
      replaceGraph(store, graph, `Imported ${fileName}`);
      ports.fitGraph(graph);
    },
  });
}

export async function directionChangeFlow(store: Store<EditorState>, wantDirected: boolean,
  ports: Pick<AppFlowPorts, 'report'> & { confirmDirection(title: string, lines: string[]): Promise<boolean>;
    restoreDirectionControl(): void }): Promise<void> {
  const graph = store.getState().graph;
  if (graph.directed === wantDirected) return;
  if (graph.edges.length > 0 && !(await ports.confirmDirection(
    wantDirected ? 'Convert to a directed graph?' : 'Convert to an undirected graph?',
    wantDirected
      ? ['Each edge will be replaced by two directed edges, one in each direction, with the same weight.']
      : ['Pairs of opposite edges with the same weight are merged into one edge.',
        'Any other edge is kept as an undirected edge, and you will see a warning for it.'],
  ))) { ports.restoreDirectionControl(); return; }
  const warnings = changeDirected(store, wantDirected);
  if (warnings.length > 0) await ports.report('Converted, with warnings', [], warnings);
}

export interface PlaybackViewPorts {
  getGraph(): Graph;
  getViewport(): Readonly<Viewport>;
  setViewport(viewport: Readonly<Viewport>): void;
  canvasSize(): { width: number; height: number };
  fitGraph?(nodes: Graph['nodes'], width: number, height: number): Viewport;
  scheduleFrame(callback: () => void): void;
  isPlaying(): boolean;
}

/** Saves edit view at Run and restores it on Back only while the same graph remains loaded. */
export function createPlaybackViewFlow(ports: PlaybackViewPorts): (playing: boolean) => void {
  let previousPlaying = false;
  let editViewport: Readonly<Viewport> | null = null;
  let editGraph: Graph | null = null;
  return (playing) => {
    if (playing && !previousPlaying) {
      editViewport = ports.getViewport();
      editGraph = ports.getGraph();
      ports.scheduleFrame(() => {
        if (ports.isPlaying()) {
          const size = ports.canvasSize();
          const nodes = ports.getGraph().nodes;
          ports.setViewport(ports.fitGraph?.(nodes, size.width, size.height) ?? fitToGraph(nodes, size.width, size.height));
        }
      });
    } else if (!playing && previousPlaying && editViewport !== null) {
      const restore = editViewport;
      const graph = editGraph;
      editViewport = null;
      editGraph = null;
      ports.scheduleFrame(() => {
        if (!ports.isPlaying() && ports.getGraph() === graph) ports.setViewport(restore);
      });
    }
    previousPlaying = playing;
  };
}
