import { algorithmRegistry } from '../../algorithms/registry';
import type { VisualState } from '../../core/engine/types';
import type { Graph } from '../../core/graph/types';
import { PlaybackController, PLAYBACK_SPEEDS } from '../playback-controller';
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
  const controller = new PlaybackController(store.getState().graph, { onRun: () => {
    store.setState({ selection: null, edgeFrom: null, cursor: null });
  } });

  for (const value of PLAYBACK_SPEEDS) speed.add(new Option(`${value} ${value === 1 ? 'step' : 'steps'}/s`, String(value)));
  speed.value = '4';

  const parameters = (): Record<string, unknown> => Object.fromEntries(
    [...fields].filter(([, field]) => field.value !== '').map(([key, field]) => [key, field.value]),
  );
  const buildFields = (module: (typeof algorithmRegistry)[number], graph: Graph): void => {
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
      field.addEventListener('change', () => {
        controller.setParams(parameters());
        render();
      });
      fields.set(spec.key, field);
      label.append(field);
      paramsBox.append(label);
    }
  };

  const render = (): void => {
    const snapshot = controller.getSnapshot();
    const index = snapshot.index;
    run.disabled = snapshot.trace !== null;
    back.hidden = snapshot.trace === null;
    for (const field of fields.values()) field.disabled = snapshot.trace !== null;
    reset.disabled = !snapshot.trace || index === -1;
    prev.disabled = !snapshot.trace || index === -1;
    next.disabled = !snapshot.trace || index >= snapshot.count - 1;
    toggle.disabled = !snapshot.trace || snapshot.count === 0;
    toggle.textContent = snapshot.playing ? 'Pause' : 'Play';
    seek.disabled = !snapshot.trace || snapshot.count === 0;
    seek.max = String(snapshot.count - 1);
    seek.value = String(index);
    position.value = `${index + 1} / ${snapshot.count}`;
    const messages = [...snapshot.problems, ...snapshot.runError];
    problemsBox.replaceChildren(...messages.map((message) => {
      const item = document.createElement('li');
      item.textContent = message;
      return item;
    }));
    problemsBox.hidden = messages.length === 0;
    details(snapshot.algorithm, snapshot.trace, snapshot.state, store.getState().graph, snapshot.instrumentedMs);
  };
  controller.subscribe(() => { render(); changed(); });

  const first = controller.getSnapshot().algorithm;
  for (const item of algorithmRegistry) algorithm.add(new Option(item.name, item.id));
  algorithm.value = first.id;
  buildFields(first, store.getState().graph);

  algorithm.addEventListener('change', () => {
    controller.setAlgorithm(algorithm.value);
    buildFields(controller.getSnapshot().algorithm, store.getState().graph);
    render();
  });
  run.addEventListener('click', () => {
    controller.setParams(parameters());
    controller.run(Number(speed.value));
    render();
  });
  back.addEventListener('click', () => controller.exit());
  reset.addEventListener('click', () => controller.reset());
  prev.addEventListener('click', () => controller.previous());
  next.addEventListener('click', () => controller.next());
  toggle.addEventListener('click', () => controller.toggle(Number(speed.value)));
  seek.addEventListener('input', () => controller.seek(Number(seek.value)));
  speed.addEventListener('change', () => controller.setSpeed(Number(speed.value)));

  const sync = (state: Readonly<EditorState>): void => {
    const before = controller.getSnapshot();
    controller.syncGraph(state.graph);
    if (before.algorithm !== controller.getSnapshot().algorithm) algorithm.value = controller.getSnapshot().algorithm.id;
    if (before.version !== controller.getSnapshot().version) {
      buildFields(controller.getSnapshot().algorithm, state.graph);
      render();
    } else details(before.algorithm, before.trace, before.state, state.graph, before.instrumentedMs);
  };
  render();
  return { sync, visual: () => controller.getSnapshot().state, canEdit: () => controller.canEdit(), exit: () => controller.exit() };
}
