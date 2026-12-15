import type { Gradient, TraceSettings, VectorDoc } from "./types";
import { traceLabels } from "./flat";

type Paint = {
  rgb: number[];
  gradient?: Gradient;
  sample: (x: number, y: number) => number[];
};
const hex = (rgb: number[]) =>
  "#" + rgb.map((v) => Math.round(v).toString(16).padStart(2, "0")).join("");
function mix(a: number[], b: number[], t: number) {
  return a.map((v, c) => v + (b[c] - v) * t);
}

// Infer a common direction (linear) or the intersection of gradient lines
// (radial) by accumulating the RGB structure tensor over interior pixels.
function fit(
  image: ImageData,
  ids: Uint8Array,
  id: number,
  pixels: Uint32Array,
  size: number,
): Paint | undefined {
  const { width: w, height: h, data } = image;
  // A fixed pixel difference is dominated by 8-bit rounding on large
  // logos. Measure across a fraction of each region instead.
  const d = Math.min(32, Math.max(3, Math.round(Math.sqrt(size) / 46)));
  const step = Math.max(1, Math.floor(size / 24000));
  let xx = 0,
    xy = 0,
    yy = 0,
    bx = 0,
    by = 0,
    n = 0;
  const mean = [0, 0, 0],
    squares = [0, 0, 0];
  for (let j = 0; j < size; j += step) {
    const i = pixels[j],
      x = (i % w) + 0.5,
      y = Math.floor(i / w) + 0.5;
    n++;
    for (let c = 0; c < 3; c++) {
      const v = data[4 * i + c];
      mean[c] += v;
      squares[c] += v * v;
    }

    if (
      x < d ||
      x > w - d ||
      y < d ||
      y > h - d ||
      ids[i - d] !== id ||
      ids[i + d] !== id ||
      ids[i - d * w] !== id ||
      ids[i + d * w] !== id
    )
      continue;
    for (let c = 0; c < 3; c++) {
      const k = i * 4 + c,
        dx = data[k + 4 * d] - data[k - 4 * d],
        dy = data[k + 4 * d * w] - data[k - 4 * d * w];
      xx += dx * dx;
      xy += dx * dy;
      yy += dy * dy;
      bx += dy * dy * x - dx * dy * y;
      by += dx * dx * y - dx * dy * x;
    }
  }
  const rgb = mean.map((v) => Math.round(v / n));
  if (squares.every((v, c) => v / n - (mean[c] / n) ** 2 < 3))
    return { rgb, sample: () => rgb };
  if (n < 80 || xx + yy < n) return;
  const angle = Math.atan2(2 * xy, xx - yy) / 2,
    dx = Math.cos(angle),
    dy = Math.sin(angle);
  const det = xx * yy - xy * xy;
  const cx = (xx * bx + xy * by) / det,
    cy = (xy * bx + yy * by) / det;
  // Dithering can make a linear fill look radial. Validate the predicted
  // colors before accepting either hypothesis.
  const ratio = det / (xx + yy) ** 2;
  if (ratio < 0.15) {
    const linear = model(false);
    if (linear) return linear;
  }
  if (ratio > 0.01) return model(true);
  function model(radial: boolean): Paint | undefined {
    if (radial && !(cx >= -w && cx <= 2 * w && cy >= -h && cy <= 2 * h)) return;
    const project = radial
      ? (x: number, y: number) => Math.hypot(x - cx, y - cy)
      : (x: number, y: number) => dx * x + dy * y;
    let lo = radial ? 0 : Infinity,
      hi = -Infinity;
    for (let j = 0; j < size; j += step) {
      const i = pixels[j],
        p = project((i % w) + 0.5, Math.floor(i / w) + 0.5);
      lo = Math.min(lo, p);
      hi = Math.max(hi, p);
    }
    if (hi - lo < 10) return;
    const intervals = Math.min(48, Math.ceil((hi - lo) / 3));
    const bins = Array.from({ length: intervals + 1 }, () => [0, 0, 0, 0, 0]);
    const position = (x: number, y: number) =>
      Math.min(
        intervals,
        Math.max(0, (intervals * (project(x, y) - lo)) / (hi - lo)),
      );
    for (let j = 0; j < size; j += step) {
      const i = pixels[j],
        t = position((i % w) + 0.5, Math.floor(i / w) + 0.5);
      const bin = bins[Math.round(t)];
      for (let c = 0; c < 3; c++) bin[c] += data[4 * i + c];
      bin[3] += t;
      bin[4]++;
    }
    // Re-sample at uniform offsets, accounting for holes and unequal area.
    const known = bins
      .filter((b) => b[4])
      .map((b) => b.slice(0, 4).map((v) => v / b[4]));
    if (known.length < 5) return;
    const colors = bins.map((_, i) => {
      let k = 0;
      while (k < known.length - 1 && known[k][3] < i) k++;
      const b = known[k],
        a = known[Math.max(0, k - 1)];
      const t = k ? Math.min(1, (i - a[3]) / (b[3] - a[3])) : 0;
      return mix(a, b, t)
        .slice(0, 3)
        .map((v) => Math.round(v));
    });
    const sample = (x: number, y: number) => {
      const t = position(x, y),
        k = Math.min(intervals - 1, Math.floor(t));
      return mix(colors[k], colors[k + 1], t - k);
    };
    // A smooth region need not be a gradient. Reject textures and multi-axis
    // blends if the single paint cannot reproduce their actual pixels.
    let error = 0,
      bad = 0;
    for (let j = 0; j < size; j += step) {
      const i = pixels[j],
        p = sample((i % w) + 0.5, Math.floor(i / w) + 0.5);
      for (let c = 0; c < 3; c++) {
        const e = Math.abs(data[4 * i + c] - p[c]);
        error += e;
        if (e > 16) bad++;
      }
    }
    if (error > n * 9 || bad > n * 0.03) return;
    // Sparse antialiased edges can bias one end of an otherwise solid
    // fill. Require the fitted ramp to explain a visible change in color.
    const solid = colors[Math.floor(colors.length / 2)];
    if (colors.every((p) => p.every((v, c) => Math.abs(v - solid[c]) <= 8)))
      return { rgb: solid, sample: () => solid };
    const coords = radial ? [cx, cy, hi] : [dx * lo, dy * lo, dx * hi, dy * hi];
    return {
      rgb,
      sample,
      gradient: {
        kind: radial ? "radial" : "linear",
        coords,
        stops: colors.map(hex),
      },
    };
  }
}

