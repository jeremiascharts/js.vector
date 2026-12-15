import fitCurve from "fit-curve";
export type XY = [number, number];
export type Segment = XY[];
const diff = (a: XY, b: XY): XY => [a[0] - b[0], a[1] - b[1]];
const length = (v: XY) => Math.hypot(...v);
const cross = (a: XY, b: XY) => a[0] * b[1] - a[1] * b[0];
const move = (a: XY, b: XY, t: number): XY => [
  a[0] + b[0] * t,
  a[1] + b[1] * t,
];

// Recognize a rounded box (including a circle) only when the whole contour,
// not just a few extrema, agrees with its signed distance function.
function rounded(points: XY[], tol: number): Segment[] | undefined {
  let l = Infinity,
    r = -Infinity,
    t = Infinity,
    b = -Infinity,
    winding = 0;
  for (let i = 1; i < points.length; i++) {
    const [x, y] = points[i];
    l = Math.min(l, x);
    r = Math.max(r, x);
    t = Math.min(t, y);
    b = Math.max(b, y);
    winding += cross(points[i - 1], points[i]);
  }
  const w = (r - l) / 2,
    h = (b - t) / 2;
  if (Math.min(w, h) < 3) return;
  const corners = [Infinity, Infinity, Infinity, Infinity];
  for (const [x, y] of points) {
    const j = (x > l + w ? 1 : 0) + (y > t + h ? 2 : 0);
    corners[j] = Math.min(
      corners[j],
      Math.min(x - l, r - x) + Math.min(y - t, b - y),
    );
  }
  let radius = Math.min(
    w,
    h,
    corners.reduce((a, v) => a + v, 0) / 4 / (2 - Math.SQRT2),
  );
  if (radius < 1.6) radius = 0;
  let sum = 0;
  for (const [x, y] of points) {
    const u = radius - Math.min(x - l, r - x),
      v = radius - Math.min(y - t, b - y);
    const e =
      Math.hypot(Math.max(u, 0), Math.max(v, 0)) +
      Math.min(0, Math.max(u, v)) -
      radius;
    if (Math.abs(e) > Math.min(1.2, tol * 1.3)) return;
    sum += e * e;
  }
  if (Math.sqrt(sum / points.length) > Math.min(0.38, tol * 0.6)) return;
  const a = radius,
    k = a * 0.55228475;
  const segments: Segment[] = [
    [
      [l + a, t],
      [r - a, t],
    ],
    [
      [r - a, t],
      [r - a + k, t],
      [r, t + a - k],
      [r, t + a],
    ],
    [
      [r, t + a],
      [r, b - a],
    ],
    [
      [r, b - a],
      [r, b - a + k],
      [r - a + k, b],
      [r - a, b],
    ],
    [
      [r - a, b],
      [l + a, b],
    ],
    [
      [l + a, b],
      [l + a - k, b],
      [l, b - a + k],
      [l, b - a],
    ],
    [
      [l, b - a],
      [l, t + a],
    ],
    [
      [l, t + a],
      [l, t + a - k],
      [l + a - k, t],
      [l + a, t],
    ],
  ];
  const valid = segments.filter(
    (s) => length(diff(s[0], s[s.length - 1])) > 0.001,
  );
  return winding > 0 ? valid : valid.reverse().map((s) => s.reverse());
}

// Estimate each straight edge from its interior samples, excluding blurred tips.
function line(p: XY[], tol: number) {
  if (p.length < 5) return;
  const trim = p.length >= 12 ? 2 : 1;
  const body = p.slice(trim, -trim);
  const mean: XY = [0, 0];
  for (const [x, y] of body) {
    mean[0] += x / body.length;
    mean[1] += y / body.length;
  }
  let xx = 0,
    xy = 0,
    yy = 0;
  for (const q of body) {
    const [x, y] = diff(q, mean);
    xx += x * x;
    xy += x * y;
    yy += y * y;
  }
  const theta = 0.5 * Math.atan2(2 * xy, xx - yy);
  const dir: XY = [Math.cos(theta), Math.sin(theta)];
  if (
    body.some((v) => Math.abs(cross(dir, diff(v, mean))) > Math.min(0.64, tol))
  )
    return;
  return { mean, dir };
}

