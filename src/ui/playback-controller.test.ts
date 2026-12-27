import { describe, expect, it, vi } from 'vitest';
import { bfs } from '../algorithms/bfs';
import { createGraph, addNode, addEdge, type Graph } from '../core/graph';
import { PlaybackController, type PlaybackSnapshot } from './playback-controller';
import type { Schedule } from './playback';

function sampleGraph(): Graph {
  let graph = createGraph('controller');
  const first = addNode(graph, { x: 0, y: 0 });
  if (!first.ok) throw new Error(first.error);
  graph = first.graph;
  const second = addNode(graph, { x: 20, y: 0 });
  if (!second.ok) throw new Error(second.error);
  graph = second.graph;
  const edge = addEdge(graph, graph.nodes[0]!.id, graph.nodes[1]!.id);
  if (!edge.ok) throw new Error(edge.error);
  graph = edge.graph;
  return { ...graph, start: graph.nodes[0]!.id };
}

function scheduled() {
  const queue: (() => void)[] = [];
  const schedule: Schedule = (callback) => {
    queue.push(callback);
    return () => { const index = queue.indexOf(callback); if (index >= 0) queue.splice(index, 1); };
  };
  return { schedule, queue };
}

describe('PlaybackController external store', () => {
  it('keeps snapshot identity until state changes and versions each change', () => {
    const { schedule } = scheduled();
    const controller = new PlaybackController(sampleGraph(), { schedule });
    const initial = controller.getSnapshot();
    expect(controller.getSnapshot()).toBe(initial);
    controller.setParams({});
    expect(controller.getSnapshot()).toBe(initial);
    controller.run(4);
    const started = controller.getSnapshot();
    expect(started).not.toBe(initial);
    expect(started.version).toBeGreaterThan(initial.version);
    controller.setSpeed(8);
    expect(controller.getSnapshot().speed).toBe(8);
    expect(controller.getSnapshot().version).toBeGreaterThan(started.version);
    controller.next();
    const stepped = controller.getSnapshot();
    expect(stepped).not.toBe(started);
    expect(stepped.version).toBeGreaterThan(started.version);
    expect(stepped.index).toBe(0);
  });

  it('calls onRun only after a run has produced a trace', () => {
    const onRun = vi.fn();
    const valid = new PlaybackController(sampleGraph(), { schedule: scheduled().schedule, onRun });
    valid.run(4);
    expect(valid.getSnapshot().trace).not.toBeNull();
    expect(onRun).toHaveBeenCalledOnce();

    const invalid = new PlaybackController(createGraph('empty'), { schedule: scheduled().schedule, onRun });
    invalid.run(4);
    expect(invalid.getSnapshot().trace).toBeNull();
    expect(onRun).toHaveBeenCalledOnce();
  });

  it('keeps a matching trace, resets parameters on graph identity changes, and drops mismatches', () => {
    const original = sampleGraph();
    const controller = new PlaybackController(original, { schedule: scheduled().schedule });
    controller.run(4);
    const trace = controller.getSnapshot().trace;
    controller.setParams({ source: original.nodes[1]!.id });
    const same = { ...original, nodes: original.nodes.map((node) => ({ ...node, pos: { ...node.pos } })) };
    controller.syncGraph(same);
    expect(controller.getSnapshot().trace).toBe(trace);
    expect(controller.getSnapshot().params).toEqual({});
    const changed = { ...same, directed: true };
    controller.syncGraph(changed);
    expect(controller.getSnapshot().trace).toBeNull();
  });

  it('drops a trace when the algorithm changes and Play at end restarts at index -1', () => {
    const { schedule } = scheduled();
    const controller = new PlaybackController(sampleGraph(), { schedule });
    controller.run(4);
    const active: PlaybackSnapshot = controller.getSnapshot();
    expect(active.trace?.algorithmId).toBe(bfs.id);
    controller.seek(active.count - 1);
    expect(controller.getSnapshot().index).toBe(active.count - 1);
    controller.toggle(4);
    expect(controller.getSnapshot().index).toBe(-1);
    controller.setAlgorithm('dijkstra');
    expect(controller.getSnapshot().trace).toBeNull();
  });
});