export function gradients(
  image: ImageData,
  s: TraceSettings,
): VectorDoc | undefined {
  const { width: w, height: h, data } = image;
  const count = w * h;
  if (count > 4194304 || count < 100 || s.hierarchy !== "cutout") return;
  const ids = new Uint8Array(count),
    queue = new Uint32Array(count);
  const paints: Paint[] = [];
  let visible = 0,
    assigned = 0;
  for (let i = 0; i < count; i++) if (data[i * 4 + 3] >= 128) visible++;
  const min = Math.max(12, Math.floor(visible * 0.00025));
  // Flood along smooth transitions, leaving antialias fringes for a second pass.
  const offsets = [-1, 1, -w, w];
  const maxDelta = Math.max(4, Math.min(14, Math.round(3800 / Math.max(w, h))));
  for (let i = 0; i < count; i++) {
    if (ids[i] || data[4 * i + 3] < 128) continue;
    let size = 1;
    const id = paints.length + 1;
    queue[0] = i;
    ids[i] = id;
    for (let j = 0; j < size; j++) {
      const p = queue[j],
        x = p % w;
      for (const offset of offsets) {
        if ((!x && offset === -1) || (x === w - 1 && offset === 1)) continue;
        const q = p + offset;
        if (q < 0 || q >= count || ids[q] || data[q * 4 + 3] < 128) continue;
        let c = 0;
        while (c < 3 && Math.abs(data[p * 4 + c] - data[q * 4 + c]) <= maxDelta)
          c++;
        if (c === 3) {
          queue[size++] = q;
          ids[q] = id;
        }
      }
    }
    if (size < min) {
      for (let j = 0; j < size; j++) ids[queue[j]] = 255;
      if (i + 1 - assigned > count - visible + visible * 0.1) return;
      continue;
    }
    const paint = fit(image, ids, id, queue, size);
    if (!paint || id > 24) return;
    assigned += size;
    paints.push(paint);
  }
  if (
    assigned < visible * (visible < 18000 ? 0.9 : 0.95) ||
    !paints.some((p) => p.gradient)
  )
    return;
  const stride = w + 2,
    labels = new Uint8Array(stride * (h + 2));
  const at = (k: number, x: number, y: number) => paints[k].sample(x, y);
  for (let i = 0; i < count; i++) {
    if (!ids[i]) continue;
    const x = i % w,
      y = Math.floor(i / w);
    let id = ids[i];
    if (id === 255) {
      let best = Infinity;
      for (let yy = Math.max(0, y - 2); yy <= Math.min(h - 1, y + 2); yy++)
        for (let xx = Math.max(0, x - 2); xx <= Math.min(w - 1, x + 2); xx++) {
          const k = ids[yy * w + xx];
          if (!k || k === 255) continue;
          const p = at(k - 1, x + 0.5, y + 0.5);
          const d = p.reduce((v, a, c) => v + (data[4 * i + c] - a) ** 2, 0);
          if (d < best) {
            id = k;
            best = d;
          }
        }
      if (id === 255) return;
    }
    labels[(y + 1) * stride + x + 1] = id;
  }
  // Temporary identifiers keep disconnected regions distinct even if their
  // representative colors match. Only actual paints enter the document.
  const doc = traceLabels(
    image,
    s,
    labels,
    visible,
    paints.map((_, i) => [0, 0, i]),
    at,
  );
  if (!doc) return;
  const used = new Set(
    paints.filter((p) => !p.gradient).map((p) => hex(p.rgb)),
  );
  for (const path of doc.paths) {
    const p = paints[parseInt(path.color.slice(1), 16)];
    path.color = hex(p.rgb);
    if (p.gradient) {
      path.gradient = p.gradient;
      let v = parseInt(path.color.slice(1), 16);
      while (used.has(path.color))
        path.color = "#" + (++v & 0xffffff).toString(16).padStart(6, "0");
      used.add(path.color);
    }
  }
  return doc;
}
