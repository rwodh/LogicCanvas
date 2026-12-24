import { describe, expect, it } from 'vitest';
import { formatDisplayNumber, formatDisplayText } from '../../core/engine/format-number';
import type { Trace } from '../../core/engine/types';
import type { Graph } from '../../core/graph/types';
import { formatFrontierEntry, formatInstrumentedTime, formatResultSummary, isOutdatedFrontierEntry, orderFrontier } from './trace-details';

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
