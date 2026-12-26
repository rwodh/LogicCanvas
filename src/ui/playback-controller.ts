import { algorithmRegistry } from '../algorithms/registry';
import type { AlgorithmModule, Trace, VisualState } from '../core/engine/types';
import type { Graph } from '../core/graph/types';
import { PLAYBACK_SPEEDS, PlaybackPlayer, runAlgorithm, runProblems, traceMatchesGraph, type Schedule } from './playback';

export interface PlaybackSnapshot {
  readonly version: number;
  readonly algorithm: AlgorithmModule;
  readonly params: Readonly<Record<string, unknown>>;
  readonly trace: Trace | null;
  readonly state: Readonly<VisualState> | null;
  readonly index: number;
  readonly count: number;
  readonly playing: boolean;
  readonly speed: number;
  readonly problems: readonly string[];
  readonly runError: readonly string[];
  readonly instrumentedMs: number | null;
}

export interface PlaybackControllerOptions {
  schedule?: Schedule;
  onRun?: () => void;
}

export class PlaybackController {
  private graph: Graph;
  private algorithmValue: AlgorithmModule = algorithmRegistry[0]!;
  private paramsValue: Record<string, unknown> = {};
  private active: PlaybackPlayer | null = null;
  private instrumentedMs: number | null = null;
  private runError: string[] = [];
  private speedValue = 4;
  private listeners = new Set<() => void>();
  private version = 0;
  private snapshot: PlaybackSnapshot;

  constructor(graph: Graph, private readonly options: PlaybackControllerOptions = {}) {
    this.graph = graph;
    this.validate();
    this.snapshot = this.createSnapshot();
  }

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  getSnapshot = (): PlaybackSnapshot => this.snapshot;

  syncGraph(graph: Graph): void {
    if (graph === this.graph) return;
    const keepTrace = this.active !== null && traceMatchesGraph(this.active.trace, graph);
    this.graph = graph;
    this.paramsValue = {};
    this.runError = [];
    this.validate();
    if (this.active && !keepTrace) this.clearActive();
    this.publish();
  }

  setAlgorithm(id: string): void {
    const selected = algorithmRegistry.find((item) => item.id === id);
    if (!selected || selected === this.algorithmValue) return;
    this.clearActive();
    this.algorithmValue = selected;
    this.paramsValue = {};
    this.runError = [];
    this.validate();
    this.publish();
  }

  setParams(params: Record<string, unknown>): void {
    if (Object.keys(params).length === Object.keys(this.paramsValue).length
      && Object.entries(params).every(([key, value]) => Object.is(this.paramsValue[key], value))) return;
    this.paramsValue = { ...params };
    this.runError = [];
    this.validate();
    this.publish();
  }

  run(speed: number): void {
    this.speedValue = speed;
    const outcome = runAlgorithm(this.algorithmValue, this.graph, this.paramsValue);
    if (!outcome.trace) {
      this.runError = outcome.problems.filter((problem) => !this.snapshot.problems.includes(problem));
      this.publish();
      return;
    }
    this.clearActive();
    this.runError = [];
    const player = new PlaybackPlayer(outcome.trace, () => {
      if (this.active === player) this.publish();
    }, this.options.schedule);
    this.active = player;
    this.instrumentedMs = outcome.instrumentedMs;
    player.subscribe(() => this.publish());
    this.options.onRun?.();
    player.play(speed);
    this.publish();
  }

  exit(): void {
    if (!this.active && this.runError.length === 0) return;
    this.clearActive();
    this.runError = [];
    this.publish();
  }

  reset(): void { this.active?.pause(); this.active?.toStart(); }
  previous(): void { this.active?.pause(); this.active?.prev(); }
  next(): void { this.active?.pause(); this.active?.next(); }

  play(speed: number): void {
    const player = this.active;
    if (!player) return;
    if (player.index === player.trace.steps.length - 1) player.toStart();
    player.play(speed);
  }

  pause(): void { this.active?.pause(); }

  toggle(speed: number): void {
    const player = this.active;
    if (!player) return;
    if (player.playing) player.pause();
    else this.play(speed);
  }

  seek(index: number): void {
    this.active?.pause();
    this.active?.seek(index);
  }

  setSpeed(speed: number): void {
    if (speed === this.speedValue) return;
    this.speedValue = speed;
    if (this.active?.playing) this.active.play(speed);
    this.publish();
  }

  canEdit(): boolean { return this.active === null; }

  private validate(): void {
    this.runError = [];
    this.problems = runProblems(this.algorithmValue, this.graph, this.paramsValue);
  }
  private problems: string[] = [];

  private clearActive(): void {
    const old = this.active;
    this.active = null;
    this.instrumentedMs = null;
    old?.pause();
  }

  private createSnapshot(): PlaybackSnapshot {
    return {
      version: this.version,
      algorithm: this.algorithmValue,
      params: this.paramsValue,
      trace: this.active?.trace ?? null,
      state: this.active?.state() ?? null,
      index: this.active?.index ?? -1,
      count: this.active?.trace.steps.length ?? 0,
      playing: this.active?.playing ?? false,
      speed: this.speedValue,
      problems: [...this.problems],
      runError: [...this.runError],
      instrumentedMs: this.instrumentedMs,
    };
  }

  private publish(): void {
    this.version += 1;
    this.snapshot = this.createSnapshot();
    for (const listener of [...this.listeners]) listener();
  }
}

export { PLAYBACK_SPEEDS };
