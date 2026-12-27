# LogicCanvas — Design

Status: M5.2b implemented; manual browser checks are pending in `docs/MANUAL-TEST-M5.2.md`. The React UI
uses the existing graph editor, trace controller, algorithms, importer, and Canvas renderer.
Licence: MIT.

---

## 1. Purpose, scope, glossary

LogicCanvas is a static web app (TypeScript + Vite, deployed to Cloudflare Pages, no backend) that
lets a user build or load a graph and **watch graph algorithms run step by step**, with the current
pseudocode line highlighted and live statistics. Only graph algorithms work today: BFS, DFS and
Dijkstra. It rebuilds v1, a C++/SFML Dijkstra navigator, and is planned to grow into a teaching tool
for shortest paths, traversal, MST and TSP.

Sources of graphs, in the order they arrive: drawing in the editor (M2), v1 `.map`/`.nodes` import
(M3), a map image as background with scale calibration (M8), OpenStreetMap roads (M9).

Hard rules (from the project brief):

- Every algorithm is one self-contained module that plugs into the step engine.
- Image-processing research stays out of the core engine.
- OSM-derived data always carries attribution.

Glossary

| Term | Meaning |
|---|---|
| **Graph** | Nodes + edges + coordinate space + `directed` flag (§4). |
| **Algorithm module** | One file set under `src/algorithms/<id>/` implementing `AlgorithmModule` (§5.2). |
| **Step** | One user-visible "Next" click. Highlights exactly one pseudocode line and carries a list of events. |
| **Event (`VizEvent`)** | An atomic visual/state change inside a step (node state, relax, frontier push, matrix cell…). |
| **Trace** | The complete, precomputed array of steps for one run, plus result and metadata. |
| **VisualState** | Everything the canvas and panels draw at a given step. Produced by applying steps to an initial state. |
| **Keyframe** | A stored copy of `VisualState` at some step index, used for fast backwards seeking. |
| **World units** | The coordinate units of `node.pos` (canvas px, image px, or metres for geo). |

---

## 2. Lessons from v1

v1 lives at `C:\WORKS\PROJECTS\Map Navigation System Project (C++)\Map Navigator` and is read-only
for this project. Two near-identical programs (`classic_version/main.cpp` with globals,
`oop_version/MapNavigator.cpp` with `class MapNavigator`) plus a `generator/generator.cpp` tool.

### 2.1 `.map` format (edge list)

```
A B 5
B C 6
C D 1
D A 2
A E 7
E D 3
```
(`data/test.map`)

- One edge per line: `<u> <v> <w>`, whitespace-separated. Shipped files use **CRLF**; the last line
  may lack a newline (`campus.map`).
- `u`, `v`: whitespace-free node names, case-sensitive (`home` uses `a b c d`, `campus` uses
  `Gate Admin Library …`).
- `w`: read with `istream >> int`. Negative is a hard error; **0 is accepted** (`school.map` contains
  `C B 0`). `5.5` would silently read as `5`; extra tokens on a line are silently ignored.
- **Always undirected**: the loader pushes `u→v` and `v→u`. Line order is adjacency order.
- **Duplicates become parallel edges** (`school.map` has `B C 1` *and* `C B 0`).
- A blank line in the middle of the file fails the `>>` chain and calls `exit(1)`. No comment syntax.

### 2.2 `.nodes` format (coordinates)

```
A 100 100
B 200 141
C 300 267
D 400 134
E 500 200
```
(`data/test.nodes`)

- One node per line: `<name> <x> <y>`; x, y parsed as `float` (in practice integers).
- Units are pixels of an **800×600 SFML window, y pointing down**.
- Duplicate names: last line wins (`map[id] = …`).
- `validateNodes()` requires every node from `.map` to have coordinates. Nodes present only in
  `.nodes` are drawn but are not part of the graph (v1 has no other way to express isolated nodes).
- The generator writes `y = 100 + rand() % 300` without seeding, and is stricter than the loader
  (rejects `w <= 0` and self-loops).

### 2.3 Graph model and loading in v1

- Graph: `unordered_map<string, vector<pair<string,int>>>` adjacency list keyed by name; coordinates:
  `unordered_map<string, sf::Vector2f>`.
- Startup: find `data/` (or `../data`), list `*.map`, user picks one, `loadGraph(base.map)`; GUI
  builds then call `loadNodeCoords(base.nodes)` and `validateNodes()`.
- Dijkstra: lazy-deletion binary heap (`priority_queue` + `greater<>`), skips stale entries, stops
  early at the target, guards `INT_MAX` overflow, rebuilds the path through `prev`, returns `-1` when
  unreachable.
- "Alternate path": remove each shortest-path edge in turn, re-run, return the first *different* path.
  This is not a true second-shortest path (a k-shortest-paths module could replace it later).

### 2.4 What v2 changes because of this

| v1 behaviour | v2 decision |
|---|---|
| `unordered_map` iteration → tie-breaking and draw order vary by build | All iteration follows array order; explicit tie-break rules (§5.6). |
| Parse errors `exit(1)` with no line number | Importer returns a list of problems with file + line (§4.6). |
| Only undirected, only integer weights | `directed` flag per graph; weights are finite numbers. |
| Isolated nodes impossible | Nodes are first-class; isolated nodes allowed. |
| Coordinates are window pixels | World units with an explicit `coordSpace` (§4.3). |
| Ships `arial.ttf` | Not copied (proprietary font). v2 uses the system font stack. |

---

## 3. (a) Folder / file layout

```
map-navigator-web/
├─ docs/
│  ├─ DESIGN.md                 this document (M1)
│  └─ HANDOFF.md                expands §6 into a full guide (M5)
├─ public/
│  └─ samples/                  v1 maps: originals + converted JSON (M3)
├─ src/
│  ├─ main.ts                   bootstraps the UI
│  ├─ core/                     PURE TypeScript: no DOM, no fetch, no Math.random
│  │  ├─ graph/
│  │  │  ├─ types.ts            Graph, GraphNode, GraphEdge, CoordSpace, Attribution
│  │  │  ├─ graph-ops.ts        addNode, moveNode, removeNode(+incident edges), addEdge, setWeight…
│  │  │  ├─ graph-view.ts       indexed read-only view: adjacency, node index
│  │  │  ├─ geometry.ts         euclidean, haversine, local projection
│  │  │  ├─ ids.ts              id generation
│  │  │  └─ hash.ts             canonical graph hash (detects "graph edited since this run")
│  │  └─ engine/
│  │     ├─ types.ts            Step, VizEvent, VisualState, AlgorithmModule, Trace
│  │     ├─ recorder.ts         record(): drains a module's generator into a Trace, applies caps
│  │     ├─ reducer.ts          initialState(), apply()
│  │     ├─ player.ts           Player: next/prev/seek/play, keyframes
│  │     ├─ requirements.ts     check(module, graph, params) → problems
│  │     ├─ measure.ts          timing run with recording off
│  │     └─ rng.ts              seeded PRNG (mulberry32)
│  ├─ algorithms/               PURE TypeScript, depends only on core
│  │  ├─ registry.ts            the single list of available modules
│  │  ├─ shared/                priority-queue.ts, union-find.ts, tsp-instance.ts, path.ts
│  │  ├─ bfs/                   index.ts, bfs.test.ts
│  │  ├─ dfs/                   …
│  │  ├─ dijkstra/              …
│  │  ├─ astar/  bellman-ford/  floyd-warshall/  prim/  kruskal/
│  │  └─ tsp-brute-force/  tsp-nearest-neighbour/  tsp-two-opt/  tsp-held-karp/  tsp-annealing/
│  ├─ io/                       depends on core only; receives text/bytes, never touches the DOM
│  │  ├─ json.ts                serialise, parse, validate, migrate (M2)
│  │  ├─ v1-import.ts           .map + .nodes → Graph + problems (M3)
│  │  ├─ image/                 (M8) image metadata + calibration math. NO image processing.
│  │  └─ osm/                   (M9) Overpass query, OSM → Graph, attribution
│  ├─ render/                   Canvas 2D; depends on core
│  │  ├─ canvas-renderer.ts     layered drawing (§7)
│  │  ├─ viewport.ts            pan/zoom, world ↔ screen
│  │  ├─ hit-test.ts            node/edge picking
│  │  └─ theme.ts               colours + dash patterns per visual state
│  └─ ui/                       DOM; depends on everything above
│     ├─ store.ts               tiny observable store used by the current vanilla UI
│     ├─ app.ts
│     ├─ editor/                tools: select/move, add node, add edge, delete, start/end
│     └─ panels/                algorithm-picker, playback, pseudocode, stats, frontier,
│                               matrix, union-find, tour, log, compare
├─ tests/
│  ├─ fixtures/v1/              copies of v1 data/*.map, *.nodes (M3) + malformed cases
│  └─ architecture.test.ts      asserts core/ and algorithms/ import no ui/, render/, DOM
├─ research/                    road detection (M10). Never imported by src/.
├─ index.html  package.json  tsconfig.json  tsconfig.core.json  vite.config.ts     (M2)
├─ LICENSE (MIT)                (M2)
└─ README.md                    (M5, with GIF)
```

