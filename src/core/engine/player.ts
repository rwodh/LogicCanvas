import { stateAt } from './seek';
import { apply } from './reducer';
import type { Trace, VisualState } from './types';

/** Navigation is implemented in core. Playback scheduling belongs to the caller. */
export interface Player {
  readonly trace: Trace;
  readonly index: number;
  state(): Readonly<VisualState>;
  next(): void;
  prev(): void;
  seek(index: number): void;
  toStart(): void;
  toEnd(): void;
  play(stepsPerSecond: number): void;
  pause(): void;
  subscribe(listener: (state: Readonly<VisualState>) => void): () => void;
}

export class TracePlayer implements Omit<Player, 'play' | 'pause'> {
  private current: VisualState;
  private readonly listeners = new Set<(state: Readonly<VisualState>) => void>();

  constructor(readonly trace: Trace) {
    this.current = stateAt(trace, -1);
  }

  get index(): number { return this.current.index; }
  state(): Readonly<VisualState> { return this.current; }

  seek(index: number): void {
    const last = this.trace.steps.length - 1;
    const requested = Number.isNaN(index) ? -1 : Math.trunc(index);
    const next = Math.max(-1, Math.min(last, requested));
    if (next === this.index) return;
    if (next === this.index + 1) {
      const step = this.trace.steps[next];
      if (!step) throw new Error('Trace is missing step ' + next + '.');
      apply(this.current, step, next);
    } else {
      this.current = stateAt(this.trace, next);
    }
    for (const listener of [...this.listeners]) listener(this.current);
  }

  next(): void { this.seek(this.index + 1); }
  prev(): void { this.seek(this.index - 1); }
  toStart(): void { this.seek(-1); }
  toEnd(): void { this.seek(this.trace.steps.length - 1); }

  subscribe(listener: (state: Readonly<VisualState>) => void): () => void {
    this.listeners.add(listener);
    return () => { this.listeners.delete(listener); };
  }
}
