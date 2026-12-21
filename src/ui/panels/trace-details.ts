import type { AlgorithmModule, Trace, VisualState } from '../../core/engine/types';
import { byId } from './dom';

export function mountTraceDetails(): (module: AlgorithmModule, trace: Trace | null,
  state: Readonly<VisualState> | null) => void {
  const code = byId<HTMLOListElement>('pseudocode');
  const stats = byId<HTMLDListElement>('trace-stats');
  const result = byId('trace-result');
  const notice = byId('trace-notice');
  let displayed: AlgorithmModule | null = null;
  const lines = new Map<string, HTMLLIElement>();
  const values = new Map<string, HTMLElement>();

  return (module, trace, state) => {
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
    }
    for (const [key, item] of lines) {
      if (key === state?.line) item.setAttribute('aria-current', 'step');
      else item.removeAttribute('aria-current');
    }
    for (const [key, value] of values) value.textContent = state ? String(state.stats[key] ?? 0) : '—';
    const atEnd = trace !== null && state !== null && state.index === trace.steps.length - 1;
    result.hidden = !atEnd;
    result.textContent = atEnd ? `Result: ${trace.result.summary}` : '';
    notice.hidden = !trace?.truncated;
    notice.textContent = trace?.truncated
      ? `Trace truncated at ${trace.steps.length.toLocaleString()} of ${trace.totalSteps.toLocaleString()} steps. The result covers the full run.`
      : '';
  };
}
