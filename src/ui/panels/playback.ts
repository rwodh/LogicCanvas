import { algorithmRegistry } from '../../algorithms/registry';
import type { VisualState } from '../../core/engine/types';
import type { Graph } from '../../core/graph/types';
import { PLAYBACK_SPEEDS, PlaybackPlayer, runAlgorithm, runProblems, traceMatchesGraph } from '../playback';
import type { EditorState } from '../state';
import type { Store } from '../store';
import { byId } from './dom';
import { mountTraceDetails } from './trace-details';

export interface PlaybackPanel {
  sync(state: Readonly<EditorState>): void;
  visual(): Readonly<VisualState> | null;
  canEdit(): boolean;
  exit(): void;
}

export function mountPlayback(store: Store<EditorState>, changed: () => void): PlaybackPanel {
  const algorithm = byId<HTMLSelectElement>('algorithm');
  const paramsBox = byId('algorithm-params');
  const run = byId<HTMLButtonElement>('run');
  const back = byId<HTMLButtonElement>('back-to-edit');
  const problemsBox = byId<HTMLUListElement>('run-problems');
  const reset = byId<HTMLButtonElement>('play-reset');
  const prev = byId<HTMLButtonElement>('play-prev');
  const toggle = byId<HTMLButtonElement>('play-toggle');
  const next = byId<HTMLButtonElement>('play-next');
  const speed = byId<HTMLSelectElement>('play-speed');
  const seek = byId<HTMLInputElement>('play-seek');
  const position = byId<HTMLOutputElement>('play-position');
  const details = mountTraceDetails();
  const fields = new Map<string, HTMLSelectElement>();
  let module = algorithmRegistry[0]!;
  let active: PlaybackPlayer | null = null;
  let activeInstrumentedMs: number | null = null;
  let unsubscribe: (() => void) | null = null;
  let previousGraph: Graph | null = null;
  let problems: string[] = [];
  let runError: string[] = [];

  for (const item of algorithmRegistry) algorithm.add(new Option(item.name, item.id));
  for (const value of PLAYBACK_SPEEDS) speed.add(new Option(`${value} ${value === 1 ? 'step' : 'steps'}/s`, String(value)));
  speed.value = '4';

  const parameters = (): Record<string, unknown> => Object.fromEntries(
    [...fields].filter(([, field]) => field.value !== '').map(([key, field]) => [key, field.value]),
  );
  const validate = (graph: Graph): void => {
    problems = runProblems(module, graph, parameters());
    runError = [];
  };
  const buildFields = (graph: Graph): void => {
    fields.clear();
    paramsBox.replaceChildren();
    for (const spec of module.params) {
      if (spec.kind !== 'node') continue;
      const label = document.createElement('label');
      label.className = 'playback-field';
      label.append(spec.label + (spec.role === 'target' && module.requires.target === 'optional' ? ' (optional)' : ''));
      const field = document.createElement('select');
      const marker = spec.role === 'source' ? graph.start : graph.end;
      const markerName = spec.role === 'source' ? 'start' : 'end';
      const markerNode = graph.nodes.find((node) => node.id === marker);
      const name = (node: Graph['nodes'][number]): string =>
        node.label && node.label !== node.id ? `${node.label} (${node.id})` : node.id;
      field.add(new Option(markerNode ? `Graph ${markerName} · ${name(markerNode)}`
        : spec.role === 'target' && module.requires.target === 'optional' ? 'No target' : 'Choose a node', ''));
      for (const node of graph.nodes) field.add(new Option(name(node), node.id));
      field.addEventListener('change', () => { validate(store.getState().graph); changed(); });
      fields.set(spec.key, field);
      label.append(field);
      paramsBox.append(label);
    }
    validate(graph);
  };
  const clear = (): void => {
    const old = active;
    active = null;
    activeInstrumentedMs = null;
    unsubscribe?.();
    unsubscribe = null;
    old?.pause();
  };
  const exit = (): void => { clear(); runError = []; changed(); };

  const sync = (state: Readonly<EditorState>): void => {
    if (previousGraph !== state.graph) {
      if (active && !traceMatchesGraph(active.trace, state.graph)) clear();
      previousGraph = state.graph;
      buildFields(state.graph);
    }
    const index = active?.index ?? -1;
    const count = active?.trace.steps.length ?? 0;
    const playing = active?.playing ?? false;
    run.disabled = active !== null;
    back.hidden = active === null;
    for (const field of fields.values()) field.disabled = active !== null;
    reset.disabled = !active || index === -1;
    prev.disabled = !active || index === -1;
    next.disabled = !active || index >= count - 1;
    toggle.disabled = !active || count === 0;
    toggle.textContent = playing ? 'Pause' : 'Play';
    seek.disabled = !active || count === 0;
    seek.max = String(count - 1);
    seek.value = String(index);
    position.value = `${index + 1} / ${count}`;
    const messages = [...problems, ...runError];
    problemsBox.replaceChildren(...messages.map((message) => {
      const item = document.createElement('li');
      item.textContent = message;
      return item;
    }));
    problemsBox.hidden = messages.length === 0;
    details(module, active?.trace ?? null, active?.state() ?? null, state.graph, activeInstrumentedMs);
  };

  algorithm.addEventListener('change', () => {
    const selected = algorithmRegistry.find((item) => item.id === algorithm.value);
    if (!selected) return;
    clear();
    module = selected;
    buildFields(store.getState().graph);
    changed();
  });
  run.addEventListener('click', () => {
    const outcome = runAlgorithm(module, store.getState().graph, parameters());
    if (!outcome.trace) {
      runError = outcome.problems.filter((problem) => !problems.includes(problem));
      changed();
      return;
    }
    clear();
    runError = [];
    const player = new PlaybackPlayer(outcome.trace, () => { if (active === player) changed(); });
    active = player;
    activeInstrumentedMs = outcome.instrumentedMs;
    unsubscribe = player.subscribe(() => changed());
    store.setState({ selection: null, edgeFrom: null, cursor: null });
    player.play(Number(speed.value));
    changed();
  });
  back.addEventListener('click', exit);
  reset.addEventListener('click', () => { active?.pause(); active?.toStart(); changed(); });
  prev.addEventListener('click', () => { active?.pause(); active?.prev(); changed(); });
  next.addEventListener('click', () => { active?.pause(); active?.next(); changed(); });
  toggle.addEventListener('click', () => {
    if (!active) return;
    if (active.playing) active.pause();
    else {
      if (active.index === active.trace.steps.length - 1) active.toStart();
      active.play(Number(speed.value));
    }
    changed();
  });
  seek.addEventListener('input', () => {
    const index = Number(seek.value);
    active?.pause();
    active?.seek(index);
    changed();
  });
  speed.addEventListener('change', () => {
    if (active?.playing) active.play(Number(speed.value));
  });

  return { sync, visual: () => active?.state() ?? null, canEdit: () => active === null, exit };
}
