import type { EdgeId, NodeId } from '../graph/types';
import type { GraphView } from '../graph/graph-view';

export type Category = 'traversal' | 'shortest-path' | 'all-pairs' | 'mst' | 'tsp';
export type PanelKind = 'frontier' | 'matrix' | 'union-find' | 'tour' | 'log';

export interface PseudoLine {
  key: string;
  text: string;
  indent: number;
  silent?: boolean;
}

export interface Requirements {
  graph: 'any' | 'directed' | 'undirected';
  weights: 'any' | 'non-negative' | 'ignored';
  source: 'required' | 'none';
  target: 'required' | 'optional' | 'none';
  maxNodes?: number;
  connected?: boolean;
}

export type ParamSpec =
  | { key: string; label: string; kind: 'node'; role: 'source' | 'target' }
  | { key: string; label: string; kind: 'number'; min: number; max: number; step: number }
  | { key: string; label: string; kind: 'choice'; options: { value: string; label: string }[] }
  | { key: string; label: string; kind: 'seed' };

export interface StatSpec {
  key: string;
  label: string;
  kind: 'counter' | 'gauge';
}

export interface Rng {
  readonly seed: number;
  next(): number;
  int(n: number): number;
}

export interface RunContext {
  rng: Rng;
  params: Readonly<Record<string, unknown>>;
}

export interface AlgorithmModule<P extends Record<string, unknown> = Record<string, unknown>> {
  id: string;
  name: string;
  category: Category;
  pseudocode: PseudoLine[];
  params: ParamSpec[];
  defaults: P;
  requires: Requirements;
  stats: StatSpec[];
  frontier?: 'queue' | 'stack' | 'priority-queue';
  panels: PanelKind[];
  run(g: GraphView, params: P, ctx: RunContext): Generator<Step, AlgoResult, void>;
}

export interface Step {
  line: string;
  events: VizEvent[];
  stats?: Record<string, number>;
  note?: string;
}

export type NodeVisual = 'idle' | 'frontier' | 'current' | 'visited' | 'settled';
export type EdgeVisual =
  | 'idle' | 'considering' | 'relaxed' | 'tree' | 'rejected' | 'path' | 'tour' | 'candidate';
export type FrontierItem = { kind: 'node'; id: NodeId } | { kind: 'edge'; id: EdgeId };

export type VizEvent =
  | { t: 'node'; id: NodeId; state: NodeVisual }
  | { t: 'node-label'; id: NodeId; text: string }
  | { t: 'edge'; id: EdgeId; state: EdgeVisual }
  | { t: 'parent'; node: NodeId; parent: NodeId | null; via: EdgeId | null }
  | { t: 'relax'; edge: EdgeId; from: NodeId; to: NodeId;
      oldDist: number; candidate: number; improved: boolean }
  | { t: 'push'; seq: number; item: FrontierItem; key?: number }
  | { t: 'pop'; seq: number; item: FrontierItem; key?: number; stale?: boolean }
  | { t: 'phase'; name: string; index: number; of?: number }
  | { t: 'negative-cycle'; nodes: NodeId[]; edges: EdgeId[] }
  | { t: 'matrix-init'; id: string; rows: string[]; cols: string[]; values: number[][] }
  | { t: 'matrix-cell'; id: string; row: number; col: number; old: number; value: number; via?: NodeId }
  | { t: 'matrix-focus'; id: string; row?: number; col?: number; k?: number }
  | { t: 'mst-accept'; edge: EdgeId; total: number }
  | { t: 'mst-reject'; edge: EdgeId; reason: 'cycle' | 'both-in-tree' }
  | { t: 'uf-find'; node: NodeId; root: NodeId; path: NodeId[] }
  | { t: 'uf-union'; a: NodeId; b: NodeId; newRoot: NodeId }
  | { t: 'tour'; role: 'current' | 'best' | 'candidate'; nodes: NodeId[]; cost: number }
  | { t: 'two-opt'; i: number; j: number; delta: number; accepted: boolean }
  | { t: 'anneal'; iteration: number; temperature: number; delta: number;
      acceptProbability: number; draw: number; accepted: boolean }
  | { t: 'dp-cell'; table: string; subset: number; end: NodeId; value: number; from?: NodeId }
  | { t: 'path'; nodes: NodeId[]; edges: EdgeId[]; cost: number }
  | { t: 'gauge'; key: string; value: number }
  | { t: 'message'; level: 'info' | 'warn'; text: string };

export interface AlgoResult {
  summary: string;
  path?: { nodes: NodeId[]; edges: EdgeId[]; cost: number };
  tree?: { edges: EdgeId[]; cost: number };
  tour?: { nodes: NodeId[]; cost: number };
  distances?: Record<NodeId, number>;
  negativeCycle?: { nodes: NodeId[]; edges: EdgeId[] };
}

export interface VisualState {
  index: number;
  line: string | null;
  nodes: Record<NodeId, { state: NodeVisual; label?: string; parent?: NodeId | null }>;
  edges: Record<EdgeId, EdgeVisual>;
  frontier: { seq: number; item: FrontierItem; key?: number }[];
  phase?: { name: string; index: number; of?: number };
  matrices: Record<string, {
    rows: string[];
    cols: string[];
    values: number[][];
    focus?: { row?: number; col?: number; k?: number };
  }>;
  unionFind: Record<NodeId, NodeId>;
  tours: Partial<Record<'current' | 'best' | 'candidate', { nodes: NodeId[]; cost: number }>>;
  path?: { nodes: NodeId[]; edges: EdgeId[]; cost: number };
  negativeCycle?: { nodes: NodeId[]; edges: EdgeId[] };
  stats: Record<string, number>;
  log: { index: number; level: 'info' | 'warn'; text: string }[];
}

export interface Keyframe {
  index: number;
  state: VisualState;
}

export interface Trace {
  algorithmId: string;
  params: Record<string, unknown>;
  seed: number;
  graphHash: string;
  steps: Step[];
  totalSteps: number;
  truncated: boolean;
  result: AlgoResult;
  meta: Record<string, string | number>;
  keyframes: Keyframe[];
}
