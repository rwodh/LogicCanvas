import { describe, expect, it } from 'vitest';
import { addEdge, addNode, createGraph, setDirected, setEnd, setStart } from '../core/graph/graph-ops';
import type { Graph } from '../core/graph/types';
import { parseGraph, serializeGraph, validateGraphData } from './json';

function build(): Graph {
  let g = createGraph('demo');
  const add = (x: number, y: number, label: string): void => {
    const r = addNode(g, { x, y }, label);
    if (r.ok) g = r.graph;
  };
  add(100, 100, 'A');
  add(200, 141, 'B');
  add(300, 267, 'C');
  for (const [u, v, w] of [['n1', 'n2', 5], ['n2', 'n3', 6], ['n1', 'n2', 2]] as const) {
    const r = addEdge(g, u, v, w);
    if (r.ok) g = r.graph;
  }
  const s = setStart(g, 'n1');
  if (s.ok) g = s.graph;
  const e = setEnd(g, 'n3');
  if (e.ok) g = e.graph;
  return g;
}

function doc(): Record<string, any> {
  return JSON.parse(serializeGraph(build()));
}

function errors(value: unknown) {
  const r = validateGraphData(value);
  return { r, errs: r.problems.filter((p) => p.level === 'error') };
}

describe('serialize / parse round trip', () => {
  it('round-trips a graph exactly', () => {
    const g = build();
    const r = parseGraph(serializeGraph(g));
    expect(r.problems).toEqual([]);
    expect(r.graph).toEqual(g);
  });

  it('save → load → save is byte-identical', () => {
    const text = serializeGraph(build());
    const again = serializeGraph(parseGraph(text).graph as Graph);
    expect(again).toBe(text);
  });

  it('writes keys in a fixed order and ends with a newline', () => {
    const text = serializeGraph(build());
    expect(Object.keys(JSON.parse(text))).toEqual([
      'format', 'version', 'directed', 'coordSpace', 'start', 'end', 'meta', 'nodes', 'edges',
    ]);
    expect(text.endsWith('}\n')).toBe(true);
  });

  it('preserves node and edge order, parallel edges and directed flag', () => {
    const g = setDirected(build(), true).graph;
    const back = parseGraph(serializeGraph(g)).graph as Graph;
    expect(back.edges.map((e) => e.id)).toEqual(g.edges.map((e) => e.id));
    expect(back.directed).toBe(true);
  });

  it('round-trips image / geo coordinate spaces, tags, geo and attribution', () => {
    const g: Graph = {
      directed: true,
      coordSpace: { kind: 'geo', projection: 'local-equirectangular', origin: { lat: 51.5, lon: -0.1 } },
      nodes: [
        { id: 'osm:n1', label: '', pos: { x: 0, y: 0 }, geo: { lat: 51.5, lon: -0.1 }, tags: { z: '1', a: '2' } },
      ],
      edges: [],
      meta: {
        name: 'osm',
        source: 'osm',
        attribution: { text: '© OpenStreetMap contributors', url: 'https://www.openstreetmap.org/copyright', licence: 'ODbL-1.0' },
      },
    };
    const text = serializeGraph(g);
    expect(text.indexOf('"a"')).toBeLessThan(text.indexOf('"z"')); // tags sorted
    const r = parseGraph(text);
    expect(r.problems).toEqual([]);
    expect(r.graph?.nodes[0]?.geo).toEqual({ lat: 51.5, lon: -0.1 });

    const img: Graph = {
      ...createGraph('i', { source: 'image' }),
      coordSpace: { kind: 'image', imageName: 'm.png', width: 800, height: 600, unitsPerPixel: 0.5, unitName: 'm' },
    };
    expect(parseGraph(serializeGraph(img)).graph).toEqual(img);
  });
});

