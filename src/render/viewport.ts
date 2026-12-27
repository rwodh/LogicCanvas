import type { Vec2 } from '../core/graph';

/**
 * Pan/zoom transform between world units and CSS pixels on the canvas (y down in both):
 *   screen = world * zoom + pan
 * Pure maths, no DOM.
 */
export interface Viewport {
  panX: number;
  panY: number;
  zoom: number;
}

export const MIN_ZOOM = 0.1;
export const MAX_ZOOM = 8;

export const defaultViewport = (): Viewport => ({ panX: 0, panY: 0, zoom: 1 });

export const clampZoom = (z: number): number => Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, z));

export function worldToScreen(vp: Viewport, p: Vec2): Vec2 {
  return { x: p.x * vp.zoom + vp.panX, y: p.y * vp.zoom + vp.panY };
}

export function screenToWorld(vp: Viewport, p: Vec2): Vec2 {
  return { x: (p.x - vp.panX) / vp.zoom, y: (p.y - vp.panY) / vp.zoom };
}

/** Zooms by `factor` keeping the world point under `screenPt` fixed. Zoom is clamped. */
export function zoomAt(vp: Viewport, screenPt: Vec2, factor: number): Viewport {
  if (!Number.isFinite(factor) || factor <= 0) return vp;
  const zoom = clampZoom(vp.zoom * factor);
  if (zoom === vp.zoom) return vp;
  const w = screenToWorld(vp, screenPt);
  return { zoom, panX: screenPt.x - w.x * zoom, panY: screenPt.y - w.y * zoom };
}

/** Moves the picture by (dx, dy) screen pixels. */
export function panBy(vp: Viewport, dx: number, dy: number): Viewport {
  return { ...vp, panX: vp.panX + dx, panY: vp.panY + dy };
}

/** Viewport that shows every node inside a `width` x `height` area with a margin. */
export function fitToGraph(
  nodes: readonly { pos: Vec2 }[],
  width: number,
  height: number,
  margin = 60,
  maxZoom = 2,
): Viewport {
  if (nodes.length === 0 || width <= 0 || height <= 0) return defaultViewport();
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const n of nodes) {
    minX = Math.min(minX, n.pos.x);
    minY = Math.min(minY, n.pos.y);
    maxX = Math.max(maxX, n.pos.x);
    maxY = Math.max(maxY, n.pos.y);
  }
  const bw = maxX - minX;
  const bh = maxY - minY;
  const availW = Math.max(1, width - 2 * margin);
  const availH = Math.max(1, height - 2 * margin);
  const fit = Math.min(bw > 0 ? availW / bw : Infinity, bh > 0 ? availH / bh : Infinity);
  const zoom = clampZoom(Math.min(maxZoom, Number.isFinite(fit) ? fit : 1));
  const cx = (minX + maxX) / 2;
  const cy = (minY + maxY) / 2;
  return { zoom, panX: width / 2 - cx * zoom, panY: height / 2 - cy * zoom };
}

export interface ViewInsets { top: number; right: number; bottom: number; left: number }

/** Fits nodes inside a canvas area that excludes fixed overlays such as a legend and scrubber. */
export function fitToGraphInSafeArea(
  nodes: readonly { pos: Vec2 }[],
  width: number,
  height: number,
  insets: ViewInsets,
  margin = 40,
  maxZoom = 2,
): Viewport {
  if (nodes.length === 0 || width <= 0 || height <= 0) return defaultViewport();
  const left = Math.min(width, Math.max(0, insets.left));
  const right = Math.min(Math.max(0, width - left), Math.max(0, insets.right));
  const top = Math.min(height, Math.max(0, insets.top));
  const bottom = Math.min(Math.max(0, height - top), Math.max(0, insets.bottom));
  const fitted = fitToGraph(nodes, Math.max(1, width - left - right), Math.max(1, height - top - bottom), margin, maxZoom);
  return { ...fitted, panX: fitted.panX + left, panY: fitted.panY + top };
}
