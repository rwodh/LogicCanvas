import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { Navigate, Route, Routes } from 'react-router';
import type { ParamSpec } from '../core/engine/types';
import type { Graph } from '../core/graph';
import { CanvasRenderer, type RendererTheme } from '../render/canvas-renderer';
import { fitToGraph, fitToGraphInSafeArea } from '../render/viewport';
import { algorithmRegistry } from '../algorithms/registry';
import { commitLabel, commitWeight, renameGraph, setTool, toggleMarker } from './editor/actions';
import { attachEditorInput } from './editor/pointer';
import { downloadTextFile, readTextFile } from './file-io';
import { confirmDialog, showDialog } from './panels/dialog';
import { PlaybackController, PLAYBACK_SPEEDS } from './playback-controller';
import { createEditorStore, type EditorState, type Tool } from './state';
import { createPlaybackViewFlow, directionChangeFlow, importGraphFlow, newGraphFlow, openGraphFlow, saveGraphFlow } from './app-flows';
import { createTraceViewModel } from './trace-view-model';
import './styles.css';

type ThemeMode = RendererTheme;
const HINTS: Record<Tool, string> = {
  select: 'Select / Move: click to select, drag a node to move it, drag empty space to pan.',
  node: 'Add node: click empty space to place a node.',
  edge: 'Add edge: click a node, then click a second node. Esc cancels.',
  delete: 'Delete: click a node (its edges go too) or an edge.',
};
const TOOL_DATA: { id: Tool; key: string; label: string }[] = [
  { id: 'select', key: '1', label: 'Select / Move' }, { id: 'node', key: '2', label: 'Add node' },
  { id: 'edge', key: '3', label: 'Add edge' }, { id: 'delete', key: '4', label: 'Delete' },
];

function safeTheme(mode: ThemeMode): void {
  try { localStorage.setItem('logiccanvas.theme', mode); } catch { /* storage may be disabled */ }
}
function initialTheme(): ThemeMode {
  try {
    const value = localStorage.getItem('logiccanvas.theme');
    if (value === 'light' || value === 'dark' || value === 'system') return value;
  } catch { /* use system default */ }
  return 'system';
}
function resolvedTheme(mode: ThemeMode, dark: boolean): 'light' | 'dark' {
  return mode === 'system' ? (dark ? 'dark' : 'light') : mode;
}
function nameOf(graph: Graph, id: string): string {
  const node = graph.nodes.find((item) => item.id === id);
  return node?.label || id;
}
function Header({ graph, editing, theme, onTheme, onNew, onOpen, onImport, onSave, onFit, onHelp, onName, onDirection }: {
  graph: Graph; editing: boolean; theme: ThemeMode; onTheme: (v: ThemeMode) => void;
  onNew: () => void; onOpen: () => void; onImport: () => void; onSave: () => void;
  onFit: () => void; onHelp: () => void; onName: (v: string) => void; onDirection: (v: boolean) => void;
}) {
  const [draft, setDraft] = useState(graph.meta.name);
  const skipBlurCommit = useRef(false);
  useEffect(() => { setDraft(graph.meta.name); }, [graph.meta.name]);
  const commit = () => {
    if (skipBlurCommit.current) { skipBlurCommit.current = false; return; }
    onName(draft);
    setDraft(draft.trim() || 'Untitled');
  };
  return <header className="topbar">
    <button className="brand" aria-label="Open tools and files" title="Tools and files" onClick={() => window.dispatchEvent(new Event('logiccanvas:drawer'))}><span className="brand-mark">L</span><span>LogicCanvas</span></button>
    <div className="top-actions">
      <button onClick={onNew}>New</button><button onClick={onOpen}>Open…</button><button onClick={onImport}>Import v1</button><button onClick={onSave}>Save</button>
    </div>
    <label className="graph-name"><span>Graph</span><input value={draft} disabled={!editing} onChange={(e) => setDraft(e.target.value)} onBlur={commit} onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); if (e.key === 'Escape') { e.preventDefault(); skipBlurCommit.current = true; setDraft(graph.meta.name); e.currentTarget.blur(); } }} /></label>
    <fieldset className="direction"><legend className="sr-only">Edge direction</legend><label><input type="radio" checked={!graph.directed} disabled={!editing} onChange={() => onDirection(false)} /> Undirected</label><label><input type="radio" checked={graph.directed} disabled={!editing} onChange={() => onDirection(true)} /> Directed</label></fieldset>
    <div className="header-tools"><label className="theme-choice" title="Color theme"><span className="sr-only">Theme</span><select value={theme} onChange={(e) => onTheme(e.target.value as ThemeMode)}><option value="system">System</option><option value="light">Light</option><option value="dark">Dark</option></select></label><button className="icon-button" onClick={onHelp} aria-label="Help" title="Mouse and keyboard controls">?</button><button onClick={onFit} title="Fit graph in view">Fit</button></div>
  </header>;
}

