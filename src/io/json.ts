import type {
  Attribution,
  CoordSpace,
  Graph,
  GraphEdge,
  GraphNode,
  GraphSource,
  LatLon,
} from '../core/graph/types';

export const FORMAT = 'map-navigator-graph';
export const CURRENT_VERSION = 1;

export interface JsonProblem {
  level: 'error' | 'warning';
  /** Location in the document, e.g. `nodes[2].pos.x`. Empty string = the document itself. */
  path: string;
  message: string;
}

export interface ParseResult {
  graph?: Graph;
  problems: JsonProblem[];
}

const SOURCES: readonly GraphSource[] = ['editor', 'v1-import', 'image', 'osm', 'research'];

type Rec = Record<string, unknown>;
const isRec = (v: unknown): v is Rec => typeof v === 'object' && v !== null && !Array.isArray(v);
const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const isStr = (v: unknown): v is string => typeof v === 'string';

/** Older versions are upgraded one step at a time. Version 1 is the first, so the table is empty. */
const MIGRATIONS: Record<number, (data: Rec) => Rec> = {};

function migrate(data: Rec, version: number): Rec {
  let d = data;
  for (let v = version; v < CURRENT_VERSION; v++) {
    const step = MIGRATIONS[v];
    if (step) d = step(d);
  }
  return d;
}

// ---------------------------------------------------------------- serialise

function sortedTags(tags: Record<string, string>): Record<string, string> {
  const out: Record<string, string> = {};
  for (const k of Object.keys(tags).sort()) out[k] = tags[k] as string;
  return out;
}

function coordSpaceOut(cs: CoordSpace): Rec {
  switch (cs.kind) {
    case 'canvas':
      return { kind: 'canvas' };
    case 'image': {
      const o: Rec = { kind: 'image', imageName: cs.imageName, width: cs.width, height: cs.height };
      if (cs.unitsPerPixel !== undefined) o.unitsPerPixel = cs.unitsPerPixel;
      if (cs.unitName !== undefined) o.unitName = cs.unitName;
      return o;
    }
    case 'geo':
      return {
        kind: 'geo',
        projection: cs.projection,
        origin: { lat: cs.origin.lat, lon: cs.origin.lon },
      };
  }
}

function nodeOut(n: GraphNode): Rec {
  const o: Rec = { id: n.id, label: n.label, pos: { x: n.pos.x, y: n.pos.y } };
  if (n.geo) o.geo = { lat: n.geo.lat, lon: n.geo.lon };
  if (n.tags) o.tags = sortedTags(n.tags);
  return o;
}

function edgeOut(e: GraphEdge): Rec {
  const o: Rec = { id: e.id, from: e.from, to: e.to, weight: e.weight };
  if (e.tags) o.tags = sortedTags(e.tags);
  return o;
}

/** Fixed key order, array order preserved: saving the same graph twice gives identical text. */
export function serializeGraph(g: Graph): string {
  const meta: Rec = { name: g.meta.name, source: g.meta.source };
  if (g.meta.attribution) {
    const a = g.meta.attribution;
    meta.attribution = { text: a.text, url: a.url, licence: a.licence };
  }
  const doc: Rec = {
    format: FORMAT,
    version: CURRENT_VERSION,
    directed: g.directed,
    coordSpace: coordSpaceOut(g.coordSpace),
  };
  if (g.start !== undefined) doc.start = g.start;
  if (g.end !== undefined) doc.end = g.end;
  doc.meta = meta;
  doc.nodes = g.nodes.map(nodeOut);
  doc.edges = g.edges.map(edgeOut);
  return JSON.stringify(doc, null, 2) + '\n';
}

// ----------------------------------------------------------------- validate

class Collector {
  readonly problems: JsonProblem[] = [];
  error(path: string, message: string): void {
    this.problems.push({ level: 'error', path, message });
  }
  warn(path: string, message: string): void {
    this.problems.push({ level: 'warning', path, message });
  }
  get hasError(): boolean {
    return this.problems.some((p) => p.level === 'error');
  }
  unknownKeys(obj: Rec, known: readonly string[], path: string): void {
    for (const k of Object.keys(obj)) {
      if (!known.includes(k)) {
        this.warn(path ? `${path}.${k}` : k, `Unknown field "${k}" was dropped.`);
      }
    }
  }
}

