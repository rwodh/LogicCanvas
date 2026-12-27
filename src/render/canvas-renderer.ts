import type { EdgeId, Graph, NodeId, Vec2 } from '../core/graph';
import type { VisualState } from '../core/engine/types';
import { formatDisplayText } from '../core/engine/format-number';
import { LOOP_RADIUS, NODE_RADIUS, computeEdgeShapes, formatWeight } from './edge-geometry';
import { themeFor, visualStyles, type Theme } from './theme';
import { worldToScreen, type Viewport } from './viewport';

export type Selection = { kind: 'node'; id: NodeId } | { kind: 'edge'; id: EdgeId } | null;
export type RendererTheme = 'system' | 'light' | 'dark';

/** Everything the renderer needs. It reads nothing else (DESIGN §7). */
export interface RenderInput {
  graph: Graph;
  viewport: Viewport;
  selection: Selection;
  /** Source node of an edge being drawn. */
  edgeFrom: NodeId | null;
  /** Pointer position in CSS pixels on the canvas, for the rubber-band line. */
  cursor: Vec2 | null;
  visual?: Readonly<VisualState> | null;
}

const LABEL_MIN_ZOOM = 0.4;
const ARROW_LEN = 10;

/**
 * Thin Canvas 2D drawing layer: devicePixelRatio-correct, redraws on demand through one
 * requestAnimationFrame. Which shape goes where lives in edge-geometry.ts (unit-tested);
 * this file is checked by eye (docs/MANUAL-TEST-M2.md).
 */
export class CanvasRenderer {
  private readonly ctx: CanvasRenderingContext2D;
  private readonly observer: ResizeObserver;
  private readonly colorQuery: MediaQueryList;
  private input: RenderInput | null = null;
  private dpr = 1;
  private cssW = 0;
  private cssH = 0;
  private frame = 0;
  private dark: boolean;
  private themeMode: RendererTheme;
  private readonly onResize = (): void => this.resize();
  private readonly onScheme = (e: MediaQueryListEvent): void => {
    if (this.themeMode !== 'system') return;
    this.dark = e.matches;
    this.invalidate();
  };

  constructor(private readonly canvas: HTMLCanvasElement, theme: RendererTheme = 'system') {
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas 2D is not available in this browser.');
    this.ctx = ctx;
    this.colorQuery = window.matchMedia('(prefers-color-scheme: dark)');
    this.themeMode = theme;
    this.dark = theme === 'system' ? this.colorQuery.matches : theme === 'dark';
    this.colorQuery.addEventListener('change', this.onScheme);
    this.observer = new ResizeObserver(this.onResize);
    this.observer.observe(canvas);
    window.addEventListener('resize', this.onResize); // also fires when browser zoom changes the DPR
    this.resize();
  }

  /** Canvas size in CSS pixels. */
  get size(): { width: number; height: number } {
    return { width: this.cssW, height: this.cssH };
  }

  setInput(input: RenderInput): void {
    this.input = input;
    this.invalidate();
  }

  setTheme(theme: RendererTheme): void {
    this.themeMode = theme;
    this.dark = theme === 'system' ? this.colorQuery.matches : theme === 'dark';
    this.invalidate();
  }

  invalidate(): void {
    if (this.frame) return;
    this.frame = requestAnimationFrame(() => {
      this.frame = 0;
      this.draw();
    });
  }

  dispose(): void {
    if (this.frame) cancelAnimationFrame(this.frame);
    this.observer.disconnect();
    window.removeEventListener('resize', this.onResize);
    this.colorQuery.removeEventListener('change', this.onScheme);
  }

  private resize(): void {
    this.dpr = window.devicePixelRatio || 1;
    this.cssW = this.canvas.clientWidth;
    this.cssH = this.canvas.clientHeight;
    this.canvas.width = Math.max(1, Math.round(this.cssW * this.dpr));
    this.canvas.height = Math.max(1, Math.round(this.cssH * this.dpr));
    this.invalidate();
  }

  // ------------------------------------------------------------------ drawing

