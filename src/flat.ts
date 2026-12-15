// Flat art: recover solid paint from interiors, then fit *one* boundary
// between each adjacent pair. Opposite fills reuse reversed Bézier handles.
import { fitBoundary, type XY, type Segment } from "./fit-boundary";
import type { VectorDoc, TraceSettings } from "./types";

const rgb = (v: number) => [v >> 16, (v >> 8) & 255, v & 255];
const dist = (a: number[], b: number[]) =>
  (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2 + (a[2] - b[2]) ** 2;
function interiors({ data, width: w, height: h }: ImageData, limit: number) {
  const counts = new Map<number, number>();
  const p = new Uint32Array(data.buffer, data.byteOffset, data.length / 4);
  let visible = 0,
    solid = 0;
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      if (data[4 * i + 3] < 128) continue;
      visible++;
      if (data[4 * i + 3] < 250 || !x || !y || x + 1 === w || y + 1 === h)
        continue;
      const v = p[i];
      if (v !== p[i - 1] || v !== p[i + 1] || v !== p[i - w] || v !== p[i + w])
        continue;
      const k = 65536 * data[4 * i] + 256 * data[4 * i + 1] + data[4 * i + 2];
      counts.set(k, (counts.get(k) || 0) + 1);
      if (counts.size > 512) return;
      solid++;
    }
  if (visible < 48 || solid < visible * 0.64) return;
  const paints: number[][] = [];
  for (const [k, count] of [...counts].sort((a, b) => b[1] - a[1])) {
    const c = rgb(k);
    // Keep close pastels only when both have substantial exact interiors.
    const separation = count >= Math.max(12, visible * 0.002) ? 7 : 18;
    if (paints.some((left) => dist(left, c) < separation ** 2)) continue;
    if (count < 2) continue;
    paints.push(c);
    if (paints.length > Math.min(limit, 64)) return;
  }
  if (paints.length) return paints;
}

// Suppress small disconnected islands by area, without eroding thin strokes.
function clean(labels: Uint8Array, stride: number, size: number) {
  if (size <= 1) return;
  const visited = new Uint8Array(labels.length);
  const queue = new Uint32Array(labels.length);
  const offsets = [
    -1,
    1,
    -stride,
    stride,
    -stride - 1,
    -stride + 1,
    stride - 1,
    stride + 1,
  ];
  const counts = new Uint32Array(65);
  for (let start = stride + 1; start < labels.length - stride; start++) {
    const paint = labels[start];
    if (!paint || visited[start]) continue;
    let end = 1;
    queue[0] = start;
    visited[start] = 1;
    counts.fill(0);
    for (let j = 0; j < end; j++) {
      const i = queue[j];
      for (const offset of offsets) {
        const neighbor = i + offset;
        if (labels[neighbor] !== paint) {
          counts[labels[neighbor]]++;
        } else if (!visited[neighbor]) {
          visited[neighbor] = 1;
          queue[end++] = neighbor;
        }
      }
    }
    if (end >= size * size) continue;
    const replacement = counts.indexOf(Math.max(...counts));
    if (!replacement) continue;
    for (let k = 0; k < end; k++) labels[queue[k]] = replacement;
  }
}