function readNum(c: Collector, obj: Rec, key: string, path: string): number | undefined {
  const v = obj[key];
  if (!isNum(v)) {
    c.error(`${path}.${key}`, `"${key}" must be a finite number (got ${describe(v)}).`);
    return undefined;
  }
  return v;
}

function readStr(c: Collector, obj: Rec, key: string, path: string): string | undefined {
  const v = obj[key];
  if (!isStr(v)) {
    c.error(`${path}.${key}`, `"${key}" must be a string (got ${describe(v)}).`);
    return undefined;
  }
  return v;
}

function describe(v: unknown): string {
  if (v === undefined) return 'missing';
  if (v === null) return 'null';
  if (typeof v === 'number') return String(v);
  if (typeof v === 'string') return JSON.stringify(v);
  return Array.isArray(v) ? 'an array' : typeof v === 'object' ? 'an object' : typeof v;
}

function readLatLon(c: Collector, v: unknown, path: string): LatLon | undefined {
  if (!isRec(v)) {
    c.error(path, `Must be an object with "lat" and "lon" (got ${describe(v)}).`);
    return undefined;
  }
  c.unknownKeys(v, ['lat', 'lon'], path);
  const lat = readNum(c, v, 'lat', path);
  const lon = readNum(c, v, 'lon', path);
  if (lat === undefined || lon === undefined) return undefined;
  if (lat < -90 || lat > 90) c.error(`${path}.lat`, `"lat" must be between -90 and 90 (got ${lat}).`);
  if (lon < -180 || lon > 180) c.error(`${path}.lon`, `"lon" must be between -180 and 180 (got ${lon}).`);
  return { lat, lon };
}

function readTags(c: Collector, v: unknown, path: string): Record<string, string> | undefined {
  if (v === undefined) return undefined;
  if (!isRec(v)) {
    c.error(path, `"tags" must be an object of strings (got ${describe(v)}).`);
    return undefined;
  }
  const out: Record<string, string> = {};
  for (const [k, val] of Object.entries(v)) {
    if (!isStr(val)) c.error(`${path}.${k}`, `Tag value must be a string (got ${describe(val)}).`);
    else out[k] = val;
  }
  return out;
}

function readCoordSpace(c: Collector, v: unknown): CoordSpace | undefined {
  const path = 'coordSpace';
  if (!isRec(v)) {
    c.error(path, `"coordSpace" must be an object (got ${describe(v)}).`);
    return undefined;
  }
  switch (v.kind) {
    case 'canvas':
      c.unknownKeys(v, ['kind'], path);
      return { kind: 'canvas' };
    case 'image': {
      c.unknownKeys(v, ['kind', 'imageName', 'width', 'height', 'unitsPerPixel', 'unitName'], path);
      const imageName = readStr(c, v, 'imageName', path);
      const width = readNum(c, v, 'width', path);
      const height = readNum(c, v, 'height', path);
      if (width !== undefined && width <= 0) c.error(`${path}.width`, '"width" must be positive.');
      if (height !== undefined && height <= 0) c.error(`${path}.height`, '"height" must be positive.');
      let unitsPerPixel: number | undefined;
      if (v.unitsPerPixel !== undefined) {
        unitsPerPixel = readNum(c, v, 'unitsPerPixel', path);
        if (unitsPerPixel !== undefined && unitsPerPixel <= 0) {
          c.error(`${path}.unitsPerPixel`, '"unitsPerPixel" must be positive.');
        }
      }
      let unitName: string | undefined;
      if (v.unitName !== undefined) unitName = readStr(c, v, 'unitName', path);
      if (imageName === undefined || width === undefined || height === undefined) return undefined;
      const cs: CoordSpace = { kind: 'image', imageName, width, height };
      if (unitsPerPixel !== undefined) cs.unitsPerPixel = unitsPerPixel;
      if (unitName !== undefined) cs.unitName = unitName;
      return cs;
    }
    case 'geo': {
      c.unknownKeys(v, ['kind', 'projection', 'origin'], path);
      if (v.projection !== 'local-equirectangular') {
        c.error(
          `${path}.projection`,
          `"projection" must be "local-equirectangular" (got ${describe(v.projection)}).`,
        );
      }
      const origin = readLatLon(c, v.origin, `${path}.origin`);
      if (!origin || v.projection !== 'local-equirectangular') return undefined;
      return { kind: 'geo', projection: 'local-equirectangular', origin };
    }
    default:
      c.error(
        `${path}.kind`,
        `"kind" must be "canvas", "image" or "geo" (got ${describe(v.kind)}).`,
      );
      return undefined;
  }
}