  private draw(): void {
    const { ctx } = this;
    const th = themeFor(this.dark);
    const styles = visualStyles(this.dark);
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    ctx.clearRect(0, 0, this.cssW, this.cssH);
    const inp = this.input;
    if (!inp) return;
    const { graph, viewport: vp, selection, visual } = inp;
    const pathEdges = new Set(visual?.path?.edges ?? []);
    const pathNodes = new Set(visual?.path?.nodes ?? []);

    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    const shapes = computeEdgeShapes(graph, vp);
    const selectedEdge = selection?.kind === 'edge' ? selection.id : null;

    // Edges: normal ones first, the selected one on top.
    const ordered = graph.edges.filter((e) => e.id !== selectedEdge);
    const sel = graph.edges.find((e) => e.id === selectedEdge);
    if (sel) ordered.push(sel);
    for (const e of ordered) {
      const s = shapes.get(e.id);
      if (!s) continue;
      const selected = e.id === selectedEdge;
      const edgeVisual = visual?.edges[e.id] ?? 'idle';
      const baseStyle = styles.edges[pathEdges.has(e.id) ? 'path' : edgeVisual];
      const bothSettled = visual?.nodes[e.from]?.state === 'settled' && visual?.nodes[e.to]?.state === 'settled';
      const style = !pathEdges.has(e.id) && edgeVisual === 'tree'
        ? { ...baseStyle, color: bothSettled ? (this.dark ? '#fb923c' : '#f97316') : (this.dark ? '#3b82f6' : '#2563eb') }
        : baseStyle;
      ctx.strokeStyle = selected ? th.accent : style.color;
      ctx.fillStyle = ctx.strokeStyle;
      ctx.lineWidth = selected ? 4 : style.width;
      ctx.setLineDash(style.dash);
      ctx.beginPath();
      if (s.kind === 'line') {
        ctx.moveTo(s.from.x, s.from.y);
        ctx.lineTo(s.to.x, s.to.y);
        ctx.stroke();
        if (graph.directed) this.arrowHead(s.from, s.to);
      } else {
        ctx.arc(s.center.x, s.center.y, s.radius, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.setLineDash([]);
    }

    // Weight chips above all edges.
    ctx.font = `12px ${th.font}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (const e of graph.edges) {
      const s = shapes.get(e.id);
      if (!s) continue;
      const text = formatWeight(e.weight);
      const w = ctx.measureText(text).width + 8;
      ctx.fillStyle = th.chipBg;
      ctx.beginPath();
      ctx.roundRect(s.mid.x - w / 2, s.mid.y - 8, w, 16, 8);
      ctx.fill();
      if (e.id === selectedEdge) {
        ctx.strokeStyle = th.accent;
        ctx.lineWidth = 1.5;
        ctx.stroke();
      }
      ctx.fillStyle = th.chipText;
      ctx.fillText(text, s.mid.x, s.mid.y + 0.5);
    }

    // Edge being drawn.
    const from = inp.edgeFrom === null ? undefined : graph.nodes.find((n) => n.id === inp.edgeFrom);
    if (from && inp.cursor) {
      const a = worldToScreen(vp, from.pos);
      ctx.strokeStyle = th.accent;
      ctx.lineWidth = 2;
      ctx.setLineDash([6, 5]);
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(inp.cursor.x, inp.cursor.y);
      ctx.stroke();
      ctx.setLineDash([]);
    }

    // Nodes.
    const showLabels = vp.zoom >= LABEL_MIN_ZOOM;
    for (const n of graph.nodes) {
      const p = worldToScreen(vp, n.pos);
      const nodeVisual = visual?.nodes[n.id];
      const style = styles.nodes[nodeVisual?.state ?? 'idle'];
      ctx.beginPath();
      ctx.arc(p.x, p.y, NODE_RADIUS, 0, Math.PI * 2);
      ctx.fillStyle = style.fill;
      ctx.fill();
      ctx.strokeStyle = style.color;
      ctx.lineWidth = style.width;
      ctx.setLineDash(style.dash);
      ctx.stroke();
      ctx.setLineDash([]);

      if (style.ring || pathNodes.has(n.id)) {
        ctx.beginPath();
        ctx.arc(p.x, p.y, NODE_RADIUS + 4, 0, Math.PI * 2);
        ctx.strokeStyle = pathNodes.has(n.id) ? styles.path : style.color;
        ctx.lineWidth = 2;
        ctx.stroke();
      }

      if (selection?.kind === 'node' && selection.id === n.id) {
        ctx.beginPath();
        ctx.arc(p.x, p.y, NODE_RADIUS + 5, 0, Math.PI * 2);
        ctx.strokeStyle = th.accent;
        ctx.lineWidth = 3;
        ctx.stroke();
      }
      if (inp.edgeFrom === n.id) {
        ctx.beginPath();
        ctx.arc(p.x, p.y, NODE_RADIUS + 5, 0, Math.PI * 2);
        ctx.strokeStyle = th.accent;
        ctx.lineWidth = 2;
        ctx.setLineDash([4, 3]);
        ctx.stroke();
        ctx.setLineDash([]);
      }
      if (showLabels) this.nodeLabel(th, p, n.label === '' ? n.id : n.label);
      if (showLabels && nodeVisual?.label !== undefined) this.nodeLabel(th, p, formatDisplayText(nodeVisual.label), 17);
      if (graph.start === n.id) this.badge(th, p.x + NODE_RADIUS * 0.7, p.y - NODE_RADIUS - 6, 'S', 'square');
      if (graph.end === n.id) this.badge(th, p.x - NODE_RADIUS * 0.7, p.y - NODE_RADIUS - 6, 'E', 'circle');
    }

    if (graph.nodes.length === 0) {
      ctx.fillStyle = th.muted;
      ctx.font = `14px ${th.font}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('Empty graph. Press 2 (Add node) and click here to place a node.', this.cssW / 2, this.cssH / 2);
    }

    const attribution = graph.meta.attribution;
    if (attribution) {
      ctx.font = `11px ${th.font}`;
      ctx.textAlign = 'right';
      ctx.textBaseline = 'bottom';
      ctx.fillStyle = th.muted;
      ctx.fillText(attribution.text, this.cssW - 8, this.cssH - 6);
    }
  }

  private arrowHead(from: Vec2, to: Vec2): void {
    const dx = to.x - from.x;
    const dy = to.y - from.y;
    const len = Math.hypot(dx, dy);
    if (len < 1e-6) return;
    const ux = dx / len;
    const uy = dy / len;
    const half = Math.PI / 7;
    const { ctx } = this;
    ctx.beginPath();
    ctx.moveTo(to.x, to.y);
    for (const sign of [1, -1]) {
      const c = Math.cos(half * sign);
      const s = Math.sin(half * sign);
      ctx.lineTo(to.x - ARROW_LEN * (ux * c - uy * s), to.y - ARROW_LEN * (uy * c + ux * s));
    }
    ctx.closePath();
    ctx.fill();
  }

  private nodeLabel(th: Theme, p: Vec2, text: string, offset = 0): void {
    const { ctx } = this;
    const shown = text.length > 24 ? `${text.slice(0, 23)}…` : text;
    ctx.font = `13px ${th.font}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    ctx.lineWidth = 3;
    ctx.strokeStyle = th.bg;
    ctx.strokeText(shown, p.x, p.y + NODE_RADIUS + 3 + offset);
    ctx.fillStyle = th.text;
    ctx.fillText(shown, p.x, p.y + NODE_RADIUS + 3 + offset);
  }

  private badge(th: Theme, x: number, y: number, letter: string, shape: 'square' | 'circle'): void {
    const { ctx } = this;
    const r = LOOP_RADIUS * 0.7;
    ctx.beginPath();
    if (shape === 'square') ctx.rect(x - r, y - r, 2 * r, 2 * r);
    else ctx.arc(x, y, r + 0.5, 0, Math.PI * 2);
    ctx.fillStyle = letter === 'S' ? th.startBadge : th.endBadge;
    ctx.fill();
    ctx.fillStyle = th.badgeText;
    ctx.font = `bold 10px ${th.font}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(letter, x, y + 0.5);
  }
}
