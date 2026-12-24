import { describe, expect, it, vi } from 'vitest';
import type { Graph } from '../graph/types';
import { createGraphView } from '../graph/graph-view';
import { bfs } from '../../algorithms/bfs';
import { TracePlayer } from './player';
import { record } from './recorder';
import { stateAt } from './seek';

const graph: Graph = {
  directed: false, coordSpace: { kind: 'canvas' }, meta: { name: 'chain', source: 'editor' },
  nodes: Array.from({ length: 30 }, (_, i) => ({ id: String(i), label: String(i), pos: { x: i, y: 0 } })),
  edges: Array.from({ length: 29 }, (_, i) => ({ id: 'e' + i, from: String(i), to: String(i + 1), weight: 1 })),
};

describe('TracePlayer', () => {
  it('navigates and restores the same states as replay across keyframes', () => {
    const trace = record(bfs, createGraphView(graph), { source: '0', target: '29' }, { seed: 1 });
    const player = new TracePlayer(trace);
    expect(trace.keyframes.length).toBeGreaterThan(1);
    expect(player.index).toBe(-1);
    player.next();
    expect(player.state()).toEqual(stateAt(trace, 0));
    player.seek(70);
    expect(player.state()).toEqual(stateAt(trace, 70));
    player.prev();
    expect(player.state()).toEqual(stateAt(trace, 69));
    player.toEnd();
    expect(player.index).toBe(trace.steps.length - 1);
    player.toStart();
    expect(player.state()).toEqual(stateAt(trace, -1));
  });

  it('clamps navigation and notifies only on changes until unsubscribed', () => {
    const trace = record(bfs, createGraphView(graph), { source: '0' }, { seed: 1 });
    const player = new TracePlayer(trace);
    const listener = vi.fn();
    const unsubscribe = player.subscribe(listener);
    player.prev();
    player.seek(2.9);
    player.seek(Infinity);
    player.next();
    player.seek(NaN);
    player.seek(-Infinity);
    expect(listener).toHaveBeenCalledTimes(3);
    expect(player.index).toBe(-1);
    unsubscribe();
    player.next();
    expect(listener).toHaveBeenCalledTimes(3);
  });

  it('stays before the first step when the stored trace is empty', () => {
    const trace = record(bfs, createGraphView(graph), { source: '0' }, { seed: 1, maxSteps: 0 });
    const player = new TracePlayer(trace);
    player.next();
    player.toEnd();
    expect(player.index).toBe(-1);
  });

  it('shows only log lines through the current step after seeking backward', () => {
    const trace = record(bfs, createGraphView(graph), { source: '0', target: '29' }, { seed: 1 });
    const loggedSteps = trace.steps.flatMap((step, index) => step.note === undefined ? [] : [index]);
    const selected = loggedSteps[15]!;
    const player = new TracePlayer(trace);
    player.toEnd();
    player.seek(selected);
    const visible = player.state().log.slice(-5);
    expect(visible.length).toBeLessThanOrEqual(5);
    expect(visible.at(-1)?.index).toBe(selected);
    expect(player.state().log).toEqual(trace.steps.slice(0, selected + 1).flatMap((step, index) =>
      step.note === undefined ? [] : [{ index, level: 'info', text: step.note }]));
    player.prev();
    expect(player.state().log).toEqual(trace.steps.slice(0, player.index + 1).flatMap((step, index) =>
      step.note === undefined ? [] : [{ index, level: 'info', text: step.note }]));
  });
});