function AlgorithmPanel({ controller, graph, snapshot, editing, onExit }: { controller: PlaybackController; graph: Graph; snapshot: ReturnType<PlaybackController['getSnapshot']>; editing: boolean; onExit: () => void }) {
  const module = snapshot.algorithm;
  const params = snapshot.params;
  const changeParam = (key: string, value: unknown) => controller.setParams({ ...params, [key]: value });
  const renderParam = (spec: ParamSpec) => {
    const value = spec.kind === 'node' ? params[spec.key] : params[spec.key] ?? module.defaults[spec.key];
    if (spec.kind === 'node') {
      const markerId = spec.role === 'source' ? graph.start : graph.end;
      const marker = graph.nodes.find((node) => node.id === markerId);
      const markerName = marker ? (marker.label && marker.label !== marker.id ? `${marker.label} (${marker.id})` : marker.id) : null;
      const emptyLabel = markerName ? `Graph ${spec.role === 'source' ? 'start' : 'end'} · ${markerName}`
        : spec.role === 'target' && module.requires.target === 'optional' ? 'No target' : 'Choose a node';
      return <label className="field" key={spec.key}><span>{spec.label}{spec.role === 'target' && module.requires.target === 'optional' ? ' (optional)' : ''}</span><select value={value === undefined ? '' : String(value)} onChange={(e) => changeParam(spec.key, e.target.value || undefined)}><option value="">{emptyLabel}</option>{graph.nodes.map((node) => <option value={node.id} key={node.id}>{nameOf(graph, node.id)}</option>)}</select></label>;
    }
    if (spec.kind === 'choice') return <label className="field" key={spec.key}><span>{spec.label}</span><select value={String(value ?? '')} onChange={(e) => changeParam(spec.key, e.target.value)}>{spec.options.map((option) => <option value={option.value} key={option.value}>{option.label}</option>)}</select></label>;
    return <label className="field" key={spec.key}><span>{spec.kind === 'seed' ? 'Seed' : spec.label}</span><input type="number" min={spec.kind === 'number' ? spec.min : undefined} max={spec.kind === 'number' ? spec.max : undefined} step={spec.kind === 'number' ? spec.step : 1} value={String(value ?? '')} onChange={(e) => changeParam(spec.key, e.target.value === '' ? undefined : Number(e.target.value))} /></label>;
  };
  return <>
    <section className="panel-section"><div className="section-heading"><h2>Algorithm</h2></div><label className="field stacked"><span>Choose algorithm</span><select value={module.id} disabled={!editing} onChange={(e) => controller.setAlgorithm(e.target.value)}>{algorithmRegistry.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>{module.params.map(renderParam)}
      <div className="run-row"><button className="button-primary" disabled={!editing} onClick={() => controller.run(snapshot.speed)}>Run</button>{!editing && <button onClick={onExit}>Back to edit</button>}</div>
      {snapshot.problems.length > 0 && <ul className="run-problems">{snapshot.problems.map((problem, i) => <li key={`${problem}-${i}`}>{problem}</li>)}</ul>}
      {snapshot.runError.length > 0 && <ul className="run-problems">{snapshot.runError.map((problem, i) => <li key={`${problem}-${i}`}>{problem}</li>)}</ul>}
    </section>
  </>;
}

function SelectedPanel({ graph, selection, store, editing }: { graph: Graph; selection: EditorState['selection']; store: ReturnType<typeof createEditorStore>; editing: boolean }) {
  const selected = selection?.kind === 'node' ? graph.nodes.find((node) => node.id === selection.id) : undefined;
  const edge = selection?.kind === 'edge' ? graph.edges.find((item) => item.id === selection.id) : undefined;
  const [label, setLabel] = useState('');
  const [weight, setWeight] = useState('');
  const skipLabelBlur = useRef(false);
  const skipWeightBlur = useRef(false);
  useEffect(() => { setLabel(selected?.label ?? ''); }, [selected?.id, selected?.label]);
  useEffect(() => { setWeight(edge ? String(edge.weight) : ''); }, [edge?.id, edge?.weight]);
  const commitNode = () => { if (skipLabelBlur.current) { skipLabelBlur.current = false; return; } if (selected) commitLabel(store, selected.id, label); setLabel(selected?.label ?? ''); };
  const commitEdge = () => { if (skipWeightBlur.current) { skipWeightBlur.current = false; return; } if (edge) commitWeight(store, edge.id, weight); setWeight(edge ? String(store.getState().graph.edges.find((e) => e.id === edge.id)?.weight ?? edge.weight) : ''); };
  return <section className="panel-section selected-section"><h2>Selected</h2>{!selected && !edge ? <p className="muted">Nothing selected.</p> : selected ? <><p className="muted">Node {selected.id}</p><label className="field"><span>Label</span><input value={label} disabled={!editing} onChange={(e) => setLabel(e.target.value)} onBlur={commitNode} onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); if (e.key === 'Escape') { e.preventDefault(); skipLabelBlur.current = true; setLabel(selected.label); e.currentTarget.blur(); } }} /></label><div className="button-row"><button disabled={!editing} onClick={() => toggleMarker(store, 'start', selected.id)}>{graph.start === selected.id ? 'Clear start' : 'Set start'}</button><button disabled={!editing} onClick={() => toggleMarker(store, 'end', selected.id)}>{graph.end === selected.id ? 'Clear end' : 'Set end'}</button></div></> : <><p className="muted">{nameOf(graph, edge!.from)} → {nameOf(graph, edge!.to)}</p><label className="field"><span>Weight</span><input value={weight} disabled={!editing} inputMode="decimal" onChange={(e) => setWeight(e.target.value)} onBlur={commitEdge} onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); if (e.key === 'Escape') { e.preventDefault(); skipWeightBlur.current = true; setWeight(String(edge!.weight)); e.currentTarget.blur(); } }} /></label></>}</section>;
}

