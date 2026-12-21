import type { EdgeVisual, NodeVisual } from '../core/engine/types';

/**
 * Colours for the canvas. Colour is never the only cue: selection uses a ring / thicker stroke,
 * start and end use lettered badges of different shapes, a pending edge uses a dashed line.
 */
export interface Theme {
  bg: string;
  edge: string;
  node: string;
  nodeStroke: string;
  text: string;
  muted: string;
  accent: string;
  startBadge: string;
  endBadge: string;
  badgeText: string;
  chipBg: string;
  chipText: string;
  font: string;
}

const font = 'system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';

export const lightTheme: Theme = {
  bg: '#fbfbfc',
  edge: '#5b6472',
  node: '#ffffff',
  nodeStroke: '#2f3744',
  text: '#1d232c',
  muted: '#6b7380',
  accent: '#1d6fe0',
  startBadge: '#1b7a3a',
  endBadge: '#b3261e',
  badgeText: '#ffffff',
  chipBg: '#fbfbfc',
  chipText: '#1d232c',
  font,
};

export const darkTheme: Theme = {
  bg: '#14181e',
  edge: '#9aa4b2',
  node: '#222a35',
  nodeStroke: '#cdd5df',
  text: '#e8ecf1',
  muted: '#8c96a4',
  accent: '#5aa2ff',
  startBadge: '#3fb764',
  endBadge: '#ff7a70',
  badgeText: '#0b0e12',
  chipBg: '#14181e',
  chipText: '#e8ecf1',
  font,
};

export const themeFor = (dark: boolean): Theme => (dark ? darkTheme : lightTheme);

interface StrokeStyle { color: string; width: number; dash: number[] }
interface NodeStyle extends StrokeStyle { fill: string; ring?: boolean }

export function visualStyles(dark: boolean): {
  nodes: Record<NodeVisual, NodeStyle>;
  edges: Record<EdgeVisual, StrokeStyle>;
  path: string;
} {
  const th = themeFor(dark);
  const blue = dark ? '#69aeff' : '#1764c0';
  const amber = dark ? '#ffc56b' : '#9a5800';
  const green = dark ? '#63d998' : '#16804a';
  const red = dark ? '#ff938b' : '#ad342e';
  const edge = (color: string, width = 2, dash: number[] = []): StrokeStyle => ({ color, width, dash });
  const node = (color: string, width: number, dash: number[], ring = false): NodeStyle =>
    ({ color, fill: th.node, width, dash, ring });
  return {
    nodes: {
      idle: node(th.nodeStroke, 2, []), frontier: node(blue, 2, [4, 3]),
      current: node(amber, 3, [3, 2], true), visited: node(blue, 3, []), settled: node(green, 3, [], true),
    },
    edges: {
      idle: edge(th.edge), considering: edge(amber, 4, [5, 3]), relaxed: edge(blue, 3, [4, 3]),
      tree: edge(blue, 3), rejected: edge(red, 2, [2, 4]), path: edge(green, 5),
      tour: edge(green, 4, [8, 3]), candidate: edge(amber, 3, [2, 3]),
    },
    path: green,
  };
}
