/// <reference types="vite/client" />
import { describe, expect, it } from 'vitest';
import campusMap from '../../tests/fixtures/v1/campus.map?raw';
import campusNodes from '../../tests/fixtures/v1/campus.nodes?raw';
import homeMap from '../../tests/fixtures/v1/home.map?raw';
import homeNodes from '../../tests/fixtures/v1/home.nodes?raw';
import schoolMap from '../../tests/fixtures/v1/school.map?raw';
import schoolNodes from '../../tests/fixtures/v1/school.nodes?raw';
import testMap from '../../tests/fixtures/v1/test.map?raw';
import testNodes from '../../tests/fixtures/v1/test.nodes?raw';
import { createGraphView } from '../core/graph/graph-view';
import { importV1 } from './v1-import';

describe('v1 fixture imports', () => {
  it.each([
    ['campus', campusMap, campusNodes, 6, 7],
    ['home', homeMap, homeNodes, 4, 6],
    ['school', schoolMap, schoolNodes, 3, 4],
    ['test', testMap, testNodes, 5, 6],
  ] as const)('imports %s in file order', (name, map, nodes, nodeCount, edgeCount) => {
    const result = importV1(map, nodes, name);
    expect(result.problems.filter((p) => p.level === 'error')).toEqual([]);
    expect(result.graph).toMatchObject({
      directed: false, coordSpace: { kind: 'canvas' }, meta: { name, source: 'v1-import' },
    });
    expect(result.graph?.nodes).toHaveLength(nodeCount);
    expect(result.graph?.edges).toHaveLength(edgeCount);
    expect(result.graph?.edges.map((e) => e.id)).toEqual(
      Array.from({ length: edgeCount }, (_, i) => 'e' + (i + 1)),
    );
  });

  it('matches the home.map adjacency order in DESIGN §4.5', () => {
    const graph = importV1(homeMap, homeNodes, 'home').graph!;
    const view = createGraphView(graph);
    expect(view.out('a').map((i) => [i.other, i.edge.weight, i.edge.id])).toEqual([
      ['b', 1, 'e1'], ['d', 4, 'e4'], ['c', 5, 'e6'],
    ]);
    expect(view.out('c').map((i) => [i.other, i.edge.weight])).toEqual([
      ['b', 3], ['d', 6], ['a', 5],
    ]);
  });

  it('keeps the reversed parallel edge and zero weight in school.map', () => {
    const result = importV1(schoolMap, schoolNodes, 'school');
    expect(result.graph?.edges.slice(2)).toEqual([
      { id: 'e3', from: 'B', to: 'C', weight: 1 },
      { id: 'e4', from: 'C', to: 'B', weight: 0 },
    ]);
    expect(result.problems.filter((p) => p.level === 'warning').map((p) => p.line)).toEqual([4, 4]);
  });
});

describe('v1 import diagnostics', () => {
  it('handles CRLF, missing final newlines, blanks, duplicates and fallback positions', () => {
    const result = importV1(
      'a b 5.5 extra\r\nb a 0\r\na a 1\r\n\r\nc b 2',
      'a 1 2\r\nb 5 6\r\na 3 4\r\nsolo 8 9',
      'mixed',
    );
    expect(result.graph?.nodes.map((n) => n.id)).toEqual(['a', 'b', 'solo', 'c']);
    expect(result.graph?.nodes[0]?.pos).toEqual({ x: 3, y: 4 });
    expect(result.graph?.nodes[3]?.pos).toEqual({ x: 600, y: 300 });
    expect(result.graph?.edges.map((e) => e.weight)).toEqual([5.5, 0, 1, 2]);
    expect(result.problems).toEqual(expect.arrayContaining([
      expect.objectContaining({ level: 'warning', file: 'map', line: 1, message: expect.stringMatching(/v1 would read 5/) }),
      expect.objectContaining({ level: 'warning', file: 'map', line: 2, message: expect.stringMatching(/Parallel/) }),
      expect.objectContaining({ level: 'warning', file: 'map', line: 2, message: expect.stringMatching(/Zero/) }),
      expect.objectContaining({ level: 'warning', file: 'map', line: 3, message: expect.stringMatching(/Self-loop/) }),
      expect.objectContaining({ level: 'info', file: 'map', line: 4 }),
      expect.objectContaining({ level: 'warning', file: 'map', line: 5, message: expect.stringMatching(/coordinates/) }),
      expect.objectContaining({ level: 'warning', file: 'nodes', line: 3, message: expect.stringMatching(/Duplicate/) }),
      expect.objectContaining({ level: 'info', file: 'nodes', line: 4, message: expect.stringMatching(/isolated/) }),
    ]));
    expect(result.problems.some((p) => p.level === 'error')).toBe(false);
  });

  it('places all map nodes deterministically when the nodes file is absent', () => {
    const result = importV1('a b 1\nb c 2', undefined, 'no coordinates');
    expect(result.graph?.nodes.map((n) => n.id)).toEqual(['a', 'b', 'c']);
    expect(result.graph?.nodes[0]?.pos).toEqual({ x: 600, y: 300 });
    expect(result.problems).toContainEqual(expect.objectContaining({ level: 'warning', file: 'nodes', line: 1 }));
    expect(importV1('a b 1\nb c 2', undefined, 'no coordinates')).toEqual(result);
  });

  it.each([
    ['a b', 'a 1 2', 'map', 1],
    ['a b 1\nc d nope', 'a 1 2', 'map', 2],
    ['a b -1', undefined, 'map', 1],
    ['a b Infinity', undefined, 'map', 1],
    ['a b 1e999', undefined, 'map', 1],
    ['a b 2', 'a 1 2\nb x 4', 'nodes', 2],
    ['a b 2', 'a 1', 'nodes', 1],
    ['a b 2', 'a 1 NaN', 'nodes', 1],
  ] as const)('returns errors and no graph for broken input %#', (map, nodes, file, line) => {
    const result = importV1(map, nodes, 'broken');
    expect(result.graph).toBeUndefined();
    expect(result.problems).toContainEqual(expect.objectContaining({ level: 'error', file, line }));
  });
});