export function flat(
  image: ImageData,
  s: TraceSettings,
  recovered?: number[][],
): VectorDoc | undefined {
  const { width: w, height: h, data } = image;
  if (w * h > 4194304) return;
  const palette = recovered ?? interiors(image, s.colors);
  if (!palette?.length || palette.length > 64) return;
  const stride = w + 2;
  const labels = new Uint8Array(stride * (h + 2));
  const shades: number[] = [];
  const interiorError = !recovered && palette.length > 8 ? 5 ** 2 : 30 ** 2;
  let uncertain = 0,
    visible = 0;
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4;
      if (data[i + 3] < 128) continue;
      visible++;
      let best = Infinity,
        idx = 0;
      for (let j = 0; j < palette.length; j++) {
        const [r, g, b] = palette[j];
        const d =
          (data[i] - r) ** 2 + (data[i + 1] - g) ** 2 + (data[i + 2] - b) ** 2;
        if (d < best) {
          best = d;
          idx = j + 1;
        }
      }
      const n = (y + 1) * stride + x + 1;
      if (best > interiorError) {
        uncertain++;
        if (uncertain > 100000) return;
        shades.push(n);
      }
      labels[n] = idx;
    }
  if (uncertain > visible * (recovered ? 0.38 : 0.13)) return;
  // Only mix paints actually present nearby. A gray edge between black
  // and white must not acquire a third paint because it is closer in RGB.
  let outliers = 0;
  const nearby: number[] = [];
  const all = palette.map((_, i) => i);
  for (const n of shades) {
    const x = (n % stride) - 1,
      y = Math.floor(n / stride) - 1,
      i = (y * w + x) * 4;
    nearby.length = 0;
    for (let yy = Math.max(0, y - 2); yy <= Math.min(h - 1, y + 2); yy++)
      for (let xx = Math.max(0, x - 2); xx <= Math.min(w - 1, x + 2); xx++) {
        const k = labels[(yy + 1) * stride + xx + 1] - 1;
        if (k < 0) continue;
        const a = palette[k],
          u = (yy * w + xx) * 4;
        if (
          (data[u] - a[0]) ** 2 +
            (data[u + 1] - a[1]) ** 2 +
            (data[u + 2] - a[2]) ** 2 <
          interiorError
        ) {
          if (!nearby.includes(k)) nearby.push(k);
        }
      }
    // Prefer adjacent paints. Bound the pair search on tiny isolated
    // features even with a full 64-swatch palette.
    const pixel = [data[i], data[i + 1], data[i + 2]];
    const options =
      nearby.length >= 2
        ? nearby
        : all.length <= 12
          ? all
          : all
              .slice()
              .sort((a, b) => {
                return dist(pixel, palette[a]) - dist(pixel, palette[b]);
              })
              .slice(0, 8);
    let best = Infinity;
    for (let m = 0; m < options.length; m++)
      for (let l = 0; l < m; l++) {
        const j = options[m],
          k = options[l];
        const a = palette[j],
          b = palette[k];
        let dot = 0,
          error = 0;
        for (let c = 0; c < 3; c++) dot += (data[i + c] - a[c]) * (b[c] - a[c]);
        const t = Math.max(0, Math.min(1, dot / dist(a, b)));
        for (let c = 0; c < 3; c++)
          error += (data[i + c] - a[c] - t * (b[c] - a[c])) ** 2;
        if (error < best) {
          best = error;
          labels[n] = (t < 0.5 ? j : k) + 1;
        }
      }
    if (
      best > 60 ** 2 &&
      ++outliers > Math.max(8, visible * (recovered ? 0.014 : 0.0003))
    )
      return;
  }
  return traceLabels(image, s, labels, visible, palette);
}

