import { describe, expect, it } from 'vitest';
import { PriorityQueue } from './priority-queue';

describe('PriorityQueue', () => {
  it('pops by key and then by insertion sequence, including after heap changes', () => {
    const queue = new PriorityQueue<string>();
    expect(queue.pop()).toBeUndefined();
    expect(queue.push('late', 8)).toBe(0);
    expect(queue.push('first tie', 2)).toBe(1);
    expect(queue.push('second tie', 2)).toBe(2);
    expect(queue.push('minimum', -1)).toBe(3);
    expect(queue.pop()).toEqual({ value: 'minimum', key: -1, seq: 3 });
    expect(queue.push('third tie', 2)).toBe(4);
    expect(queue.pop()).toEqual({ value: 'first tie', key: 2, seq: 1 });
    expect(queue.pop()).toEqual({ value: 'second tie', key: 2, seq: 2 });
    expect(queue.pop()).toEqual({ value: 'third tie', key: 2, seq: 4 });
    expect(queue.pop()).toEqual({ value: 'late', key: 8, seq: 0 });
    expect(queue.size).toBe(0);
    expect(queue.pop()).toBeUndefined();
  });

  it('rejects non-finite priorities without consuming a sequence number', () => {
    const queue = new PriorityQueue<string>();
    expect(() => queue.push('bad', Infinity)).toThrow(RangeError);
    expect(() => queue.push('bad', NaN)).toThrow(RangeError);
    expect(queue.push('ok', 0)).toBe(0);
  });
});
