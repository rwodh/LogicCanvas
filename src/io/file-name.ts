const FALLBACK = 'graph.json';
const RESERVED = /^(con|prn|aux|nul|com[1-9]|lpt[1-9])$/i;

/**
 * Turns a graph name into a download file name that is valid on Windows (and elsewhere):
 * invalid characters become "_", trailing dots/spaces are removed, reserved device names get a
 * trailing "_", length is capped, and an empty or meaningless result falls back to "graph.json".
 */
export function safeFileName(name: string, ext = '.json'): string {
  // eslint-disable-next-line no-control-regex
  let stem = name.replace(/[<>:"/\\|?*\u0000-\u001f]/g, '_').trim();
  stem = stem.replace(/[. ]+$/, '');
  if (stem.length > 100) stem = stem.slice(0, 100).replace(/[. ]+$/, '');
  if (stem === '' || /^[_.\s]*$/.test(stem)) return FALLBACK;
  if (RESERVED.test(stem.split('.')[0] ?? '')) stem += '_';
  return stem + ext;
}