// Labels have a one-pixel transparent frame. Index zero is transparent.
export function traceLabels(
  image: ImageData,
  s: TraceSettings,
  labels: Uint8Array,
  visible: number,
  palette: number[][],
  paintAt?: (index: number, x: number, y: number) => number[],
): VectorDoc | undefined {
  const { width: w, height: h, data } = image;
  const stride = w + 2;
  clean(labels, stride, s.speckle);
  // If all four opaque corners agree, close shapes that touch the canvas
  // against the surrounding paint so the boundary can be fitted as one loop.
  const bg = labels[stride + 1];
  const frame =
    visible === w * h &&
    bg &&
    [stride + w, h * stride + 1, h * stride + w].every((p) => labels[p] === bg)
      ? bg
      : 0;
  const stacked = s.hierarchy === "stacked";
  if (stacked && !frame) return;
  if (frame) {
    labels.fill(frame, 0, stride);
    labels.fill(frame, (h + 1) * stride);
    for (let y = 1; y <= h; y++)
      labels[y * stride] = labels[y * stride + w + 1] = frame;
  }
  // An edge ID encodes its first sample and its horizontal/vertical axis.
  // A negative ID identifies a multi-paint junction inside a cell.
  const links = palette.map(() => new Map<number, number>());
  const coords = new Map<number, XY>();
  const point = (id: number) => {
    if (coords.has(id)) return;
    const n = id >> 1,
      x = (n % stride) - 1,
      y = Math.floor(n / stride) - 1;
    const dx = 1 - (id % 2),
      dy = id % 2;
    const a = labels[n],
      b = labels[n + dx + stride * dy];

    function coverage(x: number, y: number) {
      if (x < 0 || y < 0 || x >= w || y >= h) return a === frame ? 1 : 0;
      const i = 4 * (x + w * y);
      if (!a || !b) return a ? data[i + 3] / 255 : 1 - data[i + 3] / 255;
      // Project an antialiased pixel onto the two local paint colors.
      const u = paintAt ? paintAt(a - 1, x + 0.5, y + 0.5) : palette[a - 1],
        v = paintAt ? paintAt(b - 1, x + 0.5, y + 0.5) : palette[b - 1];
      if (dist(u, v) < 1) return labels[(y + 1) * stride + x + 1] === a ? 1 : 0;
      let sum = 0;
      for (let c = 0; c < 3; c++) sum += (data[i + c] - v[c]) * (u[c] - v[c]);
      return Math.max(0, Math.min(1, sum / dist(u, v)));
    }
    const offset = Math.max(
      -0.49,
      Math.min(0.49, coverage(x, y) + coverage(x + dx, y + dy) - 1),
    );
    coords.set(id, [
      x + 0.5 + dx * (0.5 + offset),
      y + 0.5 + dy * (0.5 + offset),
    ]);
  };
  for (let y = 0; y <= h; y++)
    for (let x = 0; x <= w; x++) {
      const p = y * stride + x;
      const a = labels[p],
        b = labels[p + 1],
        c = labels[p + 1 + stride],
        d = labels[p + stride];
      if (a === b && a === c && a === d) continue;
      const corners = [a, b, c, d],
        edges = [2 * p, 2 * p + 3, 2 * (p + stride), 2 * p + 1];
      const active = [0, 1, 2, 3].filter(
        (i) => corners[i] !== corners[(i + 1) % 4],
      );
      for (const i of active) point(edges[i]);
      if (coords.size > 160000) return;
      function link(i: number, end: number) {
        const left = corners[i],
          right = corners[(i + 1) % 4];
        if (left) links[left - 1].set(edges[i], end);
        if (right) links[right - 1].set(end, edges[i]);
      }
      if (active.length === 4 && a === c && b === d) {
        // Preserve diagonal connectivity of a thin dark stroke.
        const value = (k: number) =>
          k ? palette![k - 1].reduce((x, y) => x + y) : Infinity;
        if (value(a) < value(b)) {
          link(0, edges[1]);
          link(2, edges[3]);
        } else {
          link(1, edges[2]);
          link(3, edges[0]);
        }
      } else if (active.length === 2) link(active[0], edges[active[1]]);
      else if (active.length === 4 && a === c) {
        link(0, edges[1]);
        link(2, edges[3]);
      } else if (active.length === 4 && b === d) {
        link(1, edges[2]);
        link(3, edges[0]);
      } else {
        if (stacked) return;
        const center = -p - 1;
        coords.set(center, [x, y]);
        for (const i of active) link(i, center);
      }
    }
  const paths: VectorDoc["paths"] = [];
  const shared = new Map<number, Segment[]>();
  const layers: { area: number; color: string; d: string }[] = [];
  for (const [index, next] of links.entries()) {
    let path = index + 1 === frame ? `M0 0H${w}V${h}H0Z` : "";
    const color =
      "#" + palette[index].map((v) => v.toString(16).padStart(2, "0")).join("");
    if (stacked && path) layers.push({ area: w * h, color, d: path });
    // Start at junctions first. All remaining cycles are closed interfaces.
    for (const start of [...next.keys()].sort((a, b) => a - b)) {
      if (!next.has(start)) continue;
      let at = start;
      let first: XY | undefined;
      let commands = "";
      let area = 0;
      do {
        const ids = [at];
        do {
          const to = next.get(at);
          if (to === undefined) return;
          next.delete(at);
          at = to;
          ids.push(at);
        } while (at !== start && at >= 0);
        if (stacked)
          for (let i = 1; i < ids.length; i++) {
            const a = coords.get(ids[i - 1])!,
              b = coords.get(ids[i])!;
            area += (a[0] * b[1] - b[0] * a[1]) / 2;
          }
        const key = ids[0] < 0 ? Math.min(ids[1], ids[ids.length - 2]) : ids[0];
        let segments = shared.get(key);
        if (segments) {
          segments = segments
            .slice()
            .reverse()
            .map((e) => e.slice().reverse());
        } else {
          segments = fitBoundary(
            ids.map((id) => coords.get(id)!),
            s.detail,
            s.curves,
          );
          for (const segment of segments)
            for (const v of segment) {
              v[0] = Math.max(0, Math.min(w, v[0]));
              v[1] = Math.max(0, Math.min(h, v[1]));
            }
          shared.set(key, segments);
        }
        first ??= segments[0][0];
        for (const segment of segments) {
          commands +=
            (segment.length === 2 ? "L" : "C") +
            segment
              .slice(1)
              .flat()
              .map((v) => +v.toFixed(3))
              .join(" ");
        }
      } while (at !== start);
      const d =
        "M" + first.map((v) => +v.toFixed(3)).join(" ") + commands + "Z";
      if (stacked) {
        // Closed, nested boundaries on an opaque background can be painted
        // largest first without transparent seams at anti-aliased joins.
        if (area > 0) layers.push({ area, color, d });
      } else path += d;
    }
    if (path && !stacked) paths.push({ color, d: path });
  }
  if (stacked)
    for (const { color, d } of layers.sort((a, b) => b.area - a.area))
      paths.push({ color, d });
  if (
    paths.length &&
    new Set(paths.map((p) => p.color)).size === palette.length
  )
    return { width: w, height: h, paths };
}
