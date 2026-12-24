import type { AlgorithmModule, FrontierItem, Trace, VisualState } from '../../core/engine/types';
import type { Graph } from '../../core/graph/types';
import { formatDisplayNumber } from '../../core/engine/format-number';
import { byId } from './dom';

const FRONTIER_ROWS = 12;
const LOG_ROWS = 30;

type FrontierEntry = VisualState['frontier'][number];

export function orderFrontier(type: AlgorithmModule['frontier'], entries: readonly FrontierEntry[]): FrontierEntry[] {
  const ordered = [...entries];
  if (type === 'stack') ordered.sort((a, b) => b.seq - a.seq);
  else if (type === 'priority-queue') {
    ordered.sort((a, b) => (a.key ?? Infinity) - (b.key ?? Infinity) || a.seq - b.seq);
  } else ordered.sort((a, b) => a.seq - b.seq);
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
  return path
    ? `${path.nodes.join(' → ')}, cost ${formatDisplayNumber(path.cost)}`
    : trace.result.summary;
}

export function mountTraceDetails(): (module: AlgorithmModule, trace: Trace | null,
  state: Readonly<VisualState> | null, graph: Graph, instrumentedMs: number | null) => void {
  const code = byId<HTMLOListElement>('pseudocode');
  const stats = byId<HTMLDListElement>('trace-stats');
  const result = byId('trace-result');
  const notice = byId('trace-notice');
  const time = byId<HTMLElement>('instrumented-time');
  const panels = byId<HTMLElement>('trace-panels');
  const frontierPanel = byId<HTMLElement>('frontier-panel');
  const logPanel = byId<HTMLElement>('log-panel');
  const frontierList = byId<HTMLOListElement>('frontier-list');
  const frontierLimit = byId<HTMLElement>('frontier-limit');
  const logList = byId<HTMLOListElement>('log-list');
  const logLimit = byId<HTMLElement>('log-limit');
  let displayed: AlgorithmModule | null = null;
  const lines = new Map<string, HTMLLIElement>();
  const values = new Map<string, HTMLElement>();

  return (module, trace, state, graph, instrumentedMs) => {
    if (module !== displayed) {
      displayed = module;
      lines.clear();
      values.clear();
      code.replaceChildren();
      stats.replaceChildren();
      for (const line of module.pseudocode) {
        const item = document.createElement('li');
        item.textContent = line.text;
        item.style.paddingLeft = `${4 + line.indent * 12}px`;
        if (line.silent) item.classList.add('silent');
        code.append(item);
        lines.set(line.key, item);
      }
      for (const stat of module.stats) {
        const label = document.createElement('dt');
        const value = document.createElement('dd');
        label.textContent = stat.label;
        stats.append(label, value);
        values.set(stat.key, value);
      }
      const timeLabel = document.createElement('dt');
      timeLabel.textContent = 'Instrumented time';
      stats.append(timeLabel, time);
    }
    for (const [key, item] of lines) {
      if (key === state?.line) item.setAttribute('aria-current', 'step');
      else item.removeAttribute('aria-current');
    }
    for (const [key, value] of values) value.textContent = state ? String(state.stats[key] ?? 0) : '—';
    time.textContent = trace ? formatInstrumentedTime(instrumentedMs) : '—';
    const atEnd = trace !== null && state !== null && state.index === trace.steps.length - 1;
    result.hidden = !atEnd;
    result.textContent = atEnd && trace ? `Result: ${formatResultSummary(trace)}` : '';
    notice.hidden = !trace?.truncated;
    notice.textContent = trace?.truncated
      ? `Trace truncated at ${trace.steps.length.toLocaleString()} of ${trace.totalSteps.toLocaleString()} steps. The result covers the full run.`
      : '';

    panels.hidden = trace === null || state === null
      || (!module.panels.includes('frontier') && !module.panels.includes('log'));
    frontierPanel.hidden = !module.panels.includes('frontier');
    logPanel.hidden = !module.panels.includes('log');
    const frontier = module.frontier && state ? orderFrontier(module.frontier, state.frontier) : [];
    frontierList.replaceChildren(...frontier.slice(0, FRONTIER_ROWS).map((entry) => {
      const item = document.createElement('li');
      const outdated = module.frontier === 'priority-queue' && isOutdatedFrontierEntry(entry, frontier);
      item.textContent = formatFrontierEntry(graph, entry, outdated);
      if (outdated) item.classList.add('outdated');
      return item;
    }));
    frontierLimit.textContent = frontier.length > FRONTIER_ROWS
      ? `Showing the next ${FRONTIER_ROWS} of ${frontier.length} items.`
      : `${frontier.length} ${frontier.length === 1 ? 'item' : 'items'}; next item first.`;

    const allLogs = state?.log ?? [];
    const visibleLogs = allLogs.slice(-LOG_ROWS);
    const logCount = allLogs.length;
    logList.replaceChildren(...visibleLogs.map((entry, index) => {
      const item = document.createElement('li');
      item.textContent = entry.text;
      if (index === visibleLogs.length - 1) item.setAttribute('aria-current', 'step');
      if (entry.level === 'warn') item.classList.add('warn');
      return item;
    }));
    logLimit.textContent = logCount > LOG_ROWS
      ? `Showing the latest ${LOG_ROWS} of ${logCount} lines.`
      : `${logCount} ${logCount === 1 ? 'line' : 'lines'} through this step.`;
    logList.scrollTop = logList.scrollHeight;
  };
}
