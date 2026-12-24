import type { GraphView } from '../graph/graph-view';
import type { AlgorithmModule, Step, VisualState, VizEvent } from './types';

/** Copy the plain data used by traces and states, including infinite distances. */
export function cloneValue<T>(value: T): T {
  if (Array.isArray(value)) return value.map((item: unknown) => cloneValue(item)) as T;
  if (value !== null && typeof value === 'object') {
    return Object.fromEntries(
      Object.entries(value).map(([key, item]) => [key, cloneValue(item)]),
    ) as T;
  }
  return value;
}

export function initialState(g: GraphView, m: AlgorithmModule): VisualState {
  const stats = Object.fromEntries(m.stats.map((stat) => [stat.key, 0]));
  return {
    index: -1,
    line: null,
    nodes: Object.fromEntries(g.graph.nodes.map((node) => [node.id, { state: 'idle' }])),
    edges: Object.fromEntries(g.graph.edges.map((edge) => [edge.id, 'idle'])),
    frontier: [],
    matrices: {},
    unionFind: Object.fromEntries(g.graph.nodes.map((node) => [node.id, node.id])),
    tours: {},
    stats: { ...stats, steps: 0, frontierSize: 0, maxFrontier: 0 },
    log: [],
  };
}

/** Collect only notes and message events from one step, preserving their event order. */
export function appendStepLog(s: VisualState, step: Step, index: number): void {
  for (const event of step.events) {
    if (event.t === 'message') s.log.push({ index, level: event.level, text: event.text });
  }
  if (step.note !== undefined) s.log.push({ index, level: 'info', text: step.note });
}

function node(s: VisualState, id: string): VisualState['nodes'][string] {
  const found = Object.hasOwn(s.nodes, id) ? s.nodes[id] : undefined;
  if (!found) throw new Error('Unknown visual node "' + id + '".');
  return found;
}

function root(s: VisualState, id: string): string {
  let current = id;
  const seen = new Set<string>();
  while (!seen.has(current)) {
    seen.add(current);
    const parent = Object.hasOwn(s.unionFind, current) ? s.unionFind[current] : undefined;
    if (parent === undefined) throw new Error('Unknown union-find node "' + current + '".');
    if (parent === current) return current;
    current = parent;
  }
  throw new Error('Cycle in visual union-find.');
}

function applyEvent(s: VisualState, event: VizEvent): void {
  switch (event.t) {
    case 'node':
      node(s, event.id).state = event.state;
      break;
    case 'node-label':
      node(s, event.id).label = event.text;
      break;
    case 'edge':
      s.edges[event.id] = event.state;
      break;
    case 'parent':
      node(s, event.node).parent = event.parent;
      break;
    case 'push': {
      const entry = { seq: event.seq, item: cloneValue(event.item), key: event.key };
      s.frontier.push(entry);
      s.stats.frontierSize = s.frontier.length;
      s.stats.maxFrontier = Math.max(s.stats.maxFrontier ?? 0, s.frontier.length);
      break;
    }
    case 'pop': {
      const index = s.frontier.findIndex((entry) => entry.seq === event.seq);
      if (index < 0) throw new Error('Unknown frontier sequence ' + event.seq + '.');
      s.frontier.splice(index, 1);
      s.stats.frontierSize = s.frontier.length;
      break;
    }
    case 'phase':
      s.phase = { name: event.name, index: event.index, of: event.of };
      break;
    case 'negative-cycle':
      s.negativeCycle = { nodes: [...event.nodes], edges: [...event.edges] };
      break;
    case 'matrix-init':
      s.matrices = {
        ...s.matrices,
        [event.id]: {
          rows: [...event.rows],
          cols: [...event.cols],
          values: event.values.map((row) => [...row]),
        },
      };
      break;
    case 'matrix-cell': {
      const matrix = s.matrices[event.id];
      const row = matrix?.values[event.row];
      if (!matrix || !row || event.col < 0 || event.col >= row.length) {
        throw new Error('Unknown matrix cell in "' + event.id + '".');
      }
      row[event.col] = event.value;
      break;
    }
    case 'matrix-focus': {
      const matrix = s.matrices[event.id];
      if (!matrix) throw new Error('Unknown matrix "' + event.id + '".');
      matrix.focus = { row: event.row, col: event.col, k: event.k };
      break;
    }
    case 'mst-accept':
      s.edges[event.edge] = 'tree';
      s.stats.mstTotal = event.total;
      break;
    case 'mst-reject':
      s.edges[event.edge] = 'rejected';
      break;
    case 'uf-union': {
      const a = root(s, event.a);
      const b = root(s, event.b);
      node(s, event.newRoot);
      s.unionFind[a] = event.newRoot;
      s.unionFind[b] = event.newRoot;
      s.unionFind[event.newRoot] = event.newRoot;
      break;
    }
    case 'tour':
      s.tours[event.role] = { nodes: [...event.nodes], cost: event.cost };
      break;
    case 'dp-cell': {
      if (!Object.hasOwn(s.matrices, event.table)) {
        s.matrices = { ...s.matrices, [event.table]: { rows: [], cols: [], values: [] } };
      }
      const matrix = s.matrices[event.table]!;
      let col = matrix.cols.indexOf(event.end);
      if (col < 0) {
        col = matrix.cols.length;
        matrix.cols.push(event.end);
        for (const values of matrix.values) values.push(Infinity);
      }
      const subset = String(event.subset);
      let row = matrix.rows.indexOf(subset);
      if (row < 0) {
        row = matrix.rows.length;
        matrix.rows.push(subset);
        matrix.values.push(Array<number>(matrix.cols.length).fill(Infinity));
      }
      const values = matrix.values[row];
      if (values) values[col] = event.value;
      break;
    }
    case 'path':
      s.path = { nodes: [...event.nodes], edges: [...event.edges], cost: event.cost };
      break;
    case 'gauge':
      s.stats[event.key] = event.value;
      break;
    case 'message':
      break;
    // These describe operations whose visible changes are carried by other events.
    case 'relax':
    case 'uf-find':
    case 'two-opt':
    case 'anneal':
      break;
    default: {
      const unreachable: never = event;
      throw new Error('Unknown visualization event: ' + String(unreachable));
    }
  }
}

/** Mutates the state by applying a step in event order. */
export function apply(s: VisualState, step: Step, index: number): void {
  s.index = index;
  s.line = step.line;
  for (const event of step.events) applyEvent(s, event);
  appendStepLog(s, step, index);
  for (const [key, delta] of Object.entries(step.stats ?? {})) {
    s.stats[key] = (s.stats[key] ?? 0) + delta;
  }
  s.stats.steps = index + 1;
}