function MobileGraphName({ graph, editing, onCommit }: { graph: Graph; editing: boolean; onCommit: (name: string) => void }) {
  const [draft, setDraft] = useState(graph.meta.name);
  const skipBlurCommit = useRef(false);
  useEffect(() => setDraft(graph.meta.name), [graph.meta.name]);
  return <label className="mobile-graph-name"><span>Graph</span><input value={draft} disabled={!editing} onChange={(e) => setDraft(e.target.value)} onBlur={() => { if (skipBlurCommit.current) { skipBlurCommit.current = false; return; } onCommit(draft); }} onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); if (e.key === 'Escape') { e.preventDefault(); skipBlurCommit.current = true; setDraft(graph.meta.name); e.currentTarget.blur(); } }} /></label>;
}

function TraceDetails({ graph, snapshot }: { graph: Graph; snapshot: ReturnType<PlaybackController['getSnapshot']> }) {
  const model = useMemo(() => createTraceViewModel(snapshot.algorithm, snapshot.trace, snapshot.state, graph, snapshot.instrumentedMs), [snapshot.version, snapshot.algorithm, snapshot.trace, graph, snapshot.instrumentedMs]);
  return <>
    <section className="panel-section"><h2>Pseudocode</h2><ol className="pseudocode">{model.pseudocode.map((line) => <li key={line.key} aria-current={line.active ? 'step' : undefined} className={line.silent ? 'silent' : ''} style={{ paddingLeft: `${10 + line.indent * 12}px` }}>{line.text}</li>)}</ol></section>
    <section className="panel-section"><h2>Stats</h2><dl className="trace-stats">{model.stats.map((stat) => <div key={stat.key}><dt>{stat.label}</dt><dd>{stat.value}</dd></div>)}<div><dt>Instrumented time</dt><dd>{model.instrumentedTime}</dd></div><div><dt>Nodes / edges</dt><dd>{graph.nodes.length} / {graph.edges.length}</dd></div></dl>{model.result && <p className="result-line">{model.result}</p>}{model.truncationNotice && <p className="trace-notice">{model.truncationNotice}</p>}</section>
    {model.showFrontier && <section className="panel-section"><h2>{snapshot.algorithm.frontier === 'queue' ? 'Queue' : snapshot.algorithm.frontier === 'stack' ? 'Stack' : 'Priority queue'}</h2><p className="panel-limit">{model.frontierLimit}</p><ol className="trace-list">{model.frontier.map((item, i) => <li key={`${item.text}-${i}`} className={item.outdated ? 'outdated' : ''}>{item.text}</li>)}</ol></section>}
    {model.showLog && <section className="panel-section"><h2>Step log</h2><p className="panel-limit">{model.logLimit}</p><ol className="trace-list log-list">{model.log.map((item, i) => <li key={`${item.text}-${i}`} aria-current={item.active ? 'step' : undefined} className={item.warn ? 'warn' : ''}>{item.text}</li>)}</ol></section>}
  </>;
}

