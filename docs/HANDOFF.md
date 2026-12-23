# Map Navigator handoff

## Architecture

The app is a static TypeScript and Vite application. The browser owns the graph and playback
state. The main pieces are

| Location | Responsibility |
| --- | --- |
| `src/core/graph/` | Graph types, immutable operations, indexed graph view and graph hash. |
| `src/core/engine/` | Algorithm and event types, requirements, recording, reduction, keyframes and seeking. |
| `src/algorithms/` | BFS, DFS, Dijkstra, shared priority queue and the module registry. |
| `src/io/` | JSON validation and serialization, v1 text import and download filename helpers. |
| `src/render/` | Canvas drawing, styles, hit testing and viewport transforms. |
| `src/ui/` | DOM wiring, editor actions, dialogs, file selection and playback scheduling. |
| `tests/fixtures/v1/` | v1 sample files used by tests. Public copies are in `public/samples/`. |

Core and algorithms are checked without DOM types by `tsconfig.core.json`. The main TypeScript
configuration also checks the browser code. Algorithm tests live alongside their modules.

## Adding an algorithm

Use `src/algorithms/dijkstra/index.ts` as the example.

1. Create `src/algorithms/<id>/index.ts` and export an `AlgorithmModule`. Import core types and
   any shared helpers. Dijkstra imports `PriorityQueue` from `src/algorithms/shared/`.
2. Set the unique `id`, name and category. Define pseudocode lines with stable keys. Mark lines
   that do not emit steps as `silent`. Dijkstra uses `relax-test` and `relax-update` to separate
   the comparison from the distance update.
3. Declare `params`, `defaults`, `requires`, `stats`, `frontier` and `panels`. Dijkstra requests
   source and target nodes and non-negative weights. Source and target can default to the graph’s
   start and end markers. Use `maxNodes` for expensive algorithms where appropriate.
4. Implement `run` as a generator. Read adjacency through `GraphView.out()` in edge order and
   yield a `Step` with a pseudocode key and visualization events for each visible action.
   Use `ctx.rng` for randomness. Return an `AlgoResult` with a summary and any path or other result.
   Dijkstra skips stale queue entries and stops when it settles the target.
5. Use existing `VizEvent` kinds where possible. `Step.stats` contains counter deltas, while a
   `gauge` event sets a value. If a new event is necessary, extend the union and the exhaustive
   reducer, then add rendering or panel support as needed and update DESIGN’s event catalogue.
6. Register the module in `src/algorithms/registry.ts` so the picker can see it.
7. Add `<id>.test.ts` beside the module. Test known results, edge cases and requirements, compare
   small seeded cases against a reference, and check stable traces and valid line keys. Replay
   steps with `apply()` and compare with `stateAt()`. See `dijkstra.test.ts` for the golden
   `home.map` trace and reference checks.
8. Update the event catalogue and this guide as appropriate. Run `npm test`,
   `npm run typecheck` and `npm run build`.

## Current limits

- The playback UI passes seed **1** in `src/ui/playback.ts`. The recorder itself accepts a seed.
- The parameter types include number, choice and seed, but the UI builds fields only for
  `kind: 'node'` in `src/ui/panels/playback.ts`.
- `record()` returns `trace.meta` as `{}` in `src/core/engine/recorder.ts`.
- Recording runs synchronously. `record()` drains the generator and builds keyframes before it
  returns, so a large run can block the page.
- BFS increments `visited` when a node finishes. DFS increments it at discovery, including the
  source. See the `finish` step in BFS and `seed` / `discover` in DFS.
- BFS and DFS traverse the reachable component even when a target is supplied. They build the
  requested path after traversal. Dijkstra stops when it settles the target.

## Design and implementation differences

The code is authoritative for the current release. These differences remain open.

- DESIGN §3 and §9.1 refer to `tests/architecture.test.ts`. That file is absent. The DOM-free
  TypeScript configuration now includes both `src/core` and `src/algorithms`, but there is no
  separate import-boundary test.
- DESIGN §9.1 says IDs are never reused within a session. `src/core/graph/ids.ts` derives IDs
  from the current graph. Deleting the highest numeric ID allows it to be reused. The graph-ops
  tests cover this behaviour.
- DESIGN §3 and §5.5 describe `measure.ts` and instrumented timing. The file and timing UI are
  absent.
- DESIGN §5.3 and §8 describe frontier and log panels. Modules declare them and the reducer stores
  frontier and log state, but the current UI has no panels to display them.
- DESIGN §5.6 describes a seed control. Playback uses the fixed seed above. DESIGN §5.2 and
  §5.5 describe algorithm metadata such as A* scale and TSP instance information. The recorder
  currently returns an empty metadata object.
- DESIGN §5.7 describes `structuredClone` for keyframes. The implementation uses `cloneValue()`
  to copy trace data.
- DESIGN §8 describes dragging between nodes to add an edge. The editor uses two clicks with
  **Add edge**. The renderer receives a graph and explicit overlay fields in `RenderInput`
  (DESIGN §7 describes a graph view and editor overlay).
- DESIGN §4.4 describes converting each undirected edge into a pair. The conversion keeps an
  imported self-loop as a single edge. Other edges receive a reverse edge.

The remaining algorithm families, comparison, image calibration, OSM import and research in
DESIGN §10 are planned. Their type definitions do not make them available in the app.

## Cloudflare Pages

For a future deployment, set the production branch to `main`, the build command to
`npm run build` and the output directory to `dist`. Use a Node version supported by the locked
dependencies, such as 24.x. Deployment is a separate, manual decision.