describe('validator rejects bad input with useful messages', () => {
  it('never throws on garbage', () => {
    for (const text of ['', 'not json', '{', 'null', '42', '"x"', '[]', '{"format":1}']) {
      const r = parseGraph(text);
      expect(r.graph).toBeUndefined();
      expect(r.problems.length).toBeGreaterThan(0);
    }
    expect(validateGraphData(undefined).graph).toBeUndefined();
  });

  it('reports invalid JSON text', () => {
    const r = parseGraph('{"format": ');
    expect(r.problems[0]?.message).toMatch(/Not valid JSON/);
  });

  it('wrong format', () => {
    const d = doc();
    d.format = 'something-else';
    const { r, errs } = errors(d);
    expect(r.graph).toBeUndefined();
    expect(errs[0]?.path).toBe('format');
    expect(errs[0]?.message).toContain('map-navigator-graph');
    expect(errs[0]?.message).toContain('LogicCanvas graph file');
  });

  it('unknown / invalid version', () => {
    const d = doc();
    d.version = 99;
    expect(errors(d).errs[0]?.message).toMatch(/version 99.*up to version 1/);
    d.version = 'one';
    expect(errors(d).errs[0]?.path).toBe('version');
    d.version = 0;
    expect(errors(d).errs[0]?.path).toBe('version');
  });

  it('duplicate node and edge ids', () => {
    const d = doc();
    d.nodes[1].id = 'n1';
    d.edges[1].id = 'e1';
    const paths = errors(d).errs.map((e) => e.path);
    expect(paths).toContain('nodes[1].id');
    expect(paths).toContain('edges[1].id');
  });

  it('empty ids', () => {
    const d = doc();
    d.nodes[0].id = '';
    expect(errors(d).errs.some((e) => e.path === 'nodes[0].id' && /empty/.test(e.message))).toBe(true);
  });

  it('dangling edge endpoints name the missing node', () => {
    const d = doc();
    d.edges[0].to = 'ghost';
    const e = errors(d).errs.find((x) => x.path === 'edges[0].to');
    expect(e?.message).toContain('ghost');
  });

  it('non-finite or non-numeric weight and position', () => {
    const d = doc();
    d.edges[0].weight = 'heavy';
    d.nodes[0].pos.x = null;
    d.nodes[1].pos.y = '5';
    const paths = errors(d).errs.map((e) => e.path);
    expect(paths).toEqual(expect.arrayContaining(['edges[0].weight', 'nodes[0].pos.x', 'nodes[1].pos.y']));
    // JSON text cannot carry NaN/Infinity; 1e999 parses to Infinity
    const text = serializeGraph(build()).replace('"weight": 5', '"weight": 1e999');
    expect(parseGraph(text).problems.some((p) => p.path === 'edges[0].weight')).toBe(true);
  });

  it('start / end must exist', () => {
    const d = doc();
    d.start = 'nowhere';
    d.end = 7;
    const errs = errors(d).errs;
    expect(errs.find((e) => e.path === 'start')?.message).toContain('nowhere');
    expect(errs.find((e) => e.path === 'end')).toBeDefined();
  });

  it('osm source requires attribution', () => {
    const d = doc();
    d.meta.source = 'osm';
    const e = errors(d).errs.find((x) => x.path === 'meta.attribution');
    expect(e?.message).toMatch(/attribution/);
    d.meta.attribution = { text: 't', url: 'u', licence: 'l' };
    expect(errors(d).errs).toEqual([]);
  });

  it('bad directed flag, meta, coordSpace and containers', () => {
    const d = doc();
    d.directed = 'yes';
    d.meta.source = 'mars';
    d.coordSpace = { kind: 'polar' };
    d.nodes = {};
    d.edges = 3;
    const paths = errors(d).errs.map((e) => e.path);
    expect(paths).toEqual(
      expect.arrayContaining(['directed', 'meta.source', 'coordSpace.kind', 'nodes', 'edges']),
    );
  });

  it('collects several problems in one pass', () => {
    const d = doc();
    d.nodes[0].label = 5;
    d.edges[0].from = 'ghost';
    d.edges[1].weight = null;
    expect(errors(d).errs.length).toBeGreaterThanOrEqual(3);
  });

  it('unknown fields are dropped with a warning, not an error', () => {
    const d = doc();
    d.extra = 1;
    d.nodes[0].colour = 'red';
    const { r } = errors(d);
    expect(r.graph).toBeDefined();
    const warns = r.problems.filter((p) => p.level === 'warning').map((p) => p.path);
    expect(warns).toEqual(expect.arrayContaining(['extra', 'nodes[0].colour']));
    expect(JSON.stringify(r.graph)).not.toContain('colour');
  });

  it('an error means no graph is returned', () => {
    const d = doc();
    d.edges[0].weight = 'x';
    expect(validateGraphData(d).graph).toBeUndefined();
  });
});