Dependency direction (enforced by `tests/architecture.test.ts` and by `tsconfig.core.json`, which
type-checks `src/core` and `src/algorithms` with `lib: ["ES2022"]` only, so any DOM use fails to
compile):

```
ui ──► render ──► core ◄── algorithms
 │                 ▲
 └──► io ──────────┘          research/ ──(JSON files only)──► io
```

Algorithm tests sit next to their module (`src/algorithms/<id>/<id>.test.ts`). Cross-cutting tests
live in `tests/`.

---

## 4. (b) Graph model

### 4.1 Types

```ts
// src/core/graph/types.ts
export type NodeId = string;   // opaque, unique within a graph, never shown unless label is empty
export type EdgeId = string;

export interface Vec2   { x: number; y: number }
export interface LatLon { lat: number; lon: number }

export type CoordSpace =
  | { kind: 'canvas' }                               // world units = CSS px at zoom 1, y down
  | { kind: 'image'; imageName: string;              // world units = image pixels, y down
      width: number; height: number;
      unitsPerPixel?: number; unitName?: string }    // set by scale calibration (M8)
  | { kind: 'geo'; projection: 'local-equirectangular';
      origin: LatLon };                              // world units = metres east/south of origin (M9)

export interface Attribution {
  text: string;      // e.g. "© OpenStreetMap contributors"
  url: string;       // e.g. "https://www.openstreetmap.org/copyright"
  licence: string;   // e.g. "ODbL-1.0"
}

export interface GraphNode {
  id: NodeId;
  label: string;
  pos: Vec2;                         // always set: world units of the coordSpace
  geo?: LatLon;                      // set for geo graphs; pos is its projection
  tags?: Record<string, string>;     // free-form (e.g. OSM node id)
}

export interface GraphEdge {
  id: EdgeId;
  from: NodeId;
  to: NodeId;                        // undirected graphs: from/to order carries no meaning
  weight: number;                    // finite; sign rules are per algorithm (requirements)
  tags?: Record<string, string>;     // e.g. OSM way id, highway type
}

export interface Graph {
  directed: boolean;                 // one flag per graph; no mixed graphs
  coordSpace: CoordSpace;
  nodes: GraphNode[];                // ORDER IS SIGNIFICANT (determinism)
  edges: GraphEdge[];                // ORDER IS SIGNIFICANT (adjacency order)
  start?: NodeId;                    // editor's start/end markers (M2); default algorithm params
  end?: NodeId;
  meta: {
    name: string;
    source: 'editor' | 'v1-import' | 'image' | 'osm' | 'research';
    attribution?: Attribution;       // REQUIRED when source === 'osm'
  };
}
```

### 4.2 IDs

- IDs are opaque strings, unique per graph. Labels are what users see and may repeat.
- The editor generates `n1, n2, …` and `e1, e2, …`, skipping any id already in use.
- The v1 importer uses the v1 name as both `id` and `label` (v1 names are unique, whitespace-free
  tokens) and numbers edges `e1…eN` in file line order.
- OSM import (M9) uses `osm:n<osm node id>` for nodes and `osm:w<way id>:<k>` for edge segments.

### 4.3 Coordinates that work for drawing, images and lat/lon

- `pos` is always in **world units** of the graph's `coordSpace`, with y pointing down. The renderer
  and hit-testing only ever read `pos`, so they never care where coordinates came from.
- `canvas` (editor, v1 import): v1 pixel coordinates are used unchanged.
- `image` (M8): `pos` is in image pixels, so nodes stay glued to the picture at any zoom.
  Calibration stores `unitsPerPixel` (from two clicked points and a known real distance), which turns
  pixel lengths into metres/feet for edge weights and stats.
- `geo` (M9): `geo` holds lat/lon. `pos` is a local equirectangular projection in metres around
  `origin` (`x = R·Δλ·cos φ0`, `y = −R·Δφ`). This is accurate enough at city scale and keeps world
  units = metres, so edge lengths and weights match.

### 4.4 Directed vs undirected, weights, multi-edges

