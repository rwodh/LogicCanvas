import { describe, expect, it, vi } from 'vitest';
import { bfs } from '../algorithms/bfs';
import { dijkstra } from '../algorithms/dijkstra';
import type { Graph } from '../core/graph/types';
import { delayForSpeed, PlaybackPlayer, runAlgorithm, runProblems, traceMatchesGraph, type Schedule } from './playback';

const graph: Graph = {
  directed: false, coordSpace: { kind: 'canvas' }, meta: { name: 'test', source: 'editor' },
  nodes: ['a', 'b', 'c'].map((id, x) => ({ id, label: id, pos: { x, y: 0 } })),
  edges: [{ id: 'ab', from: 'a', to: 'b', weight: 2 }], start: 'a', end: 'b',
};

describe('run preparation', () => {
  it('uses graph markers and respects explicit node choices', () => {
    const outcome = runAlgorithm(dijkstra, graph, {});
    expect(outcome.trace?.params).toMatchObject({ source: 'a', target: 'b' });
    expect(runAlgorithm(bfs, graph, { source: 'c' }).trace?.params.source).toBe('c');
  });

  it('reports requirements and recorder errors without throwing', () => {
    const negative = { ...graph, edges: [{ ...graph.edges[0]!, weight: -1 }] };
    expect(runProblems(dijkstra, negative, {})).toContain('Edge weights must be non-negative.');
    expect(runAlgorithm(dijkstra, negative, {}).problems).toContain('Edge weights must be non-negative.');
    const broken = { ...bfs, *run(): ReturnType<typeof bfs.run> { throw new Error('Recorder failed'); } };
    expect(runAlgorithm(broken, graph, {}).problems).toEqual(['Recorder failed']);
  });

  it('keeps a valid trace when the instrumented clock fails', () => {
    const outcome = runAlgorithm(bfs, graph, {}, () => { throw new Error('Clock unavailable'); });
    expect(outcome.trace?.steps.length).toBeGreaterThan(0);
    expect(outcome.instrumentedMs).toBeNull();
  });

  it('invalidates changes to graph content, including markers and positions', () => {
    const trace = runAlgorithm(bfs, graph, {}).trace!;
    expect(traceMatchesGraph(trace, { ...graph })).toBe(true);
    expect(traceMatchesGraph(trace, { ...graph, end: 'c' })).toBe(false);
    expect(traceMatchesGraph(trace, { ...graph, nodes: graph.nodes.map((n) => ({ ...n, pos: { x: 5, y: 0 } })) })).toBe(false);
  });
});

describe('playback timing', () => {
  it('maps supported speeds and rejects unknown speeds', () => {
    expect(delayForSpeed(0.5)).toBe(2000);
    expect(delayForSpeed(8)).toBe(125);
    expect(() => delayForSpeed(0)).toThrow(RangeError);
  });

  it('pauses, reschedules at a new speed and stops at the last step', () => {
    const trace = runAlgorithm(bfs, graph, {}).trace!;
    const pending = new Map<number, () => void>();
    const delays: number[] = [];
    let id = 0;
    const schedule: Schedule = (callback, delay) => {
      const key = ++id;
      pending.set(key, callback);
      delays.push(delay);
      return () => { pending.delete(key); };
    };
    const tick = (): void => {
      const entry = pending.entries().next().value as [number, () => void] | undefined;
      if (!entry) throw new Error('No scheduled tick');
      pending.delete(entry[0]);
      entry[1]();
    };
    const changed = vi.fn();
    const player = new PlaybackPlayer(trace, changed, schedule);
    player.play(2);
    tick();
    expect(player.index).toBe(0);
    player.pause();
    expect(pending.size).toBe(0);
    player.play(4);
    player.play(8);
    expect(delays.slice(-2)).toEqual([250, 125]);
    while (pending.size) tick();
    expect(player.index).toBe(trace.steps.length - 1);
    expect(player.playing).toBe(false);
    player.play(1);
    expect(pending.size).toBe(0);
    expect(changed).toHaveBeenCalled();
  });
});
