/**
 * Id generation (DESIGN §4.2). One rule: among ids shaped `<prefix><digits>` take the largest number
 * and add 1. Other id shapes (e.g. `osm:n123`, `A`) are ignored. Pure: no hidden counter.
 * Limitation: if the highest-numbered id is deleted, the next generated id reuses it.
 */
export function maxNumericSuffix(prefix: string, ids: Iterable<string>): number {
  const re = new RegExp(`^${prefix}(\\d+)$`);
  let max = 0;
  for (const id of ids) {
    const m = re.exec(id);
    if (!m || m[1] === undefined) continue;
    const k = Number(m[1]);
    if (Number.isSafeInteger(k) && k > max) max = k;
  }
  return max;
}

export function nextNodeId(g: { nodes: readonly { id: string }[] }): string {
  return `n${maxNumericSuffix('n', g.nodes.map((n) => n.id)) + 1}`;
}

export function nextEdgeId(g: { edges: readonly { id: string }[] }): string {
  return `e${maxNumericSuffix('e', g.edges.map((e) => e.id)) + 1}`;
}
