import { createGraph, type Graph, type NodeId, type Vec2 } from '../core/graph';
import type { Selection } from '../render/canvas-renderer';
import { defaultViewport, type Viewport } from '../render/viewport';
import { createStore, type Store } from './store';

export type Tool = 'select' | 'node' | 'edge' | 'delete';
export const TOOLS: readonly Tool[] = ['select', 'node', 'edge', 'delete'];

export interface Message {
  kind: 'info' | 'error';
  text: string;
}

export interface EditorState {
  graph: Graph;
  tool: Tool;
  selection: Selection;
  viewport: Viewport;
  /** First node chosen with the Add edge tool; null when no edge is pending. */
  edgeFrom: NodeId | null;
  /** Pointer position on the canvas (CSS px), kept only while an edge is pending. */
  cursor: Vec2 | null;
  message: Message | null;
}

export const DEFAULT_NAME = 'Untitled';

export function createEditorStore(graph: Graph = createGraph(DEFAULT_NAME)): Store<EditorState> {
  return createStore<EditorState>({
    graph,
    tool: 'select',
    selection: null,
    viewport: defaultViewport(),
    edgeFrom: null,
    cursor: null,
    message: null,
  });
}
