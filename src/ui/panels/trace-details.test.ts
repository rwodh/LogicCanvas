import { describe, expect, it } from 'vitest';
import { bfs } from '../../algorithms/bfs';
import { dijkstra } from '../../algorithms/dijkstra';
import { formatDisplayNumber, formatDisplayText } from '../../core/engine/format-number';
import type { Trace, VisualState } from '../../core/engine/types';
import type { Graph } from '../../core/graph/types';
import { createTraceViewModel, formatFrontierEntry, formatInstrumentedTime, formatResultSummary, isOutdatedFrontierEntry, orderFrontier } from '../trace-view-model';

const entries = [
  { seq: 0, item: { kind: 'node' as const, id: 'a' }, key: 5 },
  { seq: 1, item: { kind: 'node' as const, id: 'b' }, key: 2 },
  { seq: 2, item: { kind: 'node' as const, id: 'a' }, key: 1 },
  { seq: 3, item: { kind: 'node' as const, id: 'c' }, key: 2 },
];

describe('frontier display order', () => {
  it('shows queue front first by insertion order', () => {
    expect(orderFrontier('queue', entries).map((entry) => entry.seq)).toEqual([0, 1, 2, 3]);
  });

  it('shows stack top first by most recent insertion', () => {
    expect(orderFrontier('stack', entries).map((entry) => entry.seq)).toEqual([3, 2, 1, 0]);
  });

  it('shows priority keys first and insertion order for equal keys', () => {
    expect(orderFrontier('priority-queue', entries).map((entry) => entry.seq)).toEqual([2, 1, 3, 0]);
    expect(isOutdatedFrontierEntry(entries[0]!, entries)).toBe(true);
    expect(isOutdatedFrontierEntry(entries[2]!, entries)).toBe(false);
  });

  it('formats displayed priority keys without changing their stored value', () => {
    const graph: Graph = {
      directed: true, coordSpace: { kind: 'canvas' }, meta: { name: 'labels', source: 'editor' },
      nodes: [{ id: 'a', label: 'Admin', pos: { x: 0, y: 0 } }], edges: [],
    };
    const entry = { seq: 0, item: { kind: 'node' as const, id: 'a' }, key: 0.1 + 0.2 };
    expect(formatFrontierEntry(graph, entry)).toBe('Admin (key 0.3)');
    expect(entry.key).toBe(0.1 + 0.2);
  });
});

describe('step log and instrumented time display', () => {
  it('does not present coarse sub-0.1 ms timings as zero', () => {
    expect(formatInstrumentedTime(0)).toBe('< 0.1 ms');
    expect(formatInstrumentedTime(0.08)).toBe('< 0.1 ms');
    expect(formatInstrumentedTime(12.34)).toBe('12.3 ms');
    expect(formatInstrumentedTime(null)).toBe('Unavailable');
  });

  it('formats display numbers to four decimals without changing stored values', () => {
    expect(formatDisplayNumber(0.1 + 0.2)).toBe('0.3');
    expect(formatDisplayNumber(1.23456)).toBe('1.2346');
    expect(formatDisplayNumber(2.5)).toBe('2.5');
    expect(formatDisplayText('0.30000000000000004')).toBe('0.3');
    expect(formatDisplayText('d=1, f=4')).toBe('d=1, f=4');
  });

  it('formats path summary numbers for display and leaves trace results untouched', () => {
    const trace = {
      result: {
        summary: 'a → b, cost 0.30000000000000004',
        path: { nodes: ['a', 'b'], edges: ['ab'], cost: 0.1 + 0.2 },
      },
    } as Trace;
    expect(formatResultSummary(trace)).toBe('a → b, cost 0.3');
    expect(trace.result.summary).toBe('a → b, cost 0.30000000000000004');
    expect(trace.result.path?.cost).toBe(0.1 + 0.2);
  });
});

describe('trace view model', () => {
  it('builds pseudocode, stats, result and truncation data without DOM access', () => {
    const trace = { steps: [{}, {}], totalSteps: 3, truncated: true,
      result: { summary: 'Visited 2 nodes' } } as Trace;
    const state = { index: 1, line: bfs.pseudocode[0]!.key,
      stats: Object.fromEntries(bfs.stats.map((stat) => [stat.key, 2])), frontier: [], log: [] } as unknown as VisualState;
    const model = createTraceViewModel(bfs, trace, state, {
      directed: false, coordSpace: { kind: 'canvas' }, meta: { name: 'vm', source: 'editor' }, nodes: [], edges: [],
    }, 0.04);
    expect(model.pseudocode.find((line) => line.active)?.key).toBe(bfs.pseudocode[0]!.key);
    expect(model.stats[0]?.value).toBe('2');
    expect(model.instrumentedTime).toBe('< 0.1 ms');
    expect(model.result).toBe('Result: Visited 2 nodes');
    expect(model.truncationNotice).toContain('2 of 3 steps');
  });

  it('limits ordered frontier and log rows, marking outdated entries and warn logs', () => {
    const graph: Graph = {
      directed: false, coordSpace: { kind: 'canvas' }, meta: { name: 'rows', source: 'editor' },
      nodes: [{ id: 'a', label: 'A', pos: { x: 0, y: 0 } }], edges: [],
    };
    const frontier = [
      { seq: 0, item: { kind: 'node' as const, id: 'a' }, key: 9 },
      { seq: 1, item: { kind: 'node' as const, id: 'a' }, key: 2 },
      ...Array.from({ length: 14 }, (_, index) => ({ seq: index + 2,
        item: { kind: 'node' as const, id: 'a' }, key: index + 10 })),
    ];
    const state = { index: 0, line: null, stats: {}, frontier,
      log: Array.from({ length: 35 }, (_, index) => ({ index, level: index === 34 ? 'warn' as const : 'info' as const,
        text: `line ${index}` })) } as VisualState;
    const model = createTraceViewModel(dijkstra, null, state, graph, null);
    expect(model.frontier).toHaveLength(12);
    expect(model.frontier[0]?.text).toBe('A (key 2)');
    expect(model.frontier.some((row) => row.outdated)).toBe(true);
    expect(model.frontierLimit).toContain('12 of 16');
    expect(model.log).toHaveLength(30);
    expect(model.log[0]?.text).toBe('line 5');
    expect(model.log.at(-1)?.warn).toBe(true);
    expect(model.logLimit).toContain('latest 30 of 35');
  });
});
