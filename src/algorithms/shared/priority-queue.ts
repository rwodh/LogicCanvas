export interface PriorityEntry<T> {
  value: T;
  key: number;
  seq: number;
}

/** A binary min-heap with FIFO ordering for equal keys. */
export class PriorityQueue<T> {
  private readonly heap: PriorityEntry<T>[] = [];
  private nextSequence = 0;

  get size(): number {
    return this.heap.length;
  }

  push(value: T, key: number): number {
    if (!Number.isFinite(key)) throw new RangeError('Priority must be finite.');
    const entry = { value, key, seq: this.nextSequence++ };
    this.heap.push(entry);
    let index = this.heap.length - 1;
    while (index > 0) {
      const parent = Math.floor((index - 1) / 2);
      if (!this.before(this.heap[index]!, this.heap[parent]!)) break;
      [this.heap[index], this.heap[parent]] = [this.heap[parent]!, this.heap[index]!];
      index = parent;
    }
    return entry.seq;
  }

  pop(): PriorityEntry<T> | undefined {
    const first = this.heap[0];
    if (!first) return undefined;
    const last = this.heap.pop()!;
    if (this.heap.length > 0) {
      this.heap[0] = last;
      let index = 0;
      while (true) {
        const left = index * 2 + 1;
        const right = left + 1;
        let smallest = index;
        if (left < this.heap.length && this.before(this.heap[left]!, this.heap[smallest]!)) smallest = left;
        if (right < this.heap.length && this.before(this.heap[right]!, this.heap[smallest]!)) smallest = right;
        if (smallest === index) break;
        [this.heap[index], this.heap[smallest]] = [this.heap[smallest]!, this.heap[index]!];
        index = smallest;
      }
    }
    return first;
  }

  private before(a: PriorityEntry<T>, b: PriorityEntry<T>): boolean {
    return a.key < b.key || (a.key === b.key && a.seq < b.seq);
  }
}
