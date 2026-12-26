import type { AlgorithmModule, FrontierItem, Trace, VisualState } from '../core/engine/types';
import type { Graph } from '../core/graph/types';
import { formatDisplayNumber } from '../core/engine/format-number';

export interface TraceViewModel {
  pseudocode: { key: string; text: string; indent: number; silent: boolean; active: boolean }[];
  stats: { key: string; label: string; value: string }[];
  instrumentedTime: string;
  result: string | null;
  truncationNotice: string | null;
  frontier: { text: string; outdated: boolean }[];
  frontierLimit: string;
  log: { text: string; warn: boolean; active: boolean }[];
  logLimit: string;
  showFrontier: boolean;
  showLog: boolean;
}

const FRONTIER_ROWS = 12;
const LOG_ROWS = 30;
type FrontierEntry = VisualState['frontier'][number];

export function orderFrontier(type: AlgorithmModule['frontier'], entries: readonly FrontierEntry[]): FrontierEntry[] {
  const ordered = [...entries];
  if (type === 'stack') ordered.sort((a, b) => b.seq - a.seq);
  else if (type === 'priority-queue') ordered.sort((a, b) => (a.key ?? Infinity) - (b.key ?? Infinity) || a.seq - b.seq);
  else ordered.sort((a, b) => a.seq - b.seq);
  return ordered;
}

export function isOutdatedFrontierEntry(entry: FrontierEntry, entries: readonly FrontierEntry[]): boolean {
  return entry.item.kind === 'node' && entry.key !== undefined && entries.some((other) =>
    other !== entry && other.item.kind === 'node' && other.item.id === entry.item.id
      && other.key !== undefined && other.key < entry.key!);
}

function nodeName(graph: Graph, id: string): string {
  const node = graph.nodes.find((item) => item.id === id);
  return node?.label || id;
}

function frontierName(graph: Graph, item: FrontierItem): string {
  if (item.kind === 'node') return nodeName(graph, item.id);
  const edge = graph.edges.find((candidate) => candidate.id === item.id);
  return edge ? `${nodeName(graph, edge.from)} → ${nodeName(graph, edge.to)}` : item.id;
}

export function formatFrontierEntry(graph: Graph, entry: FrontierEntry, outdated = false): string {
  const key = entry.key === undefined ? '' : ` (key ${formatDisplayNumber(entry.key)})`;
  return `${frontierName(graph, entry.item)}${key}${outdated ? ' — outdated' : ''}`;
}

export function formatInstrumentedTime(milliseconds: number | null): string {
  if (milliseconds === null || !Number.isFinite(milliseconds) || milliseconds < 0) return 'Unavailable';
  if (milliseconds < 0.1) return '< 0.1 ms';
  return `${milliseconds.toFixed(1)} ms`;
}

export function formatResultSummary(trace: Trace): string {
  const path = trace.result.path;
  return path ? `${path.nodes.join(' → ')}, cost ${formatDisplayNumber(path.cost)}` : trace.result.summary;
}

export function createTraceViewModel(module: AlgorithmModule, trace: Trace | null,
  state: Readonly<VisualState> | null, graph: Graph, instrumentedMs: number | null): TraceViewModel {
  const frontierAll = module.frontier && state ? orderFrontier(module.frontier, state.frontier) : [];
  const frontier = frontierAll.slice(0, FRONTIER_ROWS).map((entry) => {
    const outdated = module.frontier === 'priority-queue' && isOutdatedFrontierEntry(entry, frontierAll);
    return { text: formatFrontierEntry(graph, entry, outdated), outdated };
  });
  const logs = state?.log ?? [];
  const visibleLogs = logs.slice(-LOG_ROWS);
  const atEnd = trace !== null && state !== null && state.index === trace.steps.length - 1;
  return {
    pseudocode: module.pseudocode.map((line) => ({
      key: line.key, text: line.text, indent: line.indent, silent: Boolean(line.silent), active: line.key === state?.line,
    })),
    stats: module.stats.map((stat) => ({ key: stat.key, label: stat.label,
      value: state ? String(state.stats[stat.key] ?? 0) : '—' })),
    instrumentedTime: trace ? formatInstrumentedTime(instrumentedMs) : '—',
    result: atEnd && trace ? `Result: ${formatResultSummary(trace)}` : null,
    truncationNotice: trace?.truncated
      ? `Trace truncated at ${trace.steps.length.toLocaleString()} of ${trace.totalSteps.toLocaleString()} steps. The result covers the full run.` : null,
    frontier,
    frontierLimit: frontierAll.length > FRONTIER_ROWS
      ? `Showing the next ${FRONTIER_ROWS} of ${frontierAll.length} items.`
      : `${frontierAll.length} ${frontierAll.length === 1 ? 'item' : 'items'}; next item first.`,
    log: visibleLogs.map((entry, index) => ({ text: entry.text, warn: entry.level === 'warn', active: index === visibleLogs.length - 1 })),
    logLimit: logs.length > LOG_ROWS ? `Showing the latest ${LOG_ROWS} of ${logs.length} lines.`
      : `${logs.length} ${logs.length === 1 ? 'line' : 'lines'} through this step.`,
    showFrontier: module.panels.includes('frontier'),
    showLog: module.panels.includes('log'),
  };
}
