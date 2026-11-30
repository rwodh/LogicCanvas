import type { EdgeId, Graph, GraphEdge, NodeId, Vec2 } from '../core/graph';
import { worldToScreen, type Viewport } from './viewport';

/**
 * Screen-space shape of every edge. The renderer and hit-testing both use this ONE function, so
 * what is drawn is exactly what can be clicked. Everything is in CSS pixels, so offsets and radii
 * keep their size at any zoom.
 *
 * Edges that share the same two endpoints (either direction, directed or not) fan out in parallel
 * lines, in edges[] order. Self-loops become small circles beside their node.
 */
export const NODE_RADIUS = 12;
export const EDGE_SPACING = 10;
export const LOOP_RADIUS = 10;

export type EdgeShape =
  | {
      kind: 'line';
      /** Where the edge leaves `edge.from` (on the node rim). */
      from: Vec2;
      /** Where the edge arrives at `edge.to`; the arrowhead tip goes here. */
      to: Vec2;
      /** Anchor for the weight label. */
      mid: Vec2;
    }
  | { kind: 'loop'; center: Vec2; radius: number; mid: Vec2 };

export function computeEdgeShapes(graph: Graph, vp: Viewport): Map<EdgeId, EdgeShape> {
  const pos = new Map<NodeId, Vec2>();
  for (const n of graph.nodes) pos.set(n.id, worldToScreen(vp, n.pos));

  const pairs = new Map<string, GraphEdge[]>();
  const loops = new Map<NodeId, GraphEdge[]>();
  for (const e of graph.edges) {
    if (!pos.has(e.from) || !pos.has(e.to)) continue; // dangling edge: never crash, just skip
    if (e.from === e.to) {
      const list = loops.get(e.from);
      if (list) list.push(e);
      else loops.set(e.from, [e]);
      continue;
    }
    const key = e.from < e.to ? `${e.from}\u0000${e.to}` : `${e.to}\u0000${e.from}`;
    const list = pairs.get(key);
    if (list) list.push(e);
    else pairs.set(key, [e]);
  }

  const shapes = new Map<EdgeId, EdgeShape>();

  for (const group of pairs.values()) {
    const first = group[0];
    if (!first) continue;
    const lowId = first.from < first.to ? first.from : first.to;
    const highId = lowId === first.from ? first.to : first.from;
    const a = pos.get(lowId);
    const b = pos.get(highId);
    if (!a || !b) continue;
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const len = Math.hypot(dx, dy);
    const d = len > 1e-9 ? { x: dx / len, y: dy / len } : { x: 1, y: 0 };
    const n = { x: -d.y, y: d.x };
    group.forEach((e, i) => {
      const o = (i - (group.length - 1) / 2) * EDGE_SPACING;
      const trim = len > 2 * NODE_RADIUS && Math.abs(o) < NODE_RADIUS
        ? Math.sqrt(NODE_RADIUS * NODE_RADIUS - o * o)
        : 0;
      const lo = { x: a.x + n.x * o + d.x * trim, y: a.y + n.y * o + d.y * trim };
      const hi = { x: b.x + n.x * o - d.x * trim, y: b.y + n.y * o - d.y * trim };
      const from = e.from === lowId ? lo : hi;
      const to = e.from === lowId ? hi : lo;
      shapes.set(e.id, {
        kind: 'line',
        from,
        to,
        mid: { x: (lo.x + hi.x) / 2, y: (lo.y + hi.y) / 2 },
      });
    });
  }

  for (const [nodeId, group] of loops) {
    const p = pos.get(nodeId);
    if (!p) continue;
    group.forEach((e, i) => {
      const angle = -Math.PI / 2 + (i * 2 * Math.PI) / group.length;
      const dir = { x: Math.cos(angle), y: Math.sin(angle) };
      const dist = NODE_RADIUS + LOOP_RADIUS * 0.4;
      const center = { x: p.x + dir.x * dist, y: p.y + dir.y * dist };
      shapes.set(e.id, {
        kind: 'loop',
        center,
        radius: LOOP_RADIUS,
        mid: { x: center.x + dir.x * LOOP_RADIUS, y: center.y + dir.y * LOOP_RADIUS },
      });
    });
  }

  return shapes;
}

/** "5", "2.5", "0.333": integers as is, otherwise at most 3 decimals. */
export function formatWeight(w: number): string {
  if (Number.isInteger(w)) return String(w);
  return String(Number(w.toFixed(3)));
}
