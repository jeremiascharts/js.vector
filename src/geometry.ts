import ClipperLib from "clipper-lib";
import svgpath from "svgpath";
import type {
  Point,
  VectorDoc,
  Shape,
  CutSettings,
  CutResult,
  Diagnostic,
} from "./types";
export const fmt = (n: number) => String(Number(n.toFixed(4)));
const distance = (a: Point, b: Point) => Math.hypot(a.X - b.X, a.Y - b.Y);
const mid = (a: Point, b: Point): Point => ({
  X: (a.X + b.X) / 2,
  Y: (a.Y + b.Y) / 2,
});
function lineDistance(p: Point, a: Point, b: Point) {
  const dx = b.X - a.X,
    dy = b.Y - a.Y;
  const t = Math.max(
    0,
    Math.min(
      1,
      ((p.X - a.X) * dx + (p.Y - a.Y) * dy) / (dx * dx + dy * dy || 1),
    ),
  );
  return Math.hypot(p.X - a.X - t * dx, p.Y - a.Y - t * dy);
}
export function flatten(
  d: string,
  tolerance = 0.1,
): { points: Point[]; closed: boolean }[] {
  const result: { points: Point[]; closed: boolean }[] = [];
  let current: Point[] = [];
  let p: Point = { X: 0, Y: 0 };
  const add = (q: Point) => {
    if (
      !Number.isFinite(q.X) ||
      !Number.isFinite(q.Y) ||
      Math.abs(q.X) > 1e7 ||
      Math.abs(q.Y) > 1e7
    )
      throw new Error("invalidGeometry");
    current.push(q);
    p = q;
  };
  function cubic(a: Point, b: Point, c: Point, e: Point, depth = 0) {
    if (
      depth >= 16 ||
      Math.max(lineDistance(b, a, e), lineDistance(c, a, e)) <= tolerance
    ) {
      add(e);
      return;
    }
    const ab = mid(a, b),
      bc = mid(b, c),
      ce = mid(c, e),
      abc = mid(ab, bc),
      bce = mid(bc, ce),
      m = mid(abc, bce);
    cubic(a, ab, abc, m, depth + 1);
    cubic(m, bce, ce, e, depth + 1);
  }
  const path = svgpath(d).abs().unshort().unarc();
  if (path.err) throw new Error("invalidGeometry");
  path.iterate((s) => {
    const n = s.slice(1) as number[];
    switch (s[0]) {
      case "M":
        if (current.length) result.push({ points: current, closed: false });
        current = [];
        add({ X: n[0], Y: n[1] });
        break;
      case "L":
        add({ X: n[0], Y: n[1] });
        break;
      case "H":
        add({ X: n[0], Y: p.Y });
        break;
      case "V":
        add({ X: p.X, Y: n[0] });
        break;
      case "C":
        cubic(
          p,
          { X: n[0], Y: n[1] },
          { X: n[2], Y: n[3] },
          { X: n[4], Y: n[5] },
        );
        break;
      case "Q": {
        const a = p,
          b = { X: n[0], Y: n[1] },
          e = { X: n[2], Y: n[3] };
        cubic(
          a,
          { X: a.X + (2 / 3) * (b.X - a.X), Y: a.Y + (2 / 3) * (b.Y - a.Y) },
          { X: e.X + (2 / 3) * (b.X - e.X), Y: e.Y + (2 / 3) * (b.Y - e.Y) },
          e,
        );
        break;
      }
      case "Z":
        if (current.length > 1 && distance(current[0], current.at(-1)!) < 1e-7)
          current.pop();
        result.push({ points: current, closed: true });
        current = [];
        break;
    }
  });
  if (current.length) result.push({ points: current, closed: false });
  return result;
}
export function ringsPath(rings: Point[][]) {
  return rings
    .filter((p) => p.length >= 3)
    .map((p) => "M" + p.map((q) => `${fmt(q.X)} ${fmt(q.Y)}`).join("L") + "Z")
    .join("");
}
export const area = (p: Point[]) => ClipperLib.Clipper.Area(p);
const SCALE = 10000;
const ints = (paths: Point[][]) =>
  paths.map((p) =>
    p.map((q) => ({ X: Math.round(q.X * SCALE), Y: Math.round(q.Y * SCALE) })),
  );