function PlaybackControls({ snapshot, controller }: { snapshot: ReturnType<PlaybackController['getSnapshot']>; controller: PlaybackController }) {
  const index = snapshot.index;
  const count = snapshot.count;
  return <div className="playback-controls"><div className="play-buttons"><button onClick={() => controller.reset()} disabled={!snapshot.trace}>Reset</button><button onClick={() => controller.previous()} disabled={!snapshot.trace || index < 0}>Step back</button><button className="button-primary" onClick={() => controller.toggle(snapshot.speed)} disabled={!snapshot.trace}>{snapshot.playing ? 'Pause' : 'Play'}</button><button onClick={() => controller.next()} disabled={!snapshot.trace || index >= count - 1}>Step forward</button><label className="speed-select"><span>Speed</span><select value={snapshot.speed} onChange={(e) => controller.setSpeed(Number(e.target.value))}>{PLAYBACK_SPEEDS.map((speed) => <option key={speed} value={speed}>{speed} {speed === 1 ? 'step' : 'steps'}/s</option>)}</select></label></div><label className="scrub-label"><span className="sr-only">Playback step</span><input className="step-range" type="range" min={-1} max={Math.max(-1, count - 1)} value={index} disabled={!snapshot.trace || count === 0} onChange={(e) => controller.seek(Number(e.target.value))} /><output>{index + 1} / {count}</output></label></div>;
}

function FloatingStepScrubber({ snapshot, controller }: { snapshot: ReturnType<PlaybackController['getSnapshot']>; controller: PlaybackController }) {
  return <label className="floating-step-scrubber"><span className="sr-only">Playback step</span><input className="step-range" type="range" min={-1} max={Math.max(-1, snapshot.count - 1)} value={snapshot.index} disabled={!snapshot.trace || snapshot.count === 0} onChange={(e) => controller.seek(Number(e.target.value))} /><output>{snapshot.index + 1} / {snapshot.count}</output></label>;
}

