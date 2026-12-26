import type { AlgorithmModule, Trace, VisualState } from '../../core/engine/types';
import type { Graph } from '../../core/graph/types';
import { byId } from './dom';
import { createTraceViewModel } from '../trace-view-model';
export { formatFrontierEntry, formatInstrumentedTime, formatResultSummary, isOutdatedFrontierEntry, orderFrontier }
  from '../trace-view-model';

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

  return (module, trace, state, graph, instrumentedMs) => {
    const model = createTraceViewModel(module, trace, state, graph, instrumentedMs);
    code.replaceChildren(...model.pseudocode.map((line) => {
      const item = document.createElement('li');
      item.textContent = line.text;
      item.style.paddingLeft = `${4 + line.indent * 12}px`;
      if (line.silent) item.classList.add('silent');
      if (line.active) item.setAttribute('aria-current', 'step');
      return item;
    }));
    stats.replaceChildren();
    for (const stat of model.stats) {
      const label = document.createElement('dt');
      const value = document.createElement('dd');
      label.textContent = stat.label;
      value.textContent = stat.value;
      stats.append(label, value);
    }
    time.textContent = model.instrumentedTime;
    const timeLabel = document.createElement('dt');
    timeLabel.textContent = 'Instrumented time';
    stats.append(timeLabel, time);
    result.hidden = model.result === null;
    result.textContent = model.result ?? '';
    notice.hidden = model.truncationNotice === null;
    notice.textContent = model.truncationNotice ?? '';
    panels.hidden = trace === null || state === null || (!model.showFrontier && !model.showLog);
    frontierPanel.hidden = !model.showFrontier;
    logPanel.hidden = !model.showLog;
    frontierList.replaceChildren(...model.frontier.map((row) => {
      const item = document.createElement('li');
      item.textContent = row.text;
      if (row.outdated) item.classList.add('outdated');
      return item;
    }));
    frontierLimit.textContent = model.frontierLimit;
    logList.replaceChildren(...model.log.map((row) => {
      const item = document.createElement('li');
      item.textContent = row.text;
      if (row.active) item.setAttribute('aria-current', 'step');
      if (row.warn) item.classList.add('warn');
      return item;
    }));
    logLimit.textContent = model.logLimit;
    logList.scrollTop = logList.scrollHeight;
  };
}