export function fitBoundary(
  points: XY[],
  tol: number,
  curves: boolean,
): Segment[] {
  const n = points.length - 1,
    closed = points[0] === points[n];
  if (n < 4 || !curves) return points.slice(1).map((p, i) => [points[i], p]);
  if (closed) {
    const box = rounded(points, tol);
    if (box) return box;
  }
  if (n < 90) tol = Math.min(tol, 0.34);
  const get = (i: number) => points[(i + n) % n];
  const score = (i: number, r: number) => {
    const a = diff(get(i - r), points[i]),
      b = diff(get(i + r), points[i]);
    return 1 + (a[0] * b[0] + a[1] * b[1]) / (length(a) * length(b) || 1);
  };
  const range = Math.min(7, Math.max(2, Math.floor(n / 8)));
  const scores = points
    .slice(0, n)
    .map((_, i) =>
      !closed && (i < 3 || i > n - 3)
        ? 0
        : score(i, Math.min(3, range)) < 0.2
          ? 0
          : score(i, closed ? range : Math.min(range, i, n - i)),
    );
  const cuts: number[] = [];
  for (let i = 0; i < n; i++) {
    if (scores[i] < 0.35) continue;
    let peak = true;
    for (let j = -3; j <= 3; j++) {
      const k = (i + n + j) % n;
      if (scores[k] > scores[i] || (scores[k] === scores[i] && k < i))
        peak = false;
    }
    if (peak) cuts.push(i);
  }
  if (!closed || !cuts.length) cuts.unshift(0);
  cuts.push(closed ? cuts[0] + n : n);
  const spans = cuts
    .slice(1)
    .map((end, i) =>
      Array.from({ length: end - cuts[i] + 1 }, (_, j) =>
        closed ? get(cuts[i] + j) : points[cuts[i] + j],
      ),
    );
  // Split a long straight run before it bends into a curve (letter bowls).
  for (let i = spans.length - 1; i >= 0; i--) {
    const p = spans[i];
    if (p.length < 27 || line(p, tol)) continue;
    const straight = (pts: XY[]) => {
      const model = line(pts.slice(0, 15), 0.28);
      if (!model) return 0;
      let end = 13;
      while (
        end < pts.length - 1 &&
        Math.abs(cross(model.dir, diff(pts[end], model.mean))) < 0.35
      )
        end++;
      return end - 2;
    };
    const a = straight(p),
      b = straight(p.slice().reverse());
    if (a + b + 6 >= p.length) continue;
    const parts = [p.slice(a, p.length - b)];
    if (a) parts.unshift(p.slice(0, a + 1));
    if (b) parts.push(p.slice(-b - 1));
    spans.splice(i, 1, ...parts);
  }
  const lines = spans.map((span) => line(span, tol));
  for (let i = closed ? 0 : 1; i < spans.length; i++) {
    const prev = (i + spans.length - 1) % spans.length;
    const a = lines[prev],
      b = lines[i];
    if (!a || !b) continue;
    const det = cross(a.dir, b.dir);
    if (Math.abs(det) < 0.22) continue;
    const joint = move(a.mean, a.dir, cross(diff(b.mean, a.mean), b.dir) / det);
    if (length(diff(joint, spans[i][0])) > 2.6) continue;
    spans[i][0] = spans[prev][spans[prev].length - 1] = joint;
  }
  const result: Segment[] = [];
  for (const [i, p] of spans.entries()) {
    if (lines[i] && length(diff(p[0], p[p.length - 1])) > 1) {
      result.push([p[0], p[p.length - 1]]);
      continue;
    }
    const smooth = p.map((q, j): XY => {
      if (!j || j === p.length - 1) return q;
      const a = p[j - 1],
        b = p[j + 1];
      return [(a[0] + 2 * q[0] + b[0]) / 4, (a[1] + 2 * q[1] + b[1]) / 4];
    });
    const count = Math.max(
      closed && spans.length === 1 ? 4 : 1,
      Math.ceil((p.length - 1) / 384),
    );
    for (let j = 0; j < count; j++) {
      const part = smooth.slice(
        Math.floor((j * (p.length - 1)) / count),
        Math.floor(((j + 1) * (p.length - 1)) / count) + 1,
      );
      for (const curve of fitCurve(part, Math.min(1.5, tol * 0.7) ** 2)) {
        if (!curve.flat().every(Number.isFinite))
          throw new Error("invalidGeometry");
        result.push(curve);
      }
    }
  }
  return result;
}
