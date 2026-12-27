import { describe, expect, it } from 'vitest';
import {
  MAX_ZOOM,
  MIN_ZOOM,
  defaultViewport,
  fitToGraph,
  fitToGraphInSafeArea,
  panBy,
  screenToWorld,
  worldToScreen,
  zoomAt,
  type Viewport,
} from './viewport';

const close = (a: number, b: number): void => expect(a).toBeCloseTo(b, 9);

describe('viewport maths', () => {
  const cases: Viewport[] = [
    { panX: 0, panY: 0, zoom: 1 },
    { panX: 120, panY: -35, zoom: 0.5 },
    { panX: -400, panY: 250, zoom: 3.7 },
  ];

  it('world -> screen -> world round-trips', () => {
    for (const vp of cases) {
      const p = { x: 123.4, y: -56.7 };
      const back = screenToWorld(vp, worldToScreen(vp, p));
      close(back.x, p.x);
      close(back.y, p.y);
    }
  });

  it('uses screen = world * zoom + pan', () => {
    expect(worldToScreen({ panX: 10, panY: 20, zoom: 2 }, { x: 5, y: 6 })).toEqual({ x: 20, y: 32 });
    expect(screenToWorld({ panX: 10, panY: 20, zoom: 2 }, { x: 20, y: 32 })).toEqual({ x: 5, y: 6 });
  });

  it('zoomAt keeps the world point under the cursor fixed', () => {
    for (const vp of cases) {
      const cursor = { x: 300, y: 200 };
      const before = screenToWorld(vp, cursor);
      for (const factor of [1.25, 0.8, 2]) {
        const next = zoomAt(vp, cursor, factor);
        const after = screenToWorld(next, cursor);
        close(after.x, before.x);
        close(after.y, before.y);
      }
    }
  });

  it('zoomAt multiplies the zoom and clamps it', () => {
    expect(zoomAt(defaultViewport(), { x: 0, y: 0 }, 2).zoom).toBe(2);
    expect(zoomAt(defaultViewport(), { x: 0, y: 0 }, 1e9).zoom).toBe(MAX_ZOOM);
    expect(zoomAt(defaultViewport(), { x: 0, y: 0 }, 1e-9).zoom).toBe(MIN_ZOOM);
  });

  it('zoomAt returns the same viewport at a limit or for a bad factor', () => {
    const atMax: Viewport = { panX: 5, panY: 5, zoom: MAX_ZOOM };
    expect(zoomAt(atMax, { x: 1, y: 1 }, 2)).toBe(atMax);
    const vp = defaultViewport();
    for (const bad of [0, -1, NaN, Infinity]) expect(zoomAt(vp, { x: 1, y: 1 }, bad)).toBe(vp);
  });

  it('panBy moves the picture by screen pixels', () => {
    expect(panBy({ panX: 1, panY: 2, zoom: 4 }, 10, -5)).toEqual({ panX: 11, panY: -3, zoom: 4 });
  });
});

describe('fitToGraph', () => {
  it('returns the default viewport for an empty graph', () => {
    expect(fitToGraph([], 800, 600)).toEqual(defaultViewport());
  });

  it('centres a single node at zoom 1', () => {
    const vp = fitToGraph([{ pos: { x: 100, y: 50 } }], 800, 600);
    expect(vp.zoom).toBe(1);
    expect(worldToScreen(vp, { x: 100, y: 50 })).toEqual({ x: 400, y: 300 });
  });

  it('fits every node inside the area with the margin', () => {
    const nodes = [{ pos: { x: 0, y: 0 } }, { pos: { x: 2000, y: 1000 } }];
    const vp = fitToGraph(nodes, 800, 600, 50);
    for (const n of nodes) {
      const s = worldToScreen(vp, n.pos);
      expect(s.x).toBeGreaterThanOrEqual(50 - 1e-9);
      expect(s.x).toBeLessThanOrEqual(750 + 1e-9);
      expect(s.y).toBeGreaterThanOrEqual(50 - 1e-9);
      expect(s.y).toBeLessThanOrEqual(550 + 1e-9);
    }
  });

  it('does not zoom in past 2x for a tiny graph', () => {
    const vp = fitToGraph([{ pos: { x: 0, y: 0 } }, { pos: { x: 10, y: 10 } }], 800, 600);
    expect(vp.zoom).toBe(2);
  });

  it('keeps graph nodes in the unobstructed area between fixed overlays', () => {
    const nodes = [{ pos: { x: -300, y: 70 } }, { pos: { x: 1800, y: 950 } }];
    const insets = { top: 80, right: 20, bottom: 120, left: 30 };
    const viewport = fitToGraphInSafeArea(nodes, 900, 600, insets, 30);
    for (const node of nodes) {
      const screen = worldToScreen(viewport, node.pos);
      expect(screen.x).toBeGreaterThanOrEqual(insets.left + 30 - 1e-9);
      expect(screen.x).toBeLessThanOrEqual(900 - insets.right - 30 + 1e-9);
      expect(screen.y).toBeGreaterThanOrEqual(insets.top + 30 - 1e-9);
      expect(screen.y).toBeLessThanOrEqual(600 - insets.bottom - 30 + 1e-9);
    }
  });

  it('uses the default viewport for an empty safe area graph', () => {
    expect(fitToGraphInSafeArea([], 900, 600, { top: 80, right: 20, bottom: 120, left: 30 })).toEqual(defaultViewport());
  });
});
