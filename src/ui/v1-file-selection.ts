/** Select a v1 file pair by name without reading files or depending on the DOM. */
export type V1FileSelection<T> =
  | { ok: true; map: T; nodes?: T; warnings: string[] }
  | { ok: false; errors: string[] };

export function selectV1Files<T extends { name: string }>(files: readonly T[]): V1FileSelection<T> {
  const maps: T[] = [];
  const nodes: T[] = [];
  const errors: string[] = [];
  const stem = (name: string): string => name.slice(0, name.lastIndexOf('.')).toLowerCase();
  for (const file of files) {
    const name = file.name.toLowerCase();
    if (name.endsWith('.map')) maps.push(file);
    else if (name.endsWith('.nodes')) nodes.push(file);
    else errors.push(`Unsupported file: ${file.name}. Choose .map and optionally .nodes.`);
  }
  if (maps.length === 0) errors.push('Choose one .map file.');
  if (maps.length > 1) errors.push('Choose only one .map file.');
  if (nodes.length > 1) errors.push('Choose at most one .nodes file.');
  const map = maps[0];
  const nodeFile = nodes[0];
  if (errors.length || !map) return { ok: false, errors };
  const warnings = nodeFile && stem(map.name) !== stem(nodeFile.name)
    ? [`File names do not match: ${map.name} and ${nodeFile.name}. Check that they belong together.`]
    : [];
  return { ok: true, map, ...(nodeFile ? { nodes: nodeFile } : {}), warnings };
}
