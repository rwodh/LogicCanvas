import type { Graph } from './types';

/** Sort object keys recursively while preserving the significant order of arrays. */
function canonical(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(canonical);
  if (value !== null && typeof value === 'object') {
    const obj = value as Record<string, unknown>;
    return Object.fromEntries(Object.keys(obj).sort().map((key) => [key, canonical(obj[key])]));
  }
  return value;
}

/** FNV-1a over the UTF-8 bytes of canonical JSON. */
export function graphHash(graph: Readonly<Graph>): string {
  const json = JSON.stringify(canonical(graph));
  let hash = 0x811c9dc5;
  const byte = (b: number): void => {
    hash = Math.imul(hash ^ b, 0x01000193) >>> 0;
  };
  for (const char of json) {
    const point = char.codePointAt(0) as number;
    if (point <= 0x7f) byte(point);
    else if (point <= 0x7ff) {
      byte(0xc0 | (point >>> 6));
      byte(0x80 | (point & 0x3f));
    } else if (point <= 0xffff) {
      byte(0xe0 | (point >>> 12));
      byte(0x80 | ((point >>> 6) & 0x3f));
      byte(0x80 | (point & 0x3f));
    } else {
      byte(0xf0 | (point >>> 18));
      byte(0x80 | ((point >>> 12) & 0x3f));
      byte(0x80 | ((point >>> 6) & 0x3f));
      byte(0x80 | (point & 0x3f));
    }
  }
  return hash.toString(16).padStart(8, '0');
}
