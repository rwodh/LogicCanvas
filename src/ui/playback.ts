import { checkRequirements, resolveParams } from '../core/engine/requirements';
import { record } from '../core/engine/recorder';
import { measure } from '../core/engine/measure';
import { TracePlayer, type Player } from '../core/engine/player';
import type { AlgorithmModule, Trace } from '../core/engine/types';
import { createGraphView } from '../core/graph/graph-view';
import { graphHash } from '../core/graph/hash';
import type { Graph } from '../core/graph/types';

export const PLAYBACK_SPEEDS = [0.5, 1, 2, 4, 8, 16, 32] as const;

export function delayForSpeed(speed: number): number {
  if (!PLAYBACK_SPEEDS.some((value) => value === speed)) throw new RangeError('Unknown playback speed.');
  return 1000 / speed;
}

export function runProblems(module: AlgorithmModule, graph: Graph, params: Record<string, unknown>): string[] {
  return checkRequirements(module, createGraphView(graph), params);
}

export type RunOutcome =
  | { trace: Trace; instrumentedMs: number | null; problems?: never }
  | { trace?: never; instrumentedMs?: never; problems: string[] };

/** Resolve editor markers and turn both requirement and recorder failures into sidebar messages. */
export function runAlgorithm(module: AlgorithmModule, graph: Graph, params: Record<string, unknown>,
  clock: () => number = () => performance.now()): RunOutcome {
  try {
    const view = createGraphView(graph);
    const resolved = resolveParams(module, view, params);
    const problems = checkRequirements(module, view, resolved);
    if (problems.length) return { problems };
    const trace = record(module, view, resolved, { seed: 1 });
    let instrumentedMs: number | null = null;
    try {
      instrumentedMs = measure(module, view, resolved, { seed: 1, clock });
    } catch {
      // Timing is diagnostic only; an unavailable clock must not block playback.
    }
    return { trace, instrumentedMs };
  } catch (error) {
    return { problems: [error instanceof Error ? error.message : String(error)] };
  }
}

export function traceMatchesGraph(trace: Trace, graph: Graph): boolean {
  return trace.graphHash === graphHash(graph);
}

/** Schedule one callback and return its cancellation function. */
export type Schedule = (callback: () => void, delay: number) => () => void;

const scheduleTimeout: Schedule = (callback, delay) => {
  const timer = globalThis.setTimeout(callback, delay);
  return () => globalThis.clearTimeout(timer);
};

/** The UI owns the clock. A supplied scheduler makes playback testable without real time. */
export class PlaybackPlayer extends TracePlayer implements Player {
  private cancel: (() => void) | null = null;
  private running = false;

  constructor(trace: Trace, private readonly onPlaybackChange: () => void,
    private readonly schedule: Schedule = scheduleTimeout) {
    super(trace);
  }

  get playing(): boolean { return this.running; }

  play(stepsPerSecond: number): void {
    const delay = delayForSpeed(stepsPerSecond);
    if (this.index >= this.trace.steps.length - 1) return;
    this.cancel?.();
    const wasRunning = this.running;
    this.running = true;
    const tick = (): void => {
      this.cancel = null;
      if (!this.running) return;
      this.next();
      if (!this.running) return;
      if (this.index >= this.trace.steps.length - 1) this.pause();
      else this.cancel = this.schedule(tick, delay);
    };
    this.cancel = this.schedule(tick, delay);
    if (!wasRunning) this.onPlaybackChange();
  }

  pause(): void {
    this.cancel?.();
    this.cancel = null;
    if (!this.running) return;
    this.running = false;
    this.onPlaybackChange();
  }
}