function GraphCanvas({ canvasRef, store, snapshot, controller, legend }: { canvasRef: React.RefObject<HTMLCanvasElement | null>; store: ReturnType<typeof createEditorStore>; snapshot: ReturnType<PlaybackController['getSnapshot']>; controller: PlaybackController; legend: boolean }) {
  const visual = snapshot.state;
  return <div className="canvas-wrap"><canvas ref={canvasRef} tabIndex={0} aria-label={snapshot.trace ? 'Algorithm playback canvas' : 'Graph editor canvas'} />{legend && <div className="canvas-legend"><span><i className="legend-current" /> Current</span><span><i className="legend-tentative" /> Tentative</span><span><i className="legend-visited" /> Visited</span><span><i className="legend-settled" /> Settled</span><span><i className="legend-considering" /> Considering</span><span><i className="legend-rejected" /> Rejected</span><span><i className="legend-path" /> Final path</span></div>}<div className="floating-scrubber"><FloatingStepScrubber snapshot={snapshot} controller={controller} /><PlaybackControls snapshot={snapshot} controller={controller} /></div><div className="canvas-hint">{visual ? `${snapshot.algorithm.name} · step ${Math.max(0, snapshot.index + 1)} of ${snapshot.count}` : `${store.getState().graph.nodes.length} nodes · ${store.getState().graph.edges.length} edges`}</div></div>;
}

