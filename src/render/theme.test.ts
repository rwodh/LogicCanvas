import { describe, expect, it } from 'vitest';
import { themeFor, visualStyles } from './theme';

describe('visual styles', () => {
  it.each([false, true])('provides distinct cues in dark mode = %s', (dark) => {
    const styles = visualStyles(dark);
    expect(styles.nodes.idle.color).toBe(themeFor(dark).nodeStroke);
    expect(styles.nodes.current.ring).toBe(true);
    expect(styles.nodes.current.dash.length).toBeGreaterThan(0);
    expect(styles.nodes.settled.ring).toBe(true);
    expect(styles.edges.path.width).toBeGreaterThan(styles.edges.idle.width);
    expect(styles.edges.considering.dash.length).toBeGreaterThan(0);
    expect(styles.edges.tree.dash).toEqual([]);
  });
});