- One `directed` flag per graph (decision log #4). In an undirected graph each edge is stored once
  and is usable both ways. In a directed graph each edge goes `from → to` only.
- **OSM roads (M9)** import as `directed: true`: a **two-way road becomes two directed edges** (one
  each way) and a **one-way road becomes one directed edge**.
- Switching an existing graph from undirected to directed turns each edge into a pair of directed
  edges (the editor asks first). Directed → undirected merges each reverse pair with equal weight
  and warns about the rest.
- Weights are finite numbers. Zero is allowed. Negative weights are allowed in the model but each
  algorithm declares what it accepts (Dijkstra, A*: non-negative; Bellman-Ford, Floyd-Warshall: any).
- **Parallel edges are allowed** (every edge has its own id). This keeps v1 files such as
  `school.map` exactly as v1 read them. Self-loops are kept on import with a warning; the editor
  does not create them.
- New edges drawn in the editor default to `round(euclidean length in world units)`, editable.

### 4.5 Adjacency (`GraphView`)

```ts
// src/core/graph/graph-view.ts
export interface Incidence { edge: GraphEdge; other: NodeId }

export interface GraphView {
  readonly graph: Readonly<Graph>;
  readonly nodeIndex: ReadonlyMap<NodeId, number>;   // position in graph.nodes
  node(id: NodeId): GraphNode;
  edge(id: EdgeId): GraphEdge;
  /** Undirected: every incident edge. Directed: edges with from === u. Always in edges[] order. */
  out(u: NodeId): readonly Incidence[];
  /** Directed: edges with to === u. Undirected: same as out(u). */
  in(u: NodeId): readonly Incidence[];
}
```

"Edges in `edges[]` order" reproduces v1's adjacency order for imported files: for `home.map`,
`out('a')` is `b(1), d(4), c(5)` exactly as v1 iterates.

### 4.6 JSON serialisation (lands in M2)

```json
{
  "format": "map-navigator-graph",
  "version": 1,
  "directed": false,
  "coordSpace": { "kind": "canvas" },
  "start": "A",
  "end": "D",
  "meta": { "name": "test", "source": "v1-import" },
  "nodes": [
    { "id": "A", "label": "A", "pos": { "x": 100, "y": 100 } },
    { "id": "B", "label": "B", "pos": { "x": 200, "y": 141 } }
  ],
  "edges": [
    { "id": "e1", "from": "A", "to": "B", "weight": 5 }
  ]
}
```

Validator (`src/io/json.ts`, hand-written, no schema library) returns `{ graph?, problems[] }`:

- `format` must match; `version` must be known. Older versions pass through `migrate()` steps.
- Ids non-empty and unique; every edge endpoint exists; `weight`, `pos.x`, `pos.y` finite numbers.
- `start` / `end`, if present, must exist.
- `meta.source === 'osm'` requires `meta.attribution` (error otherwise).
- Unknown fields are dropped with a warning. Export writes nodes and edges in array order with a
  fixed key order, so saving the same graph twice produces identical files.

### 4.7 v1 `.map` / `.nodes` import (lands in M3)

`importV1(mapText: string, nodesText?: string, name: string): { graph?: Graph; problems: Problem[] }`
where `Problem = { level: 'error' | 'warning' | 'info'; file: 'map' | 'nodes'; line: number; message }`.

| Input situation | v1 behaviour | v2 importer |
|---|---|---|
| CRLF / missing final newline | works | works (split on `\r?\n`) |
| Blank line | `exit(1)` | skipped, `info` |
| Fewer than 3 tokens / non-numeric weight | `exit(1)` | `error` with line number |
| Negative weight | `exit(1)` | `error` |
| Weight `0` | accepted | accepted, `warning` |
| Non-integer weight `5.5` | read as `5` | kept as `5.5`, `warning` ("v1 would read 5") |
| Extra tokens | ignored | ignored, `warning` |
| Duplicate / reversed duplicate edge | parallel edges | parallel edges kept, `warning` |
| Self-loop `A A 3` | accepted | kept, `warning` |
| Node in `.map` but not in `.nodes` | GUI refuses to start | placed on a circle layout, `warning` |
| Node only in `.nodes` | drawn, not in graph | kept as an isolated node, `info` |
| Duplicate name in `.nodes` | last wins | last wins, `warning` |
| `.nodes` file absent | CLI works | all nodes on a circle layout, `warning` |

Result: `directed: false`, `coordSpace: canvas`, `meta.source: 'v1-import'`, node order = `.nodes`
order followed by any map-only nodes in first-appearance order, edge order = line order. Any `error`
means no graph is returned. There is no v2 → v1 export (not planned).

In M3 the four v1 sample pairs (`campus`, `home`, `school`, `test`) are copied into
`tests/fixtures/v1/` and `public/samples/`. v1 itself is never modified.

---

## 5. (c) Step engine

### 5.1 Generator-based vs precomputed event list

| Criterion | Live generator (pull a step when the user presses Next) | Precomputed trace (run to the end, store every step) |
|---|---|---|
| Stepping backwards | Generators cannot be cloned or rewound; needs re-running from step 0 or snapshots of algorithm internals | Index into an array; keyframes make it fast (§5.7) |
| Total step count, scrub bar, "jump to end" | Unknown until finished | Known immediately |
| Final result and stats before playback | Not available | Available (summary panel, compare mode) |
| Memory | O(1) steps | O(steps) → needs caps (§5.8) |
| Very long runs (simulated annealing) | Natural | Needs a cap or coarser emission |
| Testing | Must drive the generator | Plain arrays: deep-equal, golden snapshots |
| Compare mode (two runs side by side) | Hard to keep in sync | Easy: both lengths are known |
| Authoring | `yield` at each pseudocode line | Same, if modules are written as generators |

**Recommendation: precomputed trace, authored as generators.** Each module's `run()` is a
`function*` that `yield`s one `Step` per executed pseudocode line, which keeps algorithm code
readable and lets the line highlight sit right next to the code it describes. The engine's
`record()` drains that generator to completion into a `Trace`. Everything downstream (player,
panels, tests, compare mode) works on the array. Memory is bounded by the trace cap.

### 5.2 TypeScript declarations

```ts
// src/core/engine/types.ts
import type { Graph, GraphView, NodeId, EdgeId } from '../graph/types';

/* ---------- Algorithm module ---------- */

export type Category = 'traversal' | 'shortest-path' | 'all-pairs' | 'mst' | 'tsp';
export type PanelKind = 'frontier' | 'matrix' | 'union-find' | 'tour' | 'log';

export interface PseudoLine {
  key: string;        // stable id referenced by Step.line, e.g. "relax-test"
  text: string;       // display text, e.g. "if dist[u] + w < dist[v]:"
  indent: number;     // 0, 1, 2…
  silent?: boolean;   // executed lines whose evaluation changes nothing visible emit no step
}

export interface Requirements {
  graph: 'any' | 'directed' | 'undirected';
  weights: 'any' | 'non-negative' | 'ignored';
  source: 'required' | 'none';
  target: 'required' | 'optional' | 'none';
  maxNodes?: number;            // hard limit (exponential algorithms)
  connected?: boolean;          // e.g. MST on an undirected connected graph
}

export type ParamSpec =
  | { key: string; label: string; kind: 'node'; role: 'source' | 'target' }
  | { key: string; label: string; kind: 'number'; min: number; max: number; step: number }
  | { key: string; label: string; kind: 'choice'; options: { value: string; label: string }[] }
  | { key: string; label: string; kind: 'seed' };

export interface StatSpec {
  key: string;                  // e.g. "pops"
  label: string;                // e.g. "PQ pops"
  kind: 'counter' | 'gauge';    // counters add deltas; gauges are set
}

export interface Rng {
  readonly seed: number;
  next(): number;               // [0, 1)
  int(n: number): number;       // 0 … n-1
}

export interface RunContext {
  rng: Rng;                     // the ONLY randomness a module may use
  params: Readonly<Record<string, unknown>>;
}

export interface AlgorithmModule<P extends Record<string, unknown> = Record<string, unknown>> {
  id: string;                   // "dijkstra"
  name: string;                 // "Dijkstra"
  category: Category;
  pseudocode: PseudoLine[];
  params: ParamSpec[];
  defaults: P;
  requires: Requirements;
  stats: StatSpec[];
  frontier?: 'queue' | 'stack' | 'priority-queue';
  panels: PanelKind[];
  run(g: GraphView, params: P, ctx: RunContext): Generator<Step, AlgoResult, void>;
}

/* ---------- Steps and events ---------- */

export interface Step {
  line: string;                          // a PseudoLine.key of this module
  events: VizEvent[];                    // applied in order
  stats?: Record<string, number>;        // counter deltas, e.g. { pops: 1 }
  note?: string;                         // narration for the log, e.g. "relax a→b: 0+1 < ∞"
}

export type NodeVisual = 'idle' | 'frontier' | 'current' | 'visited' | 'settled';
export type EdgeVisual =
  | 'idle' | 'considering' | 'relaxed' | 'tree' | 'rejected' | 'path' | 'tour' | 'candidate';

export type FrontierItem = { kind: 'node'; id: NodeId } | { kind: 'edge'; id: EdgeId };

export type VizEvent =
  // ---- node / edge appearance (all algorithms)
  | { t: 'node'; id: NodeId; state: NodeVisual }
  | { t: 'node-label'; id: NodeId; text: string }          // "∞", "4", "g=3 h=2", "d=2/f=7"
  | { t: 'edge'; id: EdgeId; state: EdgeVisual }
  | { t: 'parent'; node: NodeId; parent: NodeId | null; via: EdgeId | null }
  // ---- relaxation (Dijkstra, A*, Bellman-Ford)
  | { t: 'relax'; edge: EdgeId; from: NodeId; to: NodeId;
      oldDist: number; candidate: number; improved: boolean }
  // ---- frontier operations (BFS queue, DFS stack, Dijkstra/A*/Prim priority queue)
  | { t: 'push'; seq: number; item: FrontierItem; key?: number }
  | { t: 'pop'; seq: number; item: FrontierItem; key?: number; stale?: boolean }
  // ---- phases (Bellman-Ford rounds, Floyd-Warshall k, SA epochs)
  | { t: 'phase'; name: string; index: number; of?: number }
  | { t: 'negative-cycle'; nodes: NodeId[]; edges: EdgeId[] }
  // ---- DP / matrix (Floyd-Warshall; Held-Karp uses its own table id)
  | { t: 'matrix-init'; id: string; rows: string[]; cols: string[]; values: number[][] }
  | { t: 'matrix-cell'; id: string; row: number; col: number; old: number; value: number;
      via?: NodeId }
  | { t: 'matrix-focus'; id: string; row?: number; col?: number; k?: number }
  // ---- MST (Prim, Kruskal)
  | { t: 'mst-accept'; edge: EdgeId; total: number }
  | { t: 'mst-reject'; edge: EdgeId; reason: 'cycle' | 'both-in-tree' }
  | { t: 'uf-find'; node: NodeId; root: NodeId; path: NodeId[] }
  | { t: 'uf-union'; a: NodeId; b: NodeId; newRoot: NodeId }
  // ---- TSP
  | { t: 'tour'; role: 'current' | 'best' | 'candidate'; nodes: NodeId[]; cost: number }
  | { t: 'two-opt'; i: number; j: number; delta: number; accepted: boolean }
  | { t: 'anneal'; iteration: number; temperature: number; delta: number;
      acceptProbability: number; draw: number; accepted: boolean }
  | { t: 'dp-cell'; table: string; subset: number; end: NodeId; value: number; from?: NodeId }
  // ---- results, gauges, messages (all algorithms)
  | { t: 'path'; nodes: NodeId[]; edges: EdgeId[]; cost: number }
  | { t: 'gauge'; key: string; value: number }               // e.g. bestCost, temperature
  | { t: 'message'; level: 'info' | 'warn'; text: string };

/* ---------- Result and trace ---------- */

export interface AlgoResult {
  summary: string;                                         // "a → d, cost 4"
  path?: { nodes: NodeId[]; edges: EdgeId[]; cost: number };
  tree?: { edges: EdgeId[]; cost: number };                // MST or shortest-path tree
  tour?: { nodes: NodeId[]; cost: number };
  distances?: Record<NodeId, number>;
  negativeCycle?: { nodes: NodeId[]; edges: EdgeId[] };
}

export interface Keyframe {
  index: number;
  state: VisualState;
}

export interface Trace {
  algorithmId: string;
  params: Record<string, unknown>;
  seed: number;
  graphHash: string;            // canonical hash of the graph the trace was recorded on
  steps: Step[];                // at most maxSteps
  totalSteps: number;           // steps the algorithm actually produced
  truncated: boolean;           // totalSteps > steps.length
  result: AlgoResult;
  meta: Record<string, string | number>;   // e.g. { tspInstance: 'metric-closure' }, { astarScale: 1 }
  keyframes: Keyframe[];
}

/* ---------- Visual state, reducer, player ---------- */

export interface VisualState {
  index: number;                                    // last applied step; -1 = before the first
  line: string | null;                              // highlighted pseudocode key
  nodes: Record<NodeId, { state: NodeVisual; label?: string; parent?: NodeId | null }>;
  edges: Record<EdgeId, EdgeVisual>;
  frontier: { seq: number; item: FrontierItem; key?: number }[];
  phase?: { name: string; index: number; of?: number };
  matrices: Record<string, { rows: string[]; cols: string[]; values: number[][];
                             focus?: { row?: number; col?: number; k?: number } }>;
  unionFind: Record<NodeId, NodeId>;                // parent pointers
  tours: Partial<Record<'current' | 'best' | 'candidate', { nodes: NodeId[]; cost: number }>>;
  path?: { nodes: NodeId[]; edges: EdgeId[]; cost: number };
  negativeCycle?: { nodes: NodeId[]; edges: EdgeId[] };
  stats: Record<string, number>;                    // counters + gauges + engine stats (§5.5)
  log: { index: number; level: 'info' | 'warn'; text: string }[];
}

export declare function initialState(g: GraphView, m: AlgorithmModule): VisualState;
/** Mutates s. Pure with respect to (s, step): same input always gives the same output. */
export declare function apply(s: VisualState, step: Step, index: number): void;

export declare function record(
  m: AlgorithmModule, g: GraphView, params: Record<string, unknown>,
  opts: { seed: number; maxSteps?: number; maxIterations?: number },
): Trace;

/** Return an independent state after applying steps 0 through index, inclusive. */
export declare function stateAt(trace: Trace, index: number): VisualState;

export interface Player {
  readonly trace: Trace;
  readonly index: number;                // -1 … trace.steps.length - 1
  state(): Readonly<VisualState>;
  next(): void;
  prev(): void;                          // = seek(index - 1)
  seek(index: number): void;
  toStart(): void;
  toEnd(): void;
  play(stepsPerSecond: number): void;
  pause(): void;
  subscribe(listener: (s: Readonly<VisualState>) => void): () => void;
}
```

Adding a new event kind means adding it to the union. `apply()` ends in an exhaustive `switch` with
a `never` check, so the compiler points to every place that must handle it.

### 5.3 Event catalogue per planned algorithm

| Algorithm | Frontier | Events used (besides `node`, `node-label`, `edge`, `message`) | Panels |
|---|---|---|---|
| BFS | queue | `push`, `pop`, `parent`, `path` | frontier, log |
| DFS | stack (iterative) | `push`, `pop`, `parent`, `path`; labels show discovery/finish times | frontier, log |
| Dijkstra | priority queue | `push`, `pop` (with `stale`), `relax`, `parent`, `path` | frontier, log |
| A* | priority queue (key = f) | as Dijkstra; labels show `g`/`h`; `gauge astarScale` | frontier, log |
| Bellman-Ford | — | `phase` (round i of V−1), `relax`, `parent`, `negative-cycle`, `path` | log |
| Floyd-Warshall | — | `matrix-init` (`dist`, `next`), `phase` (k), `matrix-focus`, `matrix-cell`, `negative-cycle`, `path` | matrix, log |
| Prim | priority queue of edges | `push`, `pop` (`stale`), `mst-accept`, `mst-reject` | frontier, log |
| Kruskal | sorted edge list (shown as frontier) | `pop`, `uf-find`, `uf-union`, `mst-accept`, `mst-reject` | frontier, union-find, log |
| TSP brute force | — | `tour` (candidate/best), `gauge bestCost` | tour, log |
| TSP nearest neighbour | — | `edge`, `tour` (current), `gauge` | tour, log |
| TSP 2-opt | — | `two-opt`, `tour` (current/best) | tour, log |
| TSP Held-Karp | — | `dp-cell` (table `heldKarp`), `tour` (best) | matrix (subset × end), tour |
| TSP simulated annealing | — | `anneal`, `tour` (current/best), `gauge temperature` | tour, log |

### 5.4 Pseudocode line mapping

- Each module lists its pseudocode as `PseudoLine[]` with **stable string keys**. Steps refer to
  keys, never to line numbers, so editing the text or inserting a line cannot break the mapping.
- Rule: **one step = one executed pseudocode line**. Lines marked `silent` produce no step when their
  evaluation changes nothing visible (e.g. a `while` condition that is still true, or a stale-entry
  check that passes).
- The pseudocode panel highlights `VisualState.line`. Tests assert that every `Step.line` is a key
  of the module's pseudocode.

### 5.5 Stats

- Counters come from `Step.stats` deltas and are summed by the reducer, so the panel shows correct
  values at **every** step, including after seeking backwards.
- Gauges (best tour cost, temperature, A* scale) come from `gauge` events.
- The reducer maintains engine stats automatically: `steps`, `frontierSize`, `maxFrontier`.
- Common counter keys: `pushes`, `pops`, `staleSkips`, `edgeChecks`, `relaxations`, `settled`,
  `matrixUpdates`, `finds`, `unions`, `toursEvaluated`, `accepted`, `rejected`.
- **Timing**: `measure()` runs the generator with recording off (steps discarded), takes the median
  of 5 runs, and labels it "instrumented time". It includes step creation, so it is useful for
  comparing algorithms in this app, not as a benchmark of the algorithm itself. Durations below
  0.1 ms display as `< 0.1 ms`; a timing failure does not block playback.
- TSP runs show which instance was used (`trace.meta.tspInstance` = `euclidean` or
  `metric-closure`, decision log #5). A* shows `astarScale`.

### 5.6 Determinism and seeded randomness

The same graph, module, params and seed always produce an identical trace.

- Iterate nodes and edges in array order only (`GraphView.out` follows `edges[]` order).
- **Priority queue ties break by (key, insertion sequence)**: the entry pushed first pops first.
  `seq` is a per-run counter and appears in `push`/`pop` events.
- Sorting (Kruskal) uses a comparator ending in the edge's array index. `Array.prototype.sort` is
  stable (ES2019+).
- No `Math.random`, no `Date`, no iteration over hash-ordered structures. `ctx.rng` is the only
  randomness: a seeded mulberry32 in `src/core/engine/rng.ts` (about 10 lines, no dependency). The
  seed is a UI param (default 1), stored in the trace, and shown next to SA results.
- Caveat: `Math.exp` (used by simulated annealing) may differ in the last bit between JS engines,
  so determinism is guaranteed within one engine. Golden-trace tests run in Node only.
- `trace.graphHash` (FNV-1a over the canonical JSON) lets the UI mark a trace stale once the graph
  is edited.

### 5.7 Stepping backwards and seeking

- `apply()` mutates the state in place for speed. The player keeps **keyframes**: deep copies
  (`structuredClone`) of `VisualState` at regular step indices. Accumulated `log` history is omitted
  from keyframes so snapshots do not copy an ever-growing list.
- `seek(i)`: restore the nearest keyframe at or before `i`, then apply steps forward up to `i`.
  `prev()` is `seek(index − 1)`. No inverse events are needed, and modules never have to describe
  how to undo anything. Backward and non-adjacent seeks rebuild reducer log history from message
  events and step notes through the restored index. Sequential forward playback applies one step to
  the current state, so it does not rebuild the log from step 0 on each step. Algorithm modules put
  plain-English notes on meaningful steps; the reducer collects only those notes and message events.
- Keyframe interval `K = max(64, ceil(steps × estimatedStateSize / budget))`, with a budget of about
  64 MB. Small runs get a keyframe every 64 steps; Floyd-Warshall on 40 nodes gets fewer. Seeking
  never applies more than `K` steps.
- Test invariant: for every `i`, `seek(i)` gives exactly the same state as applying steps `0…i`
  from the initial state.

### 5.8 Limits

- `maxSteps` (default 200,000): `record()` stops storing steps after this but keeps running the
  generator, so `result` and `totalSteps` are still correct. The UI shows "trace truncated at
  200,000 of N steps".
- `maxIterations` (default 20,000,000 generator steps): the run is aborted with an error message.
  This guards against runaway runs.
- `requires.maxNodes` is checked before running:

| Module | Limit | Reason |
|---|---|---|
| TSP brute force | ≤ 9 | 8!/2 = 20,160 tours |
| TSP Held-Karp | ≤ 13 | 2^13 × 13² ≈ 1.4M cell updates (traced per subset, not per cell, above 10 nodes) |
| TSP 2-opt | ≤ 300 | O(n²) per pass |
| Floyd-Warshall | none, but full trace only up to ~40 nodes | 40³ = 64,000 cell tests |
| Others | none | trace cap applies |

### 5.9 Worked example: Dijkstra on v1 `home.map`

Graph (undirected, imported from v1 `home.map` + `home.nodes`):

| Edge | e1 | e2 | e3 | e4 | e5 | e6 |
|---|---|---|---|---|---|---|
| Ends, weight | a–b 1 | b–c 3 | c–d 6 | a–d 4 | b–d 9 | a–c 5 |

Adjacency in `edges[]` order: `a: b1 (e1), d4 (e4), c5 (e6)`, `b: a1 (e1), c3 (e2), d9 (e5)`,
`c: b3 (e2), d6 (e3), a5 (e6)`. Source `a`, target `d`.

Pseudocode (keys on the left):

```
init        for each v in V: dist[v] ← ∞; prev[v] ← nil
seed        dist[s] ← 0; PQ.push(s, 0)
loop        while PQ is not empty:                       (silent while true)
pop             (d, u) ← PQ.popMin()
stale           if d > dist[u]: continue                 (silent when not stale)
settle          mark u settled; if u = t: break
for-edge        for each edge (u, v, w) leaving u:
relax-test          if dist[u] + w < dist[v]:
relax-update            dist[v] ← dist[u] + w; prev[v] ← u
push                    PQ.push(v, dist[v])
done        return path from prev, dist[t]
```

First steps of the trace:

| # | line | events | stats Δ |
|---|---|---|---|
| 0 | `init` | `node-label` a, b, c, d = "∞" | — |
| 1 | `seed` | `node-label` a="0"; `push` seq 0 (a, 0); `node` a=frontier | pushes +1 |
| 2 | `pop` | `pop` seq 0 (a, 0); `node` a=current | pops +1 |
| 3 | `settle` | `node` a=settled (a ≠ d) | settled +1 |
| 4 | `for-edge` | `edge` e1=considering | — |
| 5 | `relax-test` | `relax` e1 a→b old ∞ cand 1 improved | edgeChecks +1 |
| 6 | `relax-update` | `node-label` b="1"; `parent` b←a via e1; `edge` e1=tree | relaxations +1 |
| 7 | `push` | `push` seq 1 (b, 1); `node` b=frontier | pushes +1 |
| 8 | `for-edge` | `edge` e4=considering | — |
| 9 | `relax-test` | `relax` e4 a→d old ∞ cand 4 improved | edgeChecks +1 |
| 10 | `relax-update` | `node-label` d="4"; `parent` d←a via e4; `edge` e4=tree | relaxations +1 |
| 11 | `push` | `push` seq 2 (d, 4); `node` d=frontier | pushes +1 |
| 12 | `for-edge` | `edge` e6=considering | — |
| 13 | `relax-test` | `relax` e6 a→c old ∞ cand 5 improved | edgeChecks +1 |
| 14 | `relax-update` | `node-label` c="5"; `parent` c←a via e6; `edge` e6=tree | relaxations +1 |
| 15 | `push` | `push` seq 3 (c, 5); `node` c=frontier | pushes +1 |
| 16 | `pop` | `pop` seq 1 (b, 1); `node` b=current | pops +1 |
| 17 | `settle` | `node` b=settled | settled +1 |
| 18 | `for-edge` | `edge` e1=considering | — |
| 19 | `relax-test` | `relax` e1 b→a old 0 cand 2 not improved; `edge` e1=tree (restored) | edgeChecks +1 |
| 20 | `for-edge` | `edge` e2=considering | — |
| 21 | `relax-test` | `relax` e2 b→c old 5 cand 4 improved | edgeChecks +1 |
| 22 | `relax-update` | `node-label` c="4"; `parent` c←b via e2; `edge` e6=idle; `edge` e2=tree | relaxations +1 |
| 23 | `push` | `push` seq 4 (c, 4) (seq 3 is now stale) | pushes +1 |
| 24 | `for-edge` | `edge` e5=considering | — |
| 25 | `relax-test` | `relax` e5 b→d old 4 cand 10 not improved; `edge` e5=idle | edgeChecks +1 |
| 26 | `pop` | PQ holds (d,4,seq 2), (c,5,seq 3), (c,4,seq 4). Tie on key 4: seq 2 was pushed first → `pop` seq 2 (d, 4); `node` d=current | pops +1 |
| 27 | `settle` | `node` d=settled; u = t → break | settled +1 |
| 28 | `done` | `path` [a, d] via [e4], cost 4; `edge` e4=path | — |

Result: `a → d`, cost 4, 29 steps. Final counters: pushes 5, pops 3, edgeChecks 6, relaxations 4,
settled 3, maxFrontier 3. The stale entry `(c, 5, seq 3)` is never popped because the run stops at
the target. This exact trace becomes a golden test in M3.

---

## 6. (d) Adding an algorithm (checklist; HANDOFF.md expands it in M5)

1. Create `src/algorithms/<id>/index.ts` exporting one `AlgorithmModule`. Import only from
   `src/core` and `src/algorithms/shared`.
2. Write `pseudocode` with stable keys; mark `silent` lines.
3. Declare `requires`, `params`, `defaults`, `stats`, `frontier`, `panels`, and `maxNodes` if the
   algorithm is exponential.
4. Implement `run` as a `function*`: one `yield` per executed non-silent line; iterate through
   `GraphView`; use `ctx.rng` for any randomness; use the shared PQ / union-find; `return` an
   `AlgoResult`.
5. Use existing `VizEvent` kinds. If a new kind is truly needed: add it to the union, handle it in
   `apply()` (the `never` check forces this), in the renderer/panel, and in the §5.3 catalogue.
6. Register the module in `src/algorithms/registry.ts` (the only list the UI reads).
7. Tests in `src/algorithms/<id>/<id>.test.ts`:
   - correct result on known fixtures (v1 samples + hand-made cases), including edge cases
     (unreachable target, zero weights, parallel edges, disconnected graph, single node);
   - cross-check against another module or a brute-force reference on seeded random graphs;
   - every `step.line` is a pseudocode key;
   - recording twice with the same seed gives deep-equal traces;
   - replaying the trace through `apply()` never throws, and the final state agrees with `result`;
   - requirement violations (e.g. negative weight for Dijkstra) are reported before running.
8. Update docs: the §5.3 catalogue row and the HANDOFF algorithm table.
9. `npm test`, `npm run typecheck`, `npm run build` all pass.

---

## 7. (e) Rendering: Canvas vs SVG

| | Canvas 2D | SVG |
|---|---|---|
| 10k+ edges (OSM, M9) | One draw pass, stays smooth | One DOM element per edge; layout and style cost grow quickly |
| Image underlay (M8) | `drawImage` with the same transform | `<image>` works, but zooming a large image is heavier |
| Pan / zoom | `setTransform`, redraw | Transform on a group, but text and stroke scaling need care |
| Hit-testing | Own code (point/segment distance, spatial grid) | Free via DOM events |
| Styling | Code (theme tokens) | CSS |
| Export | PNG (`toBlob`) | Native vector |
| Accessibility | Needs a parallel text description | Elements can carry ARIA |

**Recommendation: Canvas 2D.** The deciding reason is scale: M9 road graphs reach thousands to tens
of thousands of edges, and every playback step restyles many of them. Canvas redraws the whole scene
in one pass, while SVG would mean thousands of DOM elements updated per step. Canvas also handles the
image underlay and pan/zoom uniformly. Hit-testing is the main thing we have to write ourselves, and
it is small. SVG export can be added later as a serializer of the same scene.

Design:

- **Layers** (drawn in order): background (image, or nothing), base edges, edge overlays from
  `VisualState` (considering / tree / path / tour), node circles coloured by `NodeVisual`, labels
  (hidden below a zoom threshold), weight labels, editor overlays (selection, edge being drawn),
  attribution (always drawn when `meta.attribution` is set).
- **Viewport**: world ↔ screen transform (pan, zoom), y down for all coordinate spaces.
  `devicePixelRatio` scaling for sharp lines and text.
- **Redraw on demand**: a dirty flag plus `requestAnimationFrame`. M9 adds viewport culling and a
  cached base layer (offscreen canvas) for large graphs.
- **Hit-testing**: nodes within 12 screen px, edges within 6 screen px (point-to-segment distance).
  Linear scan first; a uniform spatial grid by M9.
- **Theme**: each `NodeVisual`/`EdgeVisual` has a colour **and** a second cue (dash pattern, width,
  or ring) so states stay distinguishable for colour-blind users. Light and dark themes.
- The renderer reads `(GraphView, VisualState | null, Viewport, EditorOverlay)` and nothing else.

---

## 8. (f) UI sketch

Main screen (editor and algorithm view are the same screen; running an algorithm locks editing until
"Back to edit" or until the graph changes):

```
┌──────────────────────────────────────────────────────────────────────────────────────────┐
│ LogicCanvas    [New][Open][Import v1][Save]  graph: campus  (•)undirected ( )directed    │
├──────────────┬───────────────────────────────────────────────────────┬───────────────────┤
│ TOOLS        │                                                       │ ALGORITHM         │
│ [↖] Select   │              (Admin)───3───(Canteen)───4──(Hostel)    │ [Dijkstra      ▾] │
│ [+] Node     │              /   \            /              \        │ source [Gate   ▾] │
│ [╱] Edge     │             4     8──────────/───────┐        6       │ target [Hostel ▾] │
│ [✕] Delete   │            /                /        │         \      │ seed   [1     ]   │
│ [S] Start    │       [Gate]──6──(Library)─5         └──(Playground)  │ [ Run ]           │
│ [E] End      │                                                       ├───────────────────┤
│              │                                                       │ PSEUDOCODE        │
│ SELECTED     │                                                       │   for each v …    │
│ edge e3      │                                                       │   dist[s] ← 0 …   │
│ weight [3 ]  │                                                       │ ▶ (d,u) ← popMin  │
│ label  [  ]  │                                     © attribution     │   if d > dist[u]  │
├──────────────┴───────────────────────────────────────────────────────┤   …               │
│ [|<] [<] [>/||] [>] [>|]   speed [---o--] 4 steps/s    step 12 / 40  ├───────────────────┤
│ [════════════════●═════════════════════════════════════════════════] │ STATS             │
├──────────────────────────────────────────────────────────────────────┤ pops        2     │
│ FRONTIER  PQ: (Library,6) (Canteen,7)    │ LOG  settled Admin (4)    │ pushes      5     │
│           (Playground,12)                │      relax Admin→Canteen  │ relaxations 4     │
│                                          │      7 < ∞ → dist = 7     │ max frontier 3    │
│                                          │                           │ time 0.08 ms      │
└──────────────────────────────────────────┴───────────────────────────┴───────────────────┘
```

Extra panels appear only when the module lists them: **matrix** (Floyd-Warshall, Held-Karp),
**union-find** (Kruskal), **tour** (TSP: current/best cost, instance used).

Compare mode (M7):

```
┌──────────────────────────────────────────┬──────────────────────────────────────────┐
│ [Nearest neighbour ▾]  seed 1            │ [Simulated annealing ▾]  seed 1          │
│                                          │                                          │
│            canvas A                      │            canvas B                      │
│                                          │                                          │
├──────────────────────────────────────────┴──────────────────────────────────────────┤
│ [|<] [<] [>/||] [>] [>|]   sync: (•) by progress ( ) by step ( ) independent        │
├─────────────────────────────────────────────────────────────────────────────────────┤
│ instance: metric closure   │ A: cost 412, 38 steps      │ B: cost 371, 20000 steps  │
└─────────────────────────────────────────────────────────────────────────────────────┘
```

Editor interactions (M2): click empty space to add a node; drag a node to move it; drag from one
node to another to add an edge (weight defaults to rounded length, edit in the side panel);
Delete/Backspace removes the selection (a node takes its incident edges with it); S / E set
start / end; mouse wheel zooms, dragging empty space pans.

---

## 9. (g) Testing approach and dependencies

### 9.1 Testing approach

- **Unit tests (Vitest, Node environment)**, from M2:
  - graph ops (remove node removes incident edges; ids never reused within a session);
  - JSON round-trip (save → load → save is byte-identical) and validator error cases.
- **Importer tests (M3)**: every row of the §4.7 table, against the copied v1 fixtures plus
  hand-made malformed files (CRLF, no final newline, blank lines, `5.5`, negative, missing coords).
- **Engine tests (M3–M4)**:
  - `record()` caps and truncation;
  - reducer exhaustiveness;
  - `seek(i)` equals replay `0…i` for every `i` on several traces;
  - keyframe interval behaviour.
- **Algorithm tests**: the §6 checklist, plus a **golden trace** for §5.9 (Dijkstra on `home.map`)
  and similar small goldens for each module.
- **Cross-checks on seeded random graphs** (using our own RNG, no property-testing library):
  - Dijkstra = Bellman-Ford = Floyd-Warshall distances on non-negative graphs;
  - A* = Dijkstra path cost;
  - Prim = Kruskal total weight;
  - brute-force TSP = Held-Karp;
  - heuristics ≥ optimum.
- **Architecture test**: `src/core` and `src/algorithms` do not import `ui`, `render`, or `research`,
  and compile without the DOM lib (`tsconfig.core.json`).
- **Renderer**: kept thin. The colour/style decision per element is a pure function (unit-tested);
  the actual drawing is checked manually against a short per-milestone checklist.
- **Commands** (from M2): `npm test`, `npm run typecheck`, `npm run build`. No CI yet (no remote).

### 9.2 Dependencies

React is the UI runtime. M5.2b replaces the vanilla shell with React, React Router and Tailwind while
keeping the playback, trace and app-flow logic behind the existing modules. Geist and Geist Mono are
self-hosted with fontsource. Tailwind scans `src/` only.

| Package | Placement | Why |
|---|---|---|
| `react`, `react-dom` | runtime | React UI and browser DOM rendering. |
| `react-router` | runtime | Root route and redirect for unknown paths. |
| `@fontsource-variable/geist`, `@fontsource-variable/geist-mono` | runtime | Self-hosted UI and code fonts. |
| `typescript` | development | Type-checking (`tsc --noEmit`) for app and the DOM-free core config. |
| `vite` | development | Dev server and static production build (the `dist/` folder Cloudflare Pages serves). |
| `vitest` | development | Test runner sharing Vite's TypeScript handling; Node environment. |
| `@vitejs/plugin-react` | development | React JSX and Vite integration. |
| `@types/react`, `@types/react-dom` | development | Type declarations for React and its DOM renderer. |
| `tailwindcss`, `@tailwindcss/vite` | development | Tailwind styles for the React UI, scanning `src/` only. |

Considered and **not** used:

| Package | Decision |
|---|---|
| `@playwright/test` | Possible later option for end-to-end tests of the editor and playback. Not now. |
| Preact, Svelte | Not selected; React is the planned UI framework (decision log #2). |
| d3, SVG libraries | Not needed: we draw on canvas ourselves. |
| zod / JSON-schema libraries | The validator is small and hand-written. |
| seedrandom | mulberry32 is about 10 lines. |
| fast-check | Seeded random graphs with our own RNG are enough. |
| eslint / prettier | Optional later; not part of the agreed set. |
| osmtogeojson / OSM libraries | Decide in M9; converting Overpass JSON is likely small enough to write. |

---

## 10. (h) Milestones mapped onto the design

The milestones are the project owner's plan, unchanged. The right-hand column says which parts of
this design each milestone needs for the first time.

| M | Scope | Design parts first needed |
|---|---|---|
| M2 | Scaffold Vite + TS, graph model, editor (add/move/delete nodes, weighted edges, start/end) | §3 layout and `tsconfig.core.json`; §4.1–4.5 graph types, ops, `GraphView`; **§4.6 JSON save/load + validator** (so drawn graphs persist); §7 canvas renderer, viewport, linear hit-testing; §8 editor part; `typescript`, `vite`, `vitest` installed; MIT `LICENSE` |
| M3 | Step engine + BFS, DFS, Dijkstra with unit tests | §5.2 types, `record()`, reducer, caps, `rng.ts`, `registry.ts`, `requirements.ts`; §6 checklist used for real; **§4.7 v1 importer, with v1 `data/*.map` and `*.nodes` copied into `tests/fixtures/v1/` and `public/samples/`**; §5.9 golden trace |
| M4 | Playback, pseudocode highlighting, stats panel | §5.7 player + keyframes + backwards seek; §5.4 highlighting; §5.5 stats panel and `measure()`; overlay layers of §7; frontier and log panels |
| M5 | `docs/HANDOFF.md`, README with GIF, deploy to Cloudflare Pages | §6 expanded into HANDOFF; static `dist/` build; deploy notes (build command `npm run build`, output `dist`) |
| M6 | One algorithm per session: A*, Bellman-Ford, Floyd-Warshall, Prim, Kruskal | A*: heuristic scale rule (§10.1); Bellman-Ford: `phase`, `negative-cycle`; Floyd-Warshall: matrix events + **matrix panel**; Prim: edge frontier items; Kruskal: union-find events + panel |
| M7 | TSP suite + compare mode | `shared/tsp-instance.ts` (Euclidean / metric closure, shown in UI); `tour`, `two-opt`, `anneal`, `dp-cell` events; seeded SA; `maxNodes`; compare view with synced players |
| M8 | Map image upload + scale calibration | `coordSpace: image`; background layer; calibration math in `src/io/image/` (no image processing) |
| M9 | OSM roads | `coordSpace: geo` + projection; directed import (two-way = two edges, one-way = one edge); attribution required and drawn; spatial-grid hit-testing; culling and cached base layer |
| M10 | Road detection research | `research/` only, outside `src/`; results enter the app as graph JSON (`meta.source: 'research'`) |

### 10.1 A* heuristic scale (M6)

`h(v) = s · len(v, target)`, where `len` is Euclidean distance between `pos` values (on geo graphs,
haversine between `geo` values, in metres) and

```
s = min over edges e with len(e) > 0 of  weight(e) / len(e)
```

This makes `h` consistent: for every edge `(u, v)`,
`h(u) − h(v) ≤ s · len(u, v) ≤ weight(u, v)` (triangle inequality, then the definition of `s`).
So A* returns the same optimal cost as Dijkstra.

| Case | Behaviour |
|---|---|
| Edge with `len = 0` (coincident nodes), any weight | Left out of the minimum. `h` is equal at both ends, so `h(u) − h(v) = 0 ≤ weight`: still consistent. |
| Edge with `weight = 0` and `len > 0` | Forces `s = 0`, so `h ≡ 0`. A* runs exactly like Dijkstra; the UI shows "heuristic disabled: zero-weight edge between distinct points". |
| No edge has `len > 0` (all coincident, or no edges) | `s = 0`, same notice. |
| Negative weight anywhere | Rejected by `requires.weights = 'non-negative'` before running. |
| Normal case | `s` shown in the stats panel (`astarScale`) and stored in `trace.meta`. |

On graphs drawn in the editor, default weights are rounded lengths, so `s` is close to 1. The
computation is O(E), once per run.

### 10.2 TSP instance (M7)

The TSP modules work on a complete instance built from the graph by `shared/tsp-instance.ts`:

- **Euclidean**: distance between node positions (in calibrated units when available). Used when
  the graph has no edges or the user chooses it.
- **Metric closure**: all-pairs shortest-path distances over the graph's edges. A tour leg between
  two nodes is drawn along the underlying shortest path. Unreachable pairs → the run is refused
  with a message.

The choice is a module param, stored in `trace.meta.tspInstance`, and always visible in the tour
panel and compare mode (decision log #5).

### 10.3 Milestones flagged as too big for one session

- **M7 (too big)**: five TSP algorithms + instance builder + compare mode. Suggested split:
  (a) instance builder, brute force, nearest neighbour; (b) 2-opt, Held-Karp, simulated annealing;
  (c) compare mode.
- **M9 (too big)**: Overpass fetch, projection, graph simplification (merging degree-2 nodes),
  attribution, large-graph performance. Suggested split: (a) fetch + import + attribution;
  (b) simplification + performance.
- **M2 (at risk)**: scaffold + model + JSON + full editor in one session. Fallback: if time runs
  out, finish model + JSON + add/move/delete first and leave edge-weight editing and start/end
  polish for the next session.
- **M6 Floyd-Warshall (at risk)**: it introduces the first matrix panel; the panel may need its own
  session.

### 10.4 Risks

| Risk | Mitigation |
|---|---|
| Trace memory (Floyd-Warshall, SA, big Bellman-Ford) | `maxSteps` cap with truncation notice; adaptive keyframes; per-module granularity |
| Exponential TSP freezes the tab | `maxNodes` checked before running; `maxIterations` abort. A Web Worker for `record()` is an option if needed |
| Overpass API rate limits / fair-use policy | Small bounding boxes, cache the result in the saved JSON, clear error messages |
| OSM licence obligations | §11; attribution enforced by the validator and the renderer |
| Canvas text blurry on high-DPI screens | `devicePixelRatio` scaling from M2 |
| A* silently degrading to Dijkstra | Explicit UI notice and visible `astarScale` |
| Cross-browser floating-point differences | Golden tests in Node only; determinism promised per engine |
| Scope creep from research (M10) | `research/` is outside `src/`; only JSON crosses the boundary |

### 10.5 Out of scope

- Backend, accounts, cloud storage, sharing links with server state.
- Live traffic, turn restrictions, routing profiles, real navigation.
- Map tiles as a background in M9 unless decided then (see open questions).
- Road detection inside `src/` (M10 stays in `research/`).
- Exporting back to v1 `.map`/`.nodes`.
- Mobile apps; the web app should still work on a tablet-sized screen.

---

## 11. Data sources, attribution, licence

- **Project code**: MIT licence (`LICENSE` added in M2).
- **v1 samples**: the project owner's own data, copied in M3, under the same licence.
- **Fonts**: v1's bundled `arial.ttf` is not copied. The UI uses the system font stack.
- **OpenStreetMap (M9)**: data © OpenStreetMap contributors, available under the Open Database
  Licence (ODbL 1.0).
  - Any view showing OSM-derived data draws "© OpenStreetMap contributors" with a link to
    `https://www.openstreetmap.org/copyright`.
  - `meta.attribution` is required by the JSON validator for `source: 'osm'` and always written on
    export.
  - Exported OSM-derived graphs are derived databases; the export dialog notes that ODbL
    share-alike terms apply if they are published.
- **Images (M8)**: images are read locally through the file picker and never uploaded anywhere
  (there is no backend). Users are responsible for the rights to images they load.

---

## 12. Decision log and open questions

### 12.1 Decisions

| # | Decision | Source |
|---|---|---|
| 1 | Milestones M2–M10 are used exactly as planned by the project owner; deploy stays at M5. | Owner |
| 2 | React + TypeScript + Tailwind on Vite for the UI; M5.2a prepared the boundary and M5.2b replaced the vanilla shell. | Owner |
| 3 | v1 import keeps parallel edges and zero weights exactly as v1 accepted them, with an import warning. | Owner |
| 4 | One `directed` flag per graph is enough for now. OSM: two-way road = two directed edges, one-way = one. | Owner |
| 5 | TSP uses Euclidean or metric-closure instances; the UI shows which one a run used. | Owner |
| 6 | v1 `data/*.map` and `*.nodes` are copied into v2 as samples and test fixtures in M3 (the importer milestone). v1 stays untouched. | Owner |
| 7 | MIT licence; npm as the package manager. | Owner |
| 8 | Runtime dependencies: `react`, `react-dom`. Development dependencies: TypeScript, Vite, Vitest, React Vite plugin and types, Tailwind CSS and its Vite plugin. | Owner |
| 9 | Engine contract is a precomputed trace; modules are authored as generators. | §5.1 |
| 10 | Steps are deltas applied by one reducer; backwards seeking via keyframes + forward replay. | §5.7 |
| 11 | One step per executed pseudocode line; lines have stable string keys; `silent` lines emit nothing. | §5.4 |
| 12 | Determinism: array order, PQ ties by insertion sequence, seeded mulberry32 only. | §5.6 |
| 13 | Canvas 2D rendering. | §7 |
| 14 | A* scale `s = min(w/len)` over edges with `len > 0`; `s = 0` → behaves as Dijkstra with a notice. | §10.1 |
| 15 | JSON save/load lands in M2; the v1 importer lands in M3. | §10 |
| 16 | Core and algorithms are DOM-free, enforced by a separate tsconfig and an architecture test. | §3 |
| 17 | New edge weight defaults to the rounded Euclidean length (keeps the A* scale near 1). | Owner |
| 18 | Undo/redo comes after M4, not in M2. | Owner |
| 19 | `maxSteps` default is 200,000. | Owner |
| 20 | M8: saved JSON stores the image name and size, not the image; the user re-selects it on load. | Owner |
| 21 | M9: roads only first; map tiles maybe later. | Owner |
| 22 | M5.2b uses React Router at `/`, self-hosted Geist fonts, the existing Canvas renderer, and no new test dependencies. | Owner |

### 12.2 Open questions

None.
