import type { Vec2 } from './types';

export function euclidean(a: Vec2, b: Vec2): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

/** Default weight of a newly drawn edge: rounded euclidean length in world units (DESIGN §4.4). */
export function defaultEdgeWeight(a: Vec2, b: Vec2): number {
  return Math.round(euclidean(a, b));
}