function resizePanel(start: number, direction: number, min: number, max: number, update: (value: number) => void, event: React.PointerEvent<HTMLDivElement>) {
  event.currentTarget.setPointerCapture(event.pointerId);
  const origin = event.clientX;
  const move = (e: PointerEvent) => update(Math.max(min, Math.min(max, start + (e.clientX - origin) * direction)));
  const done = () => { window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', done); window.removeEventListener('pointercancel', done); };
  window.addEventListener('pointermove', move); window.addEventListener('pointerup', done, { once: true }); window.addEventListener('pointercancel', done, { once: true });
}

export function LogicCanvasApp() {
  const [store] = useState(() => createEditorStore());
  const state = useSyncExternalStore(store.subscribe, store.getState, store.getState) as Readonly<EditorState>;
  const [controller] = useState(() => new PlaybackController(store.getState().graph, {
    onRun: () => store.setState({ selection: null, edgeFrom: null, cursor: null }),
  }));
  const snapshot = useSyncExternalStore(controller.subscribe, controller.getSnapshot, controller.getSnapshot);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const rendererRef = useRef<CanvasRenderer | null>(null);
  const [theme, setTheme] = useState<ThemeMode>(initialTheme);
  const [darkSystem, setDarkSystem] = useState(() => window.matchMedia('(prefers-color-scheme: dark)').matches);
  const [leftWidth, setLeftWidth] = useState(292);
  const [rightWidth, setRightWidth] = useState(320);
  const [leftCollapsed, setLeftCollapsed] = useState(false);
  const [rightCollapsed, setRightCollapsed] = useState(false);
  const [drawer, setDrawer] = useState(false);
  const [directionRevision, setDirectionRevision] = useState(0);
  const [zoom, setZoom] = useState(1);
  const editing = controller.canEdit();

  useEffect(() => { controller.syncGraph(state.graph); }, [controller, state.graph]);
  useEffect(() => {
    const query = window.matchMedia('(prefers-color-scheme: dark)');
    const update = (event: MediaQueryListEvent) => setDarkSystem(event.matches);
    query.addEventListener('change', update);
    return () => query.removeEventListener('change', update);
  }, []);
  useEffect(() => { safeTheme(theme); document.documentElement.dataset.theme = resolvedTheme(theme, darkSystem); rendererRef.current?.setTheme(theme); }, [theme, darkSystem]);
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const renderer = new CanvasRenderer(canvas, theme);
    rendererRef.current = renderer;
    const detach = attachEditorInput(canvas, store, () => controller.canEdit());
    const ready = () => renderer.invalidate();
    document.fonts?.ready.then(ready).catch(() => {});
    return () => { detach(); renderer.dispose(); rendererRef.current = null; };
  }, [store, controller]);
  useEffect(() => {
    const renderer = rendererRef.current;
    if (!renderer) return;
    renderer.setTheme(theme);
    renderer.setInput({ graph: state.graph, viewport: state.viewport, selection: editing ? state.selection : null, edgeFrom: editing ? state.edgeFrom : null, cursor: editing ? state.cursor : null, visual: snapshot.state });
    setZoom(state.viewport.zoom);
  }, [state, snapshot.version, editing, theme]);
  useEffect(() => {
    const viewFlow = createPlaybackViewFlow({ getGraph: () => store.getState().graph, getViewport: () => store.getState().viewport, setViewport: (viewport) => store.setState({ viewport }), canvasSize: () => rendererRef.current?.size ?? { width: 0, height: 0 }, fitGraph: (nodes, width, height) => fitToGraphInSafeArea(nodes, width, height, { top: 76, right: 12, bottom: 132, left: 12 }, 34), scheduleFrame: (callback) => { requestAnimationFrame(callback); }, isPlaying: () => controller.getSnapshot().trace !== null });
    return controller.subscribe(() => viewFlow(controller.getSnapshot().trace !== null));
  }, [controller, store]);
  useEffect(() => {
    const showDrawer = () => { setLeftCollapsed(false); setDrawer(true); };
    window.addEventListener('logiccanvas:drawer', showDrawer);
    return () => window.removeEventListener('logiccanvas:drawer', showDrawer);
  }, []);
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (!controller.getSnapshot().trace || !target || target.closest('input,select,textarea,[contenteditable="true"],button')) return;
      if (event.code === 'Space') { event.preventDefault(); controller.toggle(controller.getSnapshot().speed); }
      else if (event.key === 'ArrowRight') { event.preventDefault(); controller.next(); }
      else if (event.key === 'ArrowLeft') { event.preventDefault(); controller.previous(); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [controller]);

  const fit = useCallback(() => {
    const size = rendererRef.current?.size;
    if (size) store.setState({ viewport: fitToGraphInSafeArea(store.getState().graph.nodes, size.width, size.height, { top: 76, right: 12, bottom: 132, left: 12 }, 34) });
  }, [store]);
  const ports = useMemo(() => ({
    confirmReplace: async (action: string) => store.getState().graph.nodes.length === 0 || confirmDialog(`${action}?`, ['The current graph has unsaved changes that will be lost. Use Save first if you want to keep it.'], action),
    confirmOpen: (title: string, label: string, lines: string[], problems: string[]) => confirmDialog(title, lines, label, problems),
    report: async (title: string, lines: string[], items?: string[]) => { await showDialog({ title, lines, ...(items ? { items } : {}), buttons: [{ label: 'OK', value: 'ok', primary: true }] }); },
    readFile: readTextFile, download: downloadTextFile, exitPlayback: () => controller.exit(), fitGraph: () => requestAnimationFrame(fit), fitEmpty: () => store.setState({ viewport: fitToGraph([], 0, 0) }),
  }), [store, controller, fit]);
  const chooseOpen = useCallback(() => document.getElementById('file-input')?.click(), []);
  const chooseImport = useCallback(() => document.getElementById('v1-file-input')?.click(), []);
  const help = useCallback(() => { void showDialog({ title: 'Mouse and keyboard controls', lines: ['1–4 select tools. S sets or clears the selected node as start; E sets or clears the end.', 'Click and drag a node to move it. Drag empty space, Space + drag, or middle-button drag to pan. Use the wheel to zoom.', 'Delete or Backspace removes the selection. Esc cancels a pending edge or clears selection.', 'In playback, Space toggles play and pause. Left and Right step backward and forward. Inputs and buttons keep their normal keyboard behavior.'], buttons: [{ label: 'OK', value: 'ok', primary: true }] }); }, []);
  const direction = (want: boolean) => { void directionChangeFlow(store, want, { report: ports.report, confirmDirection: (title, lines) => confirmDialog(title, lines, 'Convert'), restoreDirectionControl: () => setDirectionRevision((revision) => revision + 1) }); };
  const [mobile, setMobile] = useState(() => window.matchMedia('(max-width: 767px)').matches);
  useEffect(() => { const query = window.matchMedia('(max-width: 767px)'); const update = (event: MediaQueryListEvent) => setMobile(event.matches); query.addEventListener('change', update); return () => query.removeEventListener('change', update); }, []);
  const [compact, setCompact] = useState(() => window.matchMedia('(max-width: 1023px)').matches);
  useEffect(() => { const query = window.matchMedia('(max-width: 1023px)'); const update = (event: MediaQueryListEvent) => setCompact(event.matches); query.addEventListener('change', update); return () => query.removeEventListener('change', update); }, []);
  useEffect(() => {
    const resize = () => {
      if (window.innerWidth < 1024) return;
      const max = Math.min(440, (window.innerWidth - 220) / 2);
      setLeftWidth((value) => Math.min(value, max));
      setRightWidth((value) => Math.min(value, max));
    };
    window.addEventListener('resize', resize);
    return () => window.removeEventListener('resize', resize);
  }, []);

  return <div className="app-shell" data-direction-revision={directionRevision} style={{ '--left-width': `${leftWidth}px`, '--right-width': `${rightWidth}px` } as React.CSSProperties}>
    <Header graph={state.graph} editing={editing} theme={theme} onTheme={setTheme} onNew={() => void newGraphFlow(store, ports)} onOpen={chooseOpen} onImport={chooseImport} onSave={() => saveGraphFlow(store, ports)} onFit={fit} onHelp={help} onName={(name) => renameGraph(store, name)} onDirection={direction} />
    <input id="file-input" type="file" accept=".json,application/json" hidden onChange={(e) => { const file = e.target.files?.[0] ?? null; e.currentTarget.value = ''; void openGraphFlow(store, file, ports); }} />
    <input id="v1-file-input" type="file" accept=".map,.nodes" multiple hidden onChange={(e) => { const files = Array.from(e.target.files ?? []); e.currentTarget.value = ''; void importGraphFlow(files, store, ports); }} />
    <div className={`workspace ${leftCollapsed ? 'left-collapsed' : ''} ${rightCollapsed ? 'right-collapsed' : ''}`}>
      <aside className={`left-panel ${drawer ? 'drawer-open' : ''}`}><div className="drawer-mobile-actions"><button onClick={() => void newGraphFlow(store, ports)}>New</button><button onClick={chooseOpen}>Open</button><button onClick={chooseImport}>Import v1</button><button onClick={() => saveGraphFlow(store, ports)}>Save</button><MobileGraphName graph={state.graph} editing={editing} onCommit={(name) => renameGraph(store, name)} /><fieldset className="drawer-direction"><legend>Edge direction</legend><label><input type="radio" checked={!state.graph.directed} disabled={!editing} onChange={() => direction(false)} /> Undirected</label><label><input type="radio" checked={state.graph.directed} disabled={!editing} onChange={() => direction(true)} /> Directed</label></fieldset></div>
        <div className="panel-scroll"><AlgorithmPanel controller={controller} graph={state.graph} snapshot={snapshot} editing={editing} onExit={() => controller.exit()} />
          <div className={`editor-only ${editing ? '' : 'editing-disabled'}`}><section className="panel-section"><h2>Tools</h2><div className="tools-list">{TOOL_DATA.map((tool) => <button key={tool.id} aria-pressed={state.tool === tool.id} onClick={() => setTool(store, tool.id)}><kbd>{tool.key}</kbd>{tool.label}</button>)}</div></section><SelectedPanel graph={state.graph} selection={state.selection} store={store} editing={editing} /><p className="help-copy">Wheel: zoom. Drag empty space (or Space + drag, or middle button): pan.<br />Delete / Backspace removes the selection. Esc cancels.</p></div>
          {compact && <div className="mobile-traces"><TraceDetails graph={state.graph} snapshot={snapshot} /></div>}
        </div><button className="collapse-toggle" onClick={() => mobile ? setDrawer(false) : setLeftCollapsed(!leftCollapsed)} aria-label={mobile ? 'Close tools panel' : leftCollapsed ? 'Expand algorithm panel' : 'Collapse algorithm panel'}>{mobile ? 'Close' : leftCollapsed ? '›' : '‹'}</button>
      </aside>
      {!leftCollapsed && <div className="resize-handle" role="separator" aria-label="Resize algorithm panel" aria-valuemin={250} aria-valuemax={Math.round(Math.min(440, (window.innerWidth - 220) / 2))} aria-valuenow={Math.round(leftWidth)} tabIndex={0} onKeyDown={(e) => { if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') { e.preventDefault(); const max = Math.min(440, (window.innerWidth - 220) / 2); setLeftWidth(Math.max(250, Math.min(max, leftWidth + (e.key === 'ArrowRight' ? 12 : -12)))); } }} onPointerDown={(e) => resizePanel(leftWidth, 1, 250, Math.min(440, (window.innerWidth - 220) / 2), setLeftWidth, e)} />}
      <main className="canvas-stage"><GraphCanvas canvasRef={canvasRef} store={store} snapshot={snapshot} controller={controller} legend /></main>
      {!rightCollapsed && <div className="resize-handle right-resize" role="separator" aria-label="Resize playback panel" aria-valuemin={270} aria-valuemax={Math.round(Math.min(440, (window.innerWidth - 220) / 2))} aria-valuenow={Math.round(rightWidth)} tabIndex={0} onKeyDown={(e) => { if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') { e.preventDefault(); const max = Math.min(440, (window.innerWidth - 220) / 2); setRightWidth(Math.max(270, Math.min(max, rightWidth + (e.key === 'ArrowLeft' ? 12 : -12)))); } }} onPointerDown={(e) => resizePanel(rightWidth, -1, 270, Math.min(440, (window.innerWidth - 220) / 2), setRightWidth, e)} />}
      <aside className="right-panel"><div className="right-heading"><h2>Playback</h2><button onClick={() => setRightCollapsed(!rightCollapsed)} aria-label={rightCollapsed ? 'Expand playback panel' : 'Collapse playback panel'}>{rightCollapsed ? '‹' : '›'}</button></div><PlaybackControls snapshot={snapshot} controller={controller} /><div className="trace-scroll"><TraceDetails graph={state.graph} snapshot={snapshot} /></div></aside>
    </div>
    <footer className="status-bar"><span aria-live="polite" title={!editing ? 'Playback: drag to pan, scroll to zoom. Back to edit to change the graph.' : state.message?.text ?? HINTS[state.tool]} className={editing && state.message?.kind === 'error' ? 'status-error' : editing && state.message ? 'status-success' : ''}>{!editing ? 'Playback: drag to pan, scroll to zoom. Back to edit to change the graph.' : state.message?.text ?? HINTS[state.tool]}</span><div className="tool-dock" role="toolbar" aria-label="Canvas tools">{TOOL_DATA.map((tool) => <button key={tool.id} disabled={!editing} aria-pressed={state.tool === tool.id} title={tool.label} onClick={() => setTool(store, tool.id)}><kbd>{tool.key}</kbd><span>{tool.label}</span></button>)}</div><span className="status-count">{state.graph.nodes.length} nodes, {state.graph.edges.length} edges · {Math.round(zoom * 100)}%</span></footer>
    {mobile && <div className={`drawer-scrim ${drawer ? 'visible' : ''}`} onClick={() => setDrawer(false)} />}
  </div>;
}

export function AppRouter() { return <Routes><Route path="/" element={<LogicCanvasApp />} /><Route path="*" element={<Navigate to="/" replace />} /></Routes>; }
