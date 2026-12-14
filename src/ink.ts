import fitCurve from "fit-curve";
import type { TraceSettings, VectorDoc } from "./types";
import { preprocess } from "./pixels";
type XY = [number, number];
const xy = ([x, y]: XY) => [x, y].map((v) => +v.toFixed(3)).join(" ");

function outline(points: XY[], s: TraceSettings) {
  const n = points.length;
  // Smooth along a single boundary so nearby separate shapes cannot bleed together.
  for (let pass = 0; pass < s.smooth; pass++) {
    points = points.map(([x, y], i) => {
      const a = points[(i + n - 1) % n],
        b = points[(i + 1) % n];
      return [(a[0] + 2 * x + b[0]) / 4, (a[1] + 2 * y + b[1]) / 4];
    });
  }
  let d = "M" + xy(points[0]);
  if (!s.curves)
    return (
      d +
      points
        .slice(1)
        .map((p) => "L" + xy(p))
        .join("") +
      "Z"
    );
  // Open the closed loop in short spans to avoid fitting coincident end points.
  const spans = Math.max(4, Math.ceil(n / 256));
  points.push(points[0]);
  for (let i = 0; i < spans; i++) {
    const span = points.slice(
      Math.floor((i * n) / spans),
      Math.floor(((i + 1) * n) / spans) + 1,
    );
    for (const [, a, b, c] of fitCurve(span, s.detail ** 2)) {
      if (![...a, ...b, ...c].every(Number.isFinite)) throw new Error("format");
      d += "C" + xy(a) + " " + xy(b) + " " + xy(c);
    }
  }
  return d + "Z";
}

// Directed marching squares. Keep dark material on the right so that holes
// automatically wind opposite to the outer contour under the nonzero fill rule.
export function ink(image: ImageData, s: TraceSettings): VectorDoc {
  const { width, height, data } = image;
  if (s.removeBg) preprocess(image, { ...s, mode: "color" });
  const stride = width + 2;
  const light = new Uint8Array(stride * (height + 2)).fill(255);
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) {
      const i = (y * width + x) * 4;
      light[(y + 1) * stride + x + 1] = Math.round(
        255 +
          ((data[i] * 0.2126 +
            data[i + 1] * 0.7152 +
            data[i + 2] * 0.0722 -
            255) *
            data[i + 3]) /
            255,
      );
    }
  const threshold = s.threshold - 0.5;
  const next = new Map<number, number>();
  for (let y = 0; y <= height; y++)
    for (let x = 0; x <= width; x++) {
      const p = y * stride + x;
      const a = light[p] < threshold,
        b = light[p + 1] < threshold,
        c = light[p + stride + 1] < threshold,
        d = light[p + stride] < threshold;
      if (a === b && a === c && a === d) continue;
      const edges = [2 * p, 2 * p + 3, 2 * (p + stride), 2 * p + 1];
      const inside = [a, b, c, d];
      for (let j = 0; j < 4; j++) {
        if (!inside[j] || inside[(j + 1) % 4]) continue;
        let k = (j + 3) % 4;
        while (inside[k]) k = (k + 3) % 4;
        next.set(edges[j], edges[k]);
      }
      if (next.size > 500000) throw new Error("inkBudget");
    }
  const loops: string[] = [];
  for (const start of next.keys()) {
    const points: XY[] = [];
    let edge = start;
    do {
      const p = edge >> 1;
      const vertical = edge % 2;
      const f =
        (threshold - light[p]) /
        (light[p + (vertical ? stride : 1)] - light[p]);
      points.push([
        Math.max(0, Math.min(width, (p % stride) - 0.5 + (vertical ? 0 : f))),
        Math.max(
          0,
          Math.min(height, Math.floor(p / stride) - 0.5 + (vertical ? f : 0)),
        ),
      ]);
      const to = next.get(edge);
      if (to === undefined) throw new Error("format");
      next.delete(edge);
      edge = to;
    } while (edge !== start);
    const area =
      points.reduce((sum, [x, y], i) => {
        const [u, v] = points[(i + 1) % points.length];
        return sum + x * v - y * u;
      }, 0) / 2;
    if (Math.abs(area) > Math.max(0.01, s.speckle))
      loops.push(outline(points, s));
  }
  if (!loops.length) throw new Error("empty");
  return { width, height, paths: [{ color: "#000000", d: loops.join("") }] };
}
