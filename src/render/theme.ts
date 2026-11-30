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