const floats = (paths: Point[][]) =>
  paths.map((p) => p.map((q) => ({ X: q.X / SCALE, Y: q.Y / SCALE })));
export function boolean(
  subject: Point[][],
  clip: Point[][] = [],
  operation: "union" | "difference" | "intersection" = "union",
): Point[][] {
  if (!subject.length) return [];
  const c = new ClipperLib.Clipper();
  c.StrictlySimple = true;
  c.AddPaths(ints(subject), ClipperLib.PolyType.ptSubject, true);
  if (clip.length) c.AddPaths(ints(clip), ClipperLib.PolyType.ptClip, true);
  const out: Point[][] = [];
  const op = {
    union: ClipperLib.ClipType.ctUnion,
    difference: ClipperLib.ClipType.ctDifference,
    intersection: ClipperLib.ClipType.ctIntersection,
  }[operation];
  c.Execute(
    op,
    out,
    ClipperLib.PolyFillType.pftNonZero,
    ClipperLib.PolyFillType.pftNonZero,
  );
  return floats(out);
}
export function offset(rings: Point[][], delta: number, tolerance = 0.1) {
  if (!delta) return rings;
  const o = new ClipperLib.ClipperOffset(2, Math.max(0.001, tolerance) * SCALE);
  o.AddPaths(
    ints(boolean(rings)),
    ClipperLib.JoinType.jtRound,
    ClipperLib.EndType.etClosedPolygon,
  );
  const result: Point[][] = [];
  o.Execute(result, delta * SCALE);
  return floats(result);
}
function canonical(p: Point[]) {
  const v = p.map((q) => `${fmt(q.X)},${fmt(q.Y)}`);
  let i = 0;
  for (let j = 1; j < v.length; j++) if (v[j] < v[i]) i = j;
  const forward = [...v.slice(i), ...v.slice(0, i)].join(";");
  const r = [
    v[i],
    ...v.slice(0, i).reverse(),
    ...v.slice(i + 1).reverse(),
  ].join(";");
  return forward < r ? forward : r;
}
export function selfIntersects(p: Point[]) {
  const cross = (a: Point, b: Point, c: Point) =>
    (b.X - a.X) * (c.Y - a.Y) - (b.Y - a.Y) * (c.X - a.X);
  // ponytail: quadratic check is bounded; larger contours are flagged as unchecked.
  for (let i = 0; i < p.length; i++)
    for (let j = i + 2; j < p.length; j++) {
      if (i === 0 && j === p.length - 1) continue;
      const a = p[i],
        b = p[(i + 1) % p.length],
        c = p[j],
        d = p[(j + 1) % p.length];
      if (
        cross(a, b, c) * cross(a, b, d) < -1e-12 &&
        cross(c, d, a) * cross(c, d, b) < -1e-12
      )
        return true;
    }
  return false;
}
export function diagnose(doc: VectorDoc, minArea = 0.2): Diagnostic[] {
  const counts: Record<string, number> = {};
  const add = (key: string, n = 1) => (counts[key] = (counts[key] || 0) + n);
  const seen = new Set<string>();
  const edges = new Set<string>();
  let nodes = 0;
  for (const path of doc.paths)
    for (const r of flatten(path.d, 0.1)) {
      nodes += r.points.length;
      if (!r.closed) add("open");
      if (r.points.length < 3 || Math.abs(area(r.points)) < 1e-8)
        add("degenerate");
      else if (Math.abs(area(r.points)) < minArea) add("tiny");
      const key = canonical(r.points);
      if (seen.has(key)) add("duplicate");
      seen.add(key);
      if (r.points.length > 1500) add("unchecked");
      else if (selfIntersects(r.points)) add("intersection");
      for (let i = 0; i < r.points.length; i++) {
        const p = r.points[i],
          q = r.points[(i + 1) % r.points.length];
        if (distance(p, q) < 1e-6) add("degenerate");
        if (
          p.X < -0.001 ||
          p.Y < -0.001 ||
          p.X > doc.width + 0.001 ||
          p.Y > doc.height + 0.001
        )
          add("outside");
        const a = `${fmt(p.X)},${fmt(p.Y)}`,
          b = `${fmt(q.X)},${fmt(q.Y)}`,
          edge = a < b ? `${a};${b}` : `${b};${a}`;
        if (edges.has(edge)) add("sharedEdges");
        edges.add(edge);
      }
    }
  if (nodes > 20000) add("nodes", nodes);
  if (
    doc.width <= 0 ||
    doc.height <= 0 ||
    !Number.isFinite(doc.width + doc.height)
  )
    add("dimensions");
  return Object.entries(counts).map(([code, count]) => ({
    code,
    count,
    severity: [
      "open",
      "degenerate",
      "outside",
      "dimensions",
      "intersection",
    ].includes(code)
      ? "error"
      : "warning",
  }));
}
export function prepareCut(
  source: VectorDoc,
  s: CutSettings,
  silhouette = false,
): CutResult {
  if (
    [s.width, s.sheetW, s.sheetH, s.tolerance].some(
      (v) => !Number.isFinite(v) || v <= 0,
    ) ||
    !Number.isFinite(s.offset) ||
    s.copies < 1 ||
    s.copies > 500 ||
    s.margin < 0 ||
    s.gap < 0
  )
    throw new Error("dimensions");
  const scale = s.width / source.width,
    h = source.height * scale,
    angle = (s.rotation * Math.PI) / 180;
  const designW =
    Math.abs(s.width * Math.cos(angle)) + Math.abs(h * Math.sin(angle));
  const designH =
    Math.abs(s.width * Math.sin(angle)) + Math.abs(h * Math.cos(angle));
  const paths = source.paths.map((p) => {
    const path = svgpath(p.d).scale(scale);
    if (s.mirror)
      path
        .translate(-s.width / 2, 0)
        .scale(-1, 1)
        .translate(s.width / 2, 0);
    path
      .translate(-s.width / 2, -h / 2)
      .rotate(s.rotation)
      .translate(designW / 2, designH / 2);
    return { ...p, d: path.round(5).toString() };
  });
  const groups: { color: string; rings: Point[][]; curves?: string }[] = [];
  const seen = new Set<string>();
  let removed = 0;
  for (const p of paths) {
    const raw = flatten(p.d, s.tolerance);
    const removedBefore = removed;
    let rings = raw.map((r) =>
      r.points.filter((v, i, a) => i === 0 || distance(v, a[i - 1]) > 1e-6),
    );
    // Boolean normalization closes contours, resolves crossings and preserves hole winding.
    rings = boolean(rings.filter((r) => r.length >= 3));
    rings = rings.filter((r) => {
      const key = p.color + canonical(r);
      if (seen.has(key) || Math.abs(area(r)) < s.minArea) {
        removed++;
        return false;
      }
      seen.add(key);
      return true;
    });
    const keep =
      s.preserveCurves &&
      !s.union &&
      !s.independent &&
      !silhouette &&
      !s.offset &&
      removed === removedBefore &&
      rings.length === raw.length &&
      raw.every(
        (r) =>
          r.closed &&
          r.points.length >= 3 &&
          r.points.length <= 1500 &&
          !selfIntersects(r.points) &&
          Math.abs(area(r.points)) >= s.minArea,
      );
    if (!keep)
      rings = floats(
        ClipperLib.Clipper.CleanPolygons(ints(rings), s.tolerance * SCALE),
      );
    groups.push({ color: p.color, rings, curves: keep ? p.d : undefined });
  }
  let processed = groups;
  if (s.union || silhouette) {
    const colors = silhouette
      ? ["#202225"]
      : [...new Set(groups.map((g) => g.color))];
    processed = colors.map((color) => ({
      color,
      rings: boolean(
        groups
          .filter((g) => silhouette || g.color === color)
          .flatMap((g) => g.rings),
      ),
    }));
  }
  if (silhouette)
    processed = processed.map((g) => ({
      ...g,
      rings: g.rings.filter((r) => area(r) > 0),
    }));
  if (s.independent && !silhouette) {
    let above: Point[][] = [];
    processed = [...processed]
      .reverse()
      .map((g) => {
        const rings = boolean(g.rings, above, "difference");
        above = boolean([...above, ...g.rings]);
        return { ...g, rings };
      })
      .reverse();
  }
  processed = processed.map((g) => ({
    ...g,
    rings: offset(g.rings, s.offset, s.tolerance),
  }));
  const extra = Math.max(0, s.offset) + (s.weed ? 3 : 0);
  const cellW = designW + 2 * extra,
    cellH = designH + 2 * extra;
  const reg = s.registration ? 5 : 0;
  const margin = s.margin + reg;
  const cols = Math.max(
    0,
    Math.floor((s.sheetW - 2 * margin + s.gap) / (cellW + s.gap)),
  );
  const rows = Math.max(
    0,
    Math.floor((s.sheetH - 2 * margin + s.gap) / (cellH + s.gap)),
  );
  const capacity = cols * rows;
  const placed = Math.min(s.copies, capacity);
  const result: Shape[] = [];
  const positions: { x: number; y: number }[] = [];
  for (let i = 0; i < placed; i++) {
    const x = margin + (i % cols) * (cellW + s.gap) + extra,
      y = margin + Math.floor(i / cols) * (cellH + s.gap) + extra;
    positions.push({ x, y });
    for (const p of processed) {
      const d = p.curves
        ? svgpath(p.curves).translate(x, y).round(4).toString()
        : ringsPath(
            p.rings.map((r) => r.map((v) => ({ X: v.X + x, Y: v.Y + y }))),
          );
      if (d) result.push({ d, color: p.color });
    }
    if (s.weed)
      result.push({
        d: `M${fmt(x - extra)} ${fmt(y - extra)}h${fmt(cellW)}v${fmt(cellH)}h${fmt(-cellW)}Z`,
        color: "#111111",
        role: "weed",
      });
  }
  if (s.registration && placed) {
    for (const x of [s.margin + 1.5, s.sheetW - s.margin - 1.5])
      for (const y of [s.margin + 1.5, s.sheetH - s.margin - 1.5])
        result.push({
          color: "#111111",
          role: "registration",
          d: `M${fmt(x - 1.5)} ${fmt(y - 1.5)}h3v3h-3Z`,
        });
  }
  const doc = { width: s.sheetW, height: s.sheetH, paths: result };
  const diagnostics = diagnose(doc, s.minArea);
  if (removed)
    diagnostics.push({ code: "removed", count: removed, severity: "warning" });
  if (placed < s.copies)
    diagnostics.push({
      code: "capacity",
      count: s.copies - placed,
      severity: "error",
    });
  if (!result.some((p) => !p.role))
    diagnostics.push({ code: "empty", count: 1, severity: "error" });
  if (processed.length > 32 && new Set(processed.map((p) => p.color)).size > 1)
    diagnostics.push({
      code: "overlapUnchecked",
      count: processed.length,
      severity: "warning",
    });
  if (processed.length > 1 && processed.length <= 32) {
    let overlap = 0;
    for (let i = 0; i < processed.length; i++)
      for (let j = i + 1; j < processed.length; j++)
        if (
          processed[i].color !== processed[j].color &&
          boolean(processed[i].rings, processed[j].rings, "intersection").some(
            (r) => Math.abs(area(r)) > 0.1,
          )
        )
          overlap++;
    if (overlap)
      diagnostics.push({
        code: "overlap",
        count: overlap,
        severity: "warning",
      });
  }
  return { doc, diagnostics, placed, capacity, designW, designH, positions };
}
export function pathNodes(d: string) {
  const nodes: Point[] = [];
  let x = 0,
    y = 0;
  svgpath(d)
    .abs()
    .unshort()
    .unarc()
    .iterate((segment) => {
      const n = segment.slice(1) as number[];
      switch (segment[0]) {
        case "M":
        case "L":
          x = n[0];
          y = n[1];
          break;
        case "C":
          x = n[4];
          y = n[5];
          break;
        case "Q":
          x = n[2];
          y = n[3];
          break;
        case "H":
          x = n[0];
          break;
        case "V":
          y = n[0];
          break;
        default:
          return;
      }
      nodes.push({ X: x, Y: y });
    });
  return nodes;
}
export function metrics(doc: VectorDoc) {
  return {
    paths: doc.paths.length,
    nodes: doc.paths.reduce((n, p) => n + pathNodes(p.d).length, 0),
    colors: new Set(doc.paths.map((p) => p.color)).size,
  };
}
