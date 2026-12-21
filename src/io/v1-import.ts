import type { Graph, GraphEdge, GraphNode } from '../core/graph/types';

export interface Problem {
  level: 'error' | 'warning' | 'info';
  file: 'map' | 'nodes';
  line: number;
  message: string;
}

export interface V1ImportResult {
  graph?: Graph;
  problems: Problem[];
}

const DECIMAL = /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/;

function numberToken(token: string): number | undefined {
  if (!DECIMAL.test(token)) return undefined;
  const value = Number(token);
  return Number.isFinite(value) ? value : undefined;
}

/** Split both Unix and Windows lines without treating the final newline as a blank line. */
function lines(text: string): string[] {
  if (text === '') return [];
  const result = text.split(/\r?\n/);
  if (result[result.length - 1] === '') result.pop();
  return result;
}

/**
 * Import v1 edge and coordinate text. The caller may omit the .nodes contents by
 * passing undefined. Diagnostics use one-based line numbers.
 */
export function importV1(mapText: string, nodesText: string | undefined, name: string): V1ImportResult {
  const problems: Problem[] = [];
  const report = (level: Problem['level'], file: Problem['file'], line: number, message: string): void => {
    problems.push({ level, file, line, message });
  };
  try {
    if (typeof mapText !== 'string' || (nodesText !== undefined && typeof nodesText !== 'string')) {
      report('error', 'map', 1, 'Map and node contents must be text.');
      return { problems };
    }
    const edges: GraphEdge[] = [];
    const firstAppearance = new Map<string, number>();
    const seenEdges = new Set<string>();
    lines(mapText).forEach((raw, i) => {
      const line = i + 1;
      const trimmed = raw.trim();
      if (!trimmed) {
        report('info', 'map', line, 'Blank line skipped.');
        return;
      }
      const tokens = trimmed.split(/\s+/);
      const [from, to, weightText] = tokens;
      if (from === undefined || to === undefined || weightText === undefined) {
        report('error', 'map', line, 'Expected a node, another node, and a weight.');
        return;
      }
      const weight = numberToken(weightText);
      if (weight === undefined || weight < 0) {
        report('error', 'map', line, 'Weight must be a finite, non-negative number.');
        return;
      }
      if (tokens.length > 3) report('warning', 'map', line, 'Extra tokens were ignored.');
      if (weight === 0) report('warning', 'map', line, 'Zero weight kept.');
      if (!Number.isInteger(weight)) {
        const integer = Number.parseInt(weightText, 10);
        report('warning', 'map', line, Number.isNaN(integer)
          ? 'Fractional weight kept; v1 expects an integer.'
          : 'Fractional weight kept; v1 would read ' + integer + '.');
      }
      if (from === to) report('warning', 'map', line, 'Self-loop kept.');
      const pair = JSON.stringify([from, to].sort());
      if (seenEdges.has(pair)) report('warning', 'map', line, 'Parallel edge kept.');
      seenEdges.add(pair);
      if (!firstAppearance.has(from)) firstAppearance.set(from, line);
      if (!firstAppearance.has(to)) firstAppearance.set(to, line);
      edges.push({ id: 'e' + (edges.length + 1), from, to, weight });
    });

    const positions = new Map<string, { x: number; y: number; line: number }>();
    if (nodesText !== undefined) {
      lines(nodesText).forEach((raw, i) => {
        const line = i + 1;
        const trimmed = raw.trim();
        if (!trimmed) {
          report('info', 'nodes', line, 'Blank line skipped.');
          return;
        }
        const tokens = trimmed.split(/\s+/);
        const [id, xText, yText] = tokens;
        const x = xText === undefined ? undefined : numberToken(xText);
        const y = yText === undefined ? undefined : numberToken(yText);
        if (id === undefined || x === undefined || y === undefined) {
          report('error', 'nodes', line, 'Expected a node name and two finite coordinates.');
          return;
        }
        if (tokens.length > 3) report('warning', 'nodes', line, 'Extra tokens were ignored.');
        if (positions.has(id)) report('warning', 'nodes', line, 'Duplicate node name; last coordinates win.');
        positions.set(id, { x, y, line });
      });
    } else {
      report('warning', 'nodes', 1, 'No .nodes file; nodes were placed on a circle.');
    }

    if (problems.some((p) => p.level === 'error')) return { problems };
    const nodes: GraphNode[] = [];
    for (const [id, pos] of positions) {
      nodes.push({ id, label: id, pos: { x: pos.x, y: pos.y } });
      if (!firstAppearance.has(id)) {
        report('info', 'nodes', pos.line, 'Node appears only in .nodes and was kept as isolated.');
      }
    }
    const missing = [...firstAppearance.keys()].filter((id) => !positions.has(id));
    missing.forEach((id, i) => {
      const angle = 2 * Math.PI * i / missing.length;
      nodes.push({
        id, label: id,
        pos: { x: 400 + 200 * Math.cos(angle), y: 300 + 200 * Math.sin(angle) },
      });
      if (nodesText !== undefined) {
        report('warning', 'map', firstAppearance.get(id) as number, 'No coordinates for "' + id + '"; placed on a circle.');
      }
    });
    const graph: Graph = {
      directed: false,
      coordSpace: { kind: 'canvas' },
      nodes,
      edges,
      meta: { name, source: 'v1-import' },
    };
    return { graph, problems };
  } catch (error) {
    report('error', 'map', 1, 'Could not import v1 text: ' + (error instanceof Error ? error.message : String(error)));
    return { problems };
  }
}
