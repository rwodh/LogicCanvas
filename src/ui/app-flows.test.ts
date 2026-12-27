import { describe, expect, it, vi } from 'vitest';
import { createGraph, addEdge, addNode, type Graph } from '../core/graph';
import { serializeGraph } from '../io/json';
import { createEditorStore } from './state';
import { createPlaybackViewFlow, directionChangeFlow, importGraphFlow, newGraphFlow, openGraphFlow, type AppFlowPorts } from './app-flows';

function graphWithNode(): Graph {
  let graph = createGraph('existing');
  const added = addNode(graph, { x: 10, y: 20 });
  if (!added.ok) throw new Error(added.error);
  graph = added.graph;
  const second = addNode(graph, { x: 40, y: 20 });
  if (!second.ok) throw new Error(second.error);
  graph = second.graph;
  const edge = addEdge(graph, graph.nodes[0]!.id, graph.nodes[1]!.id);
  if (!edge.ok) throw new Error(edge.error);
  return edge.graph;
}

function ports(overrides: Partial<AppFlowPorts> = {}): AppFlowPorts {
  return {
    confirmReplace: vi.fn(async () => false),
    confirmOpen: vi.fn(async () => false),
    report: vi.fn(async () => {}),
    readFile: vi.fn(async (file) => file.text()),
    download: vi.fn(),
    exitPlayback: vi.fn(),
    fitGraph: vi.fn(),
    fitEmpty: vi.fn(),
    ...overrides,
  };
}

describe('app flows', () => {
  it('leaves the graph alone when New confirmation is cancelled', async () => {
    const store = createEditorStore(graphWithNode());
    const graph = store.getState().graph;
    const deps = ports();
    await newGraphFlow(store, deps);
    expect(store.getState().graph).toBe(graph);
    expect(deps.exitPlayback).not.toHaveBeenCalled();
  });

  it('leaves the graph alone when Open confirmation is cancelled', async () => {
    const store = createEditorStore(graphWithNode());
    const graph = store.getState().graph;
    const deps = ports();
    const file = { name: 'next.json', text: async () => serializeGraph(graphWithNode()) };
    await openGraphFlow(store, file, deps);
    expect(store.getState().graph).toBe(graph);
    expect(deps.exitPlayback).not.toHaveBeenCalled();
  });

  it.each(['next.json', 'Import me.json'])('passes the Open title and label for %s', async (name) => {
    const store = createEditorStore(graphWithNode());
    const deps = ports({ confirmOpen: vi.fn(async () => true) });
    const file = { name, text: async () => serializeGraph(graphWithNode()) };
    await openGraphFlow(store, file, deps);
    expect(deps.confirmOpen).toHaveBeenCalledWith(`Open ${name}?`, 'Open', expect.any(Array), []);
  });

  it('passes the Import title and label through the confirmation port', async () => {
    const store = createEditorStore(graphWithNode());
    const deps = ports({ confirmOpen: vi.fn(async () => true) });
    const file = { name: 'sample.map', text: async () => 'a b 1' };
    await importGraphFlow([file], store, deps);
    expect(deps.confirmOpen).toHaveBeenCalledWith('Import sample.map?', 'Import', expect.any(Array), expect.any(Array));
  });

  it('fits on Run and restores the old view on Back only when the graph is unchanged', () => {
    let graph = graphWithNode();
    let viewport = { panX: 13, panY: 19, zoom: 2 };
    let playing = false;
    const frames: (() => void)[] = [];
    const setViewport = vi.fn((next: Readonly<typeof viewport>) => { viewport = next as typeof viewport; });
    const fitGraph = vi.fn(() => ({ panX: 42, panY: 51, zoom: 1.5 }));
    const sync = createPlaybackViewFlow({
      getGraph: () => graph,
      getViewport: () => viewport,
      setViewport,
      canvasSize: () => ({ width: 800, height: 600 }),
      fitGraph,
      scheduleFrame: (callback) => frames.push(callback),
      isPlaying: () => playing,
    });
    sync(true);
    playing = true;
    frames.shift()!();
    expect(fitGraph).toHaveBeenCalledWith(graph.nodes, 800, 600);
    expect(viewport).toEqual({ panX: 42, panY: 51, zoom: 1.5 });
    playing = false;
    sync(false);
    frames.shift()!();
    expect(viewport).toEqual({ panX: 13, panY: 19, zoom: 2 });

    sync(true);
    playing = true;
    frames.shift()!();
    graph = { ...graph, directed: true };
    playing = false;
    sync(false);
    frames.shift()!();
    expect(viewport).not.toEqual({ panX: 13, panY: 19, zoom: 2 });
  });

  it('keeps direction and graph unchanged when conversion is cancelled', async () => {
    const store = createEditorStore(graphWithNode());
    const graph = store.getState().graph;
    const restoreDirectionControl = vi.fn();
    await directionChangeFlow(store, true, {
      confirmDirection: async () => false,
      report: vi.fn(async () => {}),
      restoreDirectionControl,
    });
    expect(store.getState().graph).toBe(graph);
    expect(restoreDirectionControl).toHaveBeenCalledOnce();
  });
});
