export type NodeId = string; // opaque, unique within a graph, never shown unless label is empty
export type EdgeId = string;

export interface Vec2 {
  x: number;
  y: number;
}
export interface LatLon {
  lat: number;
  lon: number;
}

export type CoordSpace =
  | { kind: 'canvas' } // world units = CSS px at zoom 1, y down
  | {
      kind: 'image'; // world units = image pixels, y down
      imageName: string;
      width: number;
      height: number;
      unitsPerPixel?: number;
      unitName?: string;
    }
  | {
      kind: 'geo'; // world units = metres east/south of origin (M9)
      projection: 'local-equirectangular';
      origin: LatLon;
    };

export interface Attribution {
  text: string; // e.g. "© OpenStreetMap contributors"
  url: string; // e.g. "https://www.openstreetmap.org/copyright"
  licence: string; // e.g. "ODbL-1.0"
}

export interface GraphNode {
  id: NodeId;
  label: string;
  pos: Vec2; // always set: world units of the coordSpace
  geo?: LatLon; // set for geo graphs; pos is its projection
  tags?: Record<string, string>;
}

export interface GraphEdge {
  id: EdgeId;
  from: NodeId;
  to: NodeId; // undirected graphs: from/to order carries no meaning
  weight: number; // finite; sign rules are per algorithm (requirements)
  tags?: Record<string, string>;
}

export type GraphSource = 'editor' | 'v1-import' | 'image' | 'osm' | 'research';

export interface GraphMeta {
  name: string;
  source: GraphSource;
  attribution?: Attribution; // REQUIRED when source === 'osm'
}

export interface Graph {
  directed: boolean; // one flag per graph; no mixed graphs
  coordSpace: CoordSpace;
  nodes: GraphNode[]; // ORDER IS SIGNIFICANT (determinism)
  edges: GraphEdge[]; // ORDER IS SIGNIFICANT (adjacency order)
  start?: NodeId;
  end?: NodeId;
  meta: GraphMeta;
}
