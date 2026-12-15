export type Point = { X: number; Y: number };
export type Gradient = {
  kind: "linear" | "radial";
  // User space coordinates. x1,y1,x2,y2 or cx,cy,r
  coords: number[];
  stops: string[];
};
export type Shape = {
  gradient?: Gradient;
  d: string;
  color: string;
  role?: "registration" | "weed";
};
export type VectorDoc = { width: number; height: number; paths: Shape[] };
export type TraceSettings = {
  engine: "ink" | "auto" | "vtracer" | "imagetracer";
  mode: "color" | "mono" | "gray";
  colors: number;
  threshold: number;
  speckle: number;
  smooth: number;
  detail: number;
  curves: boolean;
  hierarchy: "stacked" | "cutout";
  removeBg: boolean;
  bg: string;
  bgTolerance: number;
  preview: boolean;
};
export type CutSettings = {
  width: number;
  mirror: boolean;
  rotation: number;
  sheetW: number;
  sheetH: number;
  margin: number;
  gap: number;
  copies: number;
  offset: number;
  tolerance: number;
  minArea: number;
  weed: boolean;
  registration: boolean;
  union: boolean;
  independent: boolean;
  preserveCurves: boolean;
};
export type Diagnostic = {
  code: string;
  count: number;
  severity: "warning" | "error";
};
export type CutResult = {
  doc: VectorDoc;
  diagnostics: Diagnostic[];
  placed: number;
  capacity: number;
  designW: number;
  designH: number;
  positions: { x: number; y: number }[];
};
export const defaultTrace: TraceSettings = {
  engine: "auto",
  mode: "color",
  colors: 8,
  threshold: 128,
  speckle: 2,
  smooth: 0,
  detail: 1,
  curves: true,
  hierarchy: "cutout",
  removeBg: false,
  bg: "#ffffff",
  bgTolerance: 20,
  preview: false,
};
export const defaultCut: CutSettings = {
  width: 100,
  mirror: true,
  rotation: 0,
  sheetW: 305,
  sheetH: 305,
  margin: 10,
  gap: 8,
  copies: 1,
  offset: 0,
  tolerance: 0.1,
  minArea: 0.2,
  weed: false,
  registration: false,
  union: false,
  independent: false,
  preserveCurves: true,
};
export const profiles: Record<string, Partial<TraceSettings>> = {
  auto: { colors: 8, mode: "color" },
  ink: { engine: "ink", mode: "mono", smooth: 1, detail: 0.75, speckle: 3 },
  logo: { colors: 6, speckle: 2, detail: 1 },
  illustration: { colors: 16, detail: 1 },
  line: { mode: "mono", speckle: 1, detail: 0.5 },
  silhouette: { mode: "mono", speckle: 3 },
  photo: { colors: 32, smooth: 1, speckle: 4 },
  bw: { mode: "mono", threshold: 128 },
  htv: { colors: 4, speckle: 4, hierarchy: "cutout" },
  vinyl: { colors: 6, speckle: 3, hierarchy: "cutout" },
  laser: { mode: "gray", colors: 8 },
  cnc: { mode: "mono", curves: false, speckle: 4 },
};