function readAttribution(c: Collector, v: unknown, path: string): Attribution | undefined {
  if (!isRec(v)) {
    c.error(path, `"attribution" must be an object with text, url and licence (got ${describe(v)}).`);
    return undefined;
  }
  c.unknownKeys(v, ['text', 'url', 'licence'], path);
  const text = readStr(c, v, 'text', path);
  const url = readStr(c, v, 'url', path);
  const licence = readStr(c, v, 'licence', path);
  if (text === undefined || url === undefined || licence === undefined) return undefined;
  return { text, url, licence };
}

/** Validates an already-parsed JSON value. Never throws. */
export function validateGraphData(input: unknown): ParseResult {
  const c = new Collector();
  try {
    const graph = validate(c, input);
    return c.hasError || !graph ? { problems: c.problems } : { graph, problems: c.problems };
  } catch (err) {
    c.error('', `Unexpected problem while validating: ${err instanceof Error ? err.message : String(err)}`);
    return { problems: c.problems };
  }
}

function validate(c: Collector, input: unknown): Graph | undefined {
  if (!isRec(input)) {
    c.error('', `The file must contain a JSON object (got ${describe(input)}).`);
    return undefined;
  }
  if (input.format !== FORMAT) {
    c.error('format', `"format" must be "${FORMAT}" (got ${describe(input.format)}). Is this a Map Navigator graph file?`);
    return undefined;
  }
  const version = input.version;
  if (typeof version !== 'number' || !Number.isInteger(version) || version < 1) {
    c.error('version', `"version" must be a positive whole number (got ${describe(version)}).`);
    return undefined;
  }
  if (version > CURRENT_VERSION) {
    c.error(
      'version',
      `This file is version ${version}, but this app reads up to version ${CURRENT_VERSION}. Update the app to open it.`,
    );
    return undefined;
  }
  const doc = migrate(input, version);

  c.unknownKeys(doc, ['format', 'version', 'directed', 'coordSpace', 'start', 'end', 'meta', 'nodes', 'edges'], '');

  if (typeof doc.directed !== 'boolean') {
    c.error('directed', `"directed" must be true or false (got ${describe(doc.directed)}).`);
  }
  const coordSpace = readCoordSpace(c, doc.coordSpace);

  // meta
  let name: string | undefined;
  let source: GraphSource | undefined;
  let attribution: Attribution | undefined;
  if (!isRec(doc.meta)) {
    c.error('meta', `"meta" must be an object (got ${describe(doc.meta)}).`);
  } else {
    c.unknownKeys(doc.meta, ['name', 'source', 'attribution'], 'meta');
    name = readStr(c, doc.meta, 'name', 'meta');
    if (!SOURCES.includes(doc.meta.source as GraphSource)) {
      c.error('meta.source', `"source" must be one of ${SOURCES.join(', ')} (got ${describe(doc.meta.source)}).`);
    } else {
      source = doc.meta.source as GraphSource;
    }
    if (doc.meta.attribution !== undefined) {
      attribution = readAttribution(c, doc.meta.attribution, 'meta.attribution');
    } else if (source === 'osm') {
      c.error('meta.attribution', 'Graphs with source "osm" must carry "meta.attribution" (OpenStreetMap licence requirement).');
    }
  }

  // nodes
  const nodes: GraphNode[] = [];
  const nodeIds = new Set<string>();
  if (!Array.isArray(doc.nodes)) {
    c.error('nodes', `"nodes" must be an array (got ${describe(doc.nodes)}).`);
  } else {
    doc.nodes.forEach((raw: unknown, i: number) => {
      const path = `nodes[${i}]`;
      if (!isRec(raw)) {
        c.error(path, `Each node must be an object (got ${describe(raw)}).`);
        return;
      }
      c.unknownKeys(raw, ['id', 'label', 'pos', 'geo', 'tags'], path);
      const id = readStr(c, raw, 'id', path);
      if (id !== undefined) {
        if (id === '') c.error(`${path}.id`, 'Node id must not be empty.');
        else if (nodeIds.has(id)) c.error(`${path}.id`, `Duplicate node id "${id}".`);
        else nodeIds.add(id);
      }
      const label = readStr(c, raw, 'label', path);
      let pos: { x: number; y: number } | undefined;
      if (!isRec(raw.pos)) {
        c.error(`${path}.pos`, `"pos" must be an object with "x" and "y" (got ${describe(raw.pos)}).`);
      } else {
        c.unknownKeys(raw.pos, ['x', 'y'], `${path}.pos`);
        const x = readNum(c, raw.pos, 'x', `${path}.pos`);
        const y = readNum(c, raw.pos, 'y', `${path}.pos`);
        if (x !== undefined && y !== undefined) pos = { x, y };
      }
      const geo = raw.geo === undefined ? undefined : readLatLon(c, raw.geo, `${path}.geo`);
      const tags = readTags(c, raw.tags, `${path}.tags`);
      if (id === undefined || label === undefined || !pos) return;
      const node: GraphNode = { id, label, pos };
      if (geo) node.geo = geo;
      if (tags) node.tags = tags;
      nodes.push(node);
    });
  }

  // edges
  const edges: GraphEdge[] = [];
  const edgeIds = new Set<string>();
  if (!Array.isArray(doc.edges)) {
    c.error('edges', `"edges" must be an array (got ${describe(doc.edges)}).`);
  } else {
    doc.edges.forEach((raw: unknown, i: number) => {
      const path = `edges[${i}]`;
      if (!isRec(raw)) {
        c.error(path, `Each edge must be an object (got ${describe(raw)}).`);
        return;
      }
      c.unknownKeys(raw, ['id', 'from', 'to', 'weight', 'tags'], path);
      const id = readStr(c, raw, 'id', path);
      if (id !== undefined) {
        if (id === '') c.error(`${path}.id`, 'Edge id must not be empty.');
        else if (edgeIds.has(id)) c.error(`${path}.id`, `Duplicate edge id "${id}".`);
        else edgeIds.add(id);
      }
      const from = readStr(c, raw, 'from', path);
      const to = readStr(c, raw, 'to', path);
      if (from !== undefined && !nodeIds.has(from)) {
        c.error(`${path}.from`, `Edge ${id ?? i} starts at unknown node "${from}".`);
      }
      if (to !== undefined && !nodeIds.has(to)) {
        c.error(`${path}.to`, `Edge ${id ?? i} ends at unknown node "${to}".`);
      }
      const weight = readNum(c, raw, 'weight', path);
      const tags = readTags(c, raw.tags, `${path}.tags`);
      if (id === undefined || from === undefined || to === undefined || weight === undefined) return;
      const edge: GraphEdge = { id, from, to, weight };
      if (tags) edge.tags = tags;
      edges.push(edge);
    });
  }

  // start / end
  const markers: { start?: string; end?: string } = {};
  for (const key of ['start', 'end'] as const) {
    const v = doc[key];
    if (v === undefined) continue;
    if (!isStr(v)) c.error(key, `"${key}" must be a node id string (got ${describe(v)}).`);
    else if (!nodeIds.has(v)) c.error(key, `"${key}" refers to unknown node "${v}".`);
    else markers[key] = v;
  }

  if (
    c.hasError ||
    typeof doc.directed !== 'boolean' ||
    !coordSpace ||
    name === undefined ||
    source === undefined
  ) {
    return undefined;
  }
  const graph: Graph = {
    directed: doc.directed,
    coordSpace,
    nodes,
    edges,
    meta: { name, source },
  };
  if (attribution) graph.meta.attribution = attribution;
  if (markers.start !== undefined) graph.start = markers.start;
  if (markers.end !== undefined) graph.end = markers.end;
  return graph;
}

/** Parses and validates graph JSON text. Never throws; problems carry the location of each issue. */
export function parseGraph(text: string): ParseResult {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch (err) {
    const reason = err instanceof Error ? err.message : String(err);
    return { problems: [{ level: 'error', path: '', message: `Not valid JSON: ${reason}` }] };
  }
  return validateGraphData(data);
}
