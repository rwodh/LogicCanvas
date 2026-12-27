import type { NodeId, Vec2 } from '../../core/graph';
import { hitTest } from '../../render/hit-test';
import { panBy, screenToWorld, zoomAt } from '../../render/viewport';
import type { EditorState } from '../state';
import { TOOLS } from '../state';
import type { Store } from '../store';
import {
  addNodeAt,
  cancelPendingEdge,
  clickNodeWithEdgeTool,
  deleteSelection,
  deleteTarget,
  moveNodeTo,
  select,
  setCursor,
  setTool,
  toggleMarker,
} from './actions';

const DRAG_THRESHOLD_PX = 3;

type Drag =
  | { kind: 'pan'; lastX: number; lastY: number }
  | { kind: 'node'; id: NodeId; grab: Vec2; startX: number; startY: number; active: boolean };

function isTypingTarget(t: EventTarget | null): boolean {
  if (!(t instanceof HTMLElement)) return false;
  return t.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(t.tagName);
}

/** Wires mouse, wheel and keyboard to the editor actions. Returns a function that removes them. */
export function attachEditorInput(canvas: HTMLCanvasElement, store: Store<EditorState>,
  canEdit: () => boolean = () => true): () => void {
  let drag: Drag | null = null;
  let spaceDown = false;

  const point = (e: PointerEvent | WheelEvent): Vec2 => {
    const r = canvas.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  };

  const onPointerDown = (e: PointerEvent): void => {
    const st = store.getState();
    const p = point(e);
    const wantsPan = e.button === 1 || (e.button === 0 && spaceDown);
    if (e.button !== 0 && e.button !== 1) return;
    e.preventDefault();
    canvas.focus();
    canvas.setPointerCapture(e.pointerId);

    if (wantsPan || !canEdit()) {
      drag = { kind: 'pan', lastX: p.x, lastY: p.y };
      return;
    }
    const hit = hitTest(st.graph, p, st.viewport);
    switch (st.tool) {
      case 'select':
        if (hit?.kind === 'node') {
          select(store, hit);
          const node = st.graph.nodes.find((n) => n.id === hit.id);
          const w = screenToWorld(st.viewport, p);
          drag = {
            kind: 'node',
            id: hit.id,
            grab: node ? { x: node.pos.x - w.x, y: node.pos.y - w.y } : { x: 0, y: 0 },
            startX: p.x,
            startY: p.y,
            active: false,
          };
        } else if (hit?.kind === 'edge') {
          select(store, hit);
        } else {
          select(store, null);
          drag = { kind: 'pan', lastX: p.x, lastY: p.y };
        }
        break;
      case 'node':
        if (hit) select(store, hit);
        else addNodeAt(store, screenToWorld(st.viewport, p));
        break;
      case 'edge':
        if (hit?.kind === 'node') clickNodeWithEdgeTool(store, hit.id);
        else cancelPendingEdge(store);
        break;
      case 'delete':
        if (hit) deleteTarget(store, hit);
        else drag = { kind: 'pan', lastX: p.x, lastY: p.y };
        break;
    }
  };

  const onPointerMove = (e: PointerEvent): void => {
    const p = point(e);
    const st = store.getState();
    if (drag?.kind === 'pan') {
      store.setState({ viewport: panBy(st.viewport, p.x - drag.lastX, p.y - drag.lastY) });
      drag.lastX = p.x;
      drag.lastY = p.y;
    } else if (drag?.kind === 'node') {
      if (!drag.active && Math.hypot(p.x - drag.startX, p.y - drag.startY) >= DRAG_THRESHOLD_PX) {
        drag.active = true;
      }
      if (drag.active) {
        const w = screenToWorld(st.viewport, p);
        moveNodeTo(store, drag.id, { x: w.x + drag.grab.x, y: w.y + drag.grab.y });
      }
    } else if (st.edgeFrom !== null) {
      setCursor(store, p);
    }
  };

  const onPointerUp = (e: PointerEvent): void => {
    drag = null;
    if (canvas.hasPointerCapture(e.pointerId)) canvas.releasePointerCapture(e.pointerId);
  };

  const onWheel = (e: WheelEvent): void => {
    e.preventDefault();
    const st = store.getState();
    const delta = e.deltaMode === 1 ? e.deltaY * 16 : e.deltaY;
    store.setState({ viewport: zoomAt(st.viewport, point(e), Math.exp(-delta * 0.0015)) });
  };

  const onKeyDown = (e: KeyboardEvent): void => {
    if (isTypingTarget(e.target) || e.ctrlKey || e.metaKey || e.altKey) return;
    const st = store.getState();
    if (e.key === ' ') {
      if (e.target instanceof Element && e.target.closest('button')) return;
      if (!canEdit()) return;
      spaceDown = true;
      e.preventDefault();
      return;
    }
    if (!canEdit()) return;
    if (e.key >= '1' && e.key <= '4') {
      const tool = TOOLS[Number(e.key) - 1];
      if (tool) setTool(store, tool);
      return;
    }
    switch (e.key) {
      case 'Delete':
      case 'Backspace':
        if (st.selection) {
          e.preventDefault();
          deleteSelection(store);
        }
        break;
      case 's':
      case 'S':
        if (st.selection?.kind === 'node') toggleMarker(store, 'start', st.selection.id);
        break;
      case 'e':
      case 'E':
        if (st.selection?.kind === 'node') toggleMarker(store, 'end', st.selection.id);
        break;
      case 'Escape':
        if (st.edgeFrom !== null) cancelPendingEdge(store);
        else select(store, null);
        break;
    }
  };

  const onKeyUp = (e: KeyboardEvent): void => {
    if (e.key === ' ') spaceDown = false;
  };
  const onBlur = (): void => {
    spaceDown = false;
  };
  const onContextMenu = (e: MouseEvent): void => e.preventDefault();

  canvas.addEventListener('pointerdown', onPointerDown);
  canvas.addEventListener('pointermove', onPointerMove);
  canvas.addEventListener('pointerup', onPointerUp);
  canvas.addEventListener('pointercancel', onPointerUp);
  canvas.addEventListener('wheel', onWheel, { passive: false });
  canvas.addEventListener('contextmenu', onContextMenu);
  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);
  window.addEventListener('blur', onBlur);
  return () => {
    canvas.removeEventListener('pointerdown', onPointerDown);
    canvas.removeEventListener('pointermove', onPointerMove);
    canvas.removeEventListener('pointerup', onPointerUp);
    canvas.removeEventListener('pointercancel', onPointerUp);
    canvas.removeEventListener('wheel', onWheel);
    canvas.removeEventListener('contextmenu', onContextMenu);
    window.removeEventListener('keydown', onKeyDown);
    window.removeEventListener('keyup', onKeyUp);
    window.removeEventListener('blur', onBlur);
  };
}
