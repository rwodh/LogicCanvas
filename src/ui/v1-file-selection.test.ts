import { describe, expect, it, vi } from 'vitest';
import type { Graph } from '../core/graph';
import { importSelectedV1 } from './app';
import { selectV1Files } from './v1-file-selection';

const file = (name: string, contents = '') => ({ name, text: vi.fn(async () => contents) });

describe('v1 file selection', () => {
  it('accepts a map alone or a matching pair in either order', () => {
    const map = file('Home.MAP');
    const nodes = file('home.nodes');
    expect(selectV1Files([map])).toEqual({ ok: true, map, warnings: [] });
    expect(selectV1Files([nodes, map])).toEqual({ ok: true, map, nodes, warnings: [] });
  });

  it('warns about mismatched names while retaining the selected pair', () => {
    const map = file('home.map');
    const nodes = file('school.nodes');
    expect(selectV1Files([map, nodes])).toEqual({
      ok: true, map, nodes, warnings: [expect.stringContaining('home.map and school.nodes')],
    });
  });

  it.each([
    [[], 'Choose one .map file.'],
    [['home.nodes'], 'Choose one .map file.'],
    [['a.map', 'b.map'], 'Choose only one .map file.'],
    [['a.map', 'a.nodes', 'b.nodes'], 'Choose at most one .nodes file.'],
    [['a.map', 'notes.txt'], 'Unsupported file: notes.txt.'],
  ])('rejects invalid file names %j', (names, message) => {
    const result = selectV1Files(names.map((name) => file(name)));
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.errors.join(' ')).toContain(message);
  });
});

function makeActions() {
  const originalGraph = { name: 'existing' };
  const originalPlayback = { playing: true, index: 4 };
  const state: { graph: object; playback: object | null } = {
    graph: originalGraph, playback: originalPlayback,
  };
  const report = vi.fn(async (_title: string, _lines: string[], _items?: string[]) => {});
  const confirm = vi.fn(async (_name: string, _messages: string[]) => true);
  const readFile = vi.fn(async (input: { text(): Promise<string> }) => input.text());
  const load = vi.fn((graph: Graph, _name: string) => {
    state.graph = graph;
    state.playback = null;
  });
  const expectUnchanged = () => {
    expect(state.graph).toBe(originalGraph);
    expect(state.playback).toBe(originalPlayback);
    expect(originalPlayback).toEqual({ playing: true, index: 4 });
    expect(load).not.toHaveBeenCalled();
  };
  return { report, confirm, readFile, load, state, expectUnchanged };
}

describe('v1 import preserves the current session until loading', () => {
  it('leaves the graph and playback alone when the picker is cancelled', async () => {
    const actions = makeActions();
    await importSelectedV1([], actions);
    actions.expectUnchanged();
    expect(actions.report).not.toHaveBeenCalled();
    expect(actions.confirm).not.toHaveBeenCalled();
  });

  it('leaves the session alone for an invalid selection without reading files', async () => {
    const actions = makeActions();
    const files = [file('a.map'), file('b.map')];
    await importSelectedV1(files, actions);
    actions.expectUnchanged();
    expect(files.every((f) => f.text.mock.calls.length === 0)).toBe(true);
    expect(actions.report).toHaveBeenCalledOnce();
    expect(actions.confirm).not.toHaveBeenCalled();
  });

  it('reports a failed import with the file and line without changing the session', async () => {
    const actions = makeActions();
    await importSelectedV1([file('bad.map', 'a b 1\nc d nope')], actions);
    actions.expectUnchanged();
    expect(actions.report).toHaveBeenCalledWith('Could not import v1 files', ['Nothing was loaded.'],
      expect.arrayContaining([expect.stringContaining('Error at bad.map, line 2:')]));
    expect(actions.confirm).not.toHaveBeenCalled();
  });

  it('preserves the session when a file cannot be read', async () => {
    const actions = makeActions();
    await importSelectedV1([file('a.map', 'a b 1'), {
      name: 'a.nodes', text: async () => { throw new Error('Read failed'); },
    }], actions);
    actions.expectUnchanged();
    expect(actions.report).toHaveBeenCalledWith('Could not read a.nodes', ['Read failed']);
    expect(actions.confirm).not.toHaveBeenCalled();
  });

  it('preserves the session when replacement is declined', async () => {
    const actions = makeActions();
    actions.confirm.mockResolvedValue(false);
    await importSelectedV1([file('a.map', 'a b 1')], actions);
    actions.expectUnchanged();
    expect(actions.confirm).toHaveBeenCalledOnce();
  });

  it('shows filename and line diagnostics and loads only after confirmation', async () => {
    const actions = makeActions();
    await importSelectedV1([file('a.map', 'a b 0'), file('b.nodes', 'a 1 2')], actions);
    expect(actions.confirm).toHaveBeenCalledWith('a.map', expect.arrayContaining([
      expect.stringContaining('Warning: File names do not match'),
      expect.stringContaining('Warning at a.map, line 1:'),
      expect.stringContaining('Warning at a.map, line 1: No coordinates'),
    ]));
    expect(actions.load).toHaveBeenCalledOnce();
    expect(actions.load).toHaveBeenCalledWith(expect.objectContaining({
      meta: { name: 'a', source: 'v1-import' },
    }), 'a.map');
    expect(actions.state.playback).toBeNull();
  });
});
