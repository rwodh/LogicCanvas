# LogicCanvas

> Animated Algorithms, Data Structures, Graphs, Trees, Arrays, and more! ^_^

![LogicCanvas demo](docs/media/demo.gif)

LogicCanvas is a static TypeScript web app for drawing graphs and watching graph algorithms
step by step. It runs in the browser without a backend. **Only graph algorithms work today:** BFS,
DFS and Dijkstra. Tree and array algorithms are planned.

## Features

- BFS, DFS and Dijkstra with pseudocode highlighting, step controls, playback speed and seeking.
- A canvas editor for nodes, weighted edges, direction, labels and start/end markers.
- JSON save and open.
- Import of v1 `.map` files with an optional matching `.nodes` file.

## Setup

Use Node.js 24.x. The locked dependencies also support Node.js 22.12 or later within 22.x,
and 26 or later. Vite and Vitest both need to support the selected version.

```sh
npm ci
npm run dev
```

Open the local address printed by Vite. To check and build the app, run

```sh
npm test
npm run typecheck
npm run build
```

The production build is written to `dist/`. No live deployment is linked here.

## Using the app

1. Choose **Add node** and click the canvas. Choose **Add edge** and click two nodes in sequence.
2. Use **Select / Move** to drag nodes, edit a selected node’s label or an edge’s weight, and set
   start and end markers. The direction controls convert the graph after confirmation when needed.
3. Select BFS, DFS or Dijkstra and choose a source. Dijkstra also requires a target and
   non-negative weights. BFS and DFS can show a path to an optional target.
4. Select **Run** to start playback. Pause, step or seek through the trace, and use
   **Back to edit** to resume editing. Drag empty space to pan and use the wheel to zoom.
5. Use **Save** to download graph JSON and **Open…** to load it later. **Import v1** accepts one
   `.map` file and optionally one `.nodes` file in the same file picker. Without coordinates,
   nodes are placed on a circle. Mismatched names produce a warning before import.

Graphs are kept in the current page until saved. Reloading the page clears the current graph.

## Planned

DESIGN describes additional algorithms such as A*, Bellman-Ford, Floyd-Warshall, Prim, Kruskal
and TSP algorithms, along with comparison, image calibration, OSM import and road-detection
research. These are planned work.

The original [Map Navigator v1](https://github.com/rwodh/map-navigator-cpp) is written in C++.
This project is licensed under [MIT](LICENSE).
