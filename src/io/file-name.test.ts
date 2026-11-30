import { describe, expect, it } from 'vitest';
import { safeFileName } from './file-name';

describe('safeFileName', () => {
  it('keeps ordinary names and adds .json', () => {
    expect(safeFileName('campus')).toBe('campus.json');
    expect(safeFileName('My graph 2')).toBe('My graph 2.json');
  });

  it('replaces characters that are invalid on Windows', () => {
    expect(safeFileName('a<b>c:d"e/f\\g|h?i*j')).toBe('a_b_c_d_e_f_g_h_i_j.json');
    expect(safeFileName('tab\there')).toBe('tab_here.json');
  });

  it('removes trailing dots and spaces', () => {
    expect(safeFileName('road map. . ')).toBe('road map.json');
  });

  it('falls back to graph.json when nothing useful is left', () => {
    for (const bad of ['', '   ', '...', '???', '/\\', '*']) expect(safeFileName(bad)).toBe('graph.json');
  });

  it('avoids reserved Windows device names', () => {
    expect(safeFileName('CON')).toBe('CON_.json');
    expect(safeFileName('lpt1')).toBe('lpt1_.json');
    expect(safeFileName('con.test')).toBe('con.test_.json');
    expect(safeFileName('console')).toBe('console.json');
  });

  it('caps the length', () => {
    const name = safeFileName('x'.repeat(500));
    expect(name.length).toBe(105);
    expect(name.endsWith('.json')).toBe(true);
  });
});
