import type { EdgeId, Graph, NodeId, Vec2 } from '../core/graph';
import { computeEdgeShapes, type EdgeShape } from './edge-geometry';
import { worldToScreen, type Viewport } from './viewport';

/** Picking tolerances in SCREEN pixels (DESIGN §7). Linear scans; a spatial grid is planned for M9. */
export const NODE_HIT_PX = 12;
export const EDGE_HIT_PX = 6;

export type Hit = { kind: 'node'; id: NodeId } | { kind: 'edge'; id: EdgeId };

/** Distance from point p to the segment a-b (clamped at the ends; a === b is allowed). */
export function distToSegment(p: Vec2, a: Vec2, b: Vec2): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len2 = dx * dx + dy * dy;
  if (len2 === 0) return Math.hypot(p.x - a.x, p.y - a.y);
  const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / len2));
  return Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy));
}

function distToShape(p: Vec2, s: EdgeShape): number {
  if (s.kind === 'line') return distToSegment(p, s.from, s.to);
  return Math.abs(Math.hypot(p.x - s.center.x, p.y - s.center.y) - s.radius);
}

/** Topmost node (last in nodes[], drawn last) within NODE_HIT_PX of the screen point. */
export function hitNode(graph: Graph, screen: Vec2, vp: Viewport): NodeId | null {
  for (let i = graph.nodes.length - 1; i >= 0; i--) {
    const n = graph.nodes[i];
    if (!n) continue;
    const s = worldToScreen(vp, n.pos);
    if (Math.hypot(s.x - screen.x, s.y - screen.y) <= NODE_HIT_PX) return n.id;
  }
  return null;
}

/** Closest edge within EDGE_HIT_PX of the screen point; ties go to the later edge in edges[]. */
export function hitEdge(graph: Graph, screen: Vec2, vp: Viewport): EdgeId | null {
  const shapes = computeEdgeShapes(graph, vp);
  let best: EdgeId | null = null;
  let bestDist = Infinity;
  for (const e of graph.edges) {
    const s = shapes.get(e.id);
    if (!s) continue;
    const d = distToShape(screen, s);
    if (d <= EDGE_HIT_PX && d <= bestDist) {
      best = e.id;
      bestDist = d;
    }
  }
  return best;
}

/** Nodes win over edges. */
export function hitTest(graph: Graph, screen: Vec2, vp: Viewport): Hit | null {
  const node = hitNode(graph, screen, vp);
  if (node !== null) return { kind: 'node', id: node };
  const edge = hitEdge(graph, screen, vp);
  return edge !== null ? { kind: 'edge', id: edge } : null;
}
