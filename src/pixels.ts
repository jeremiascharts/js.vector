import type { TraceSettings } from "./types";
export function preprocess(image: ImageData, s: TraceSettings) {
  const bg = [1, 3, 5].map((i) => parseInt(s.bg.slice(i, i + 2), 16));
  for (let i = 0; i < image.data.length; i += 4) {
    const p = image.data;
    if (
      s.removeBg &&
      Math.hypot(p[i] - bg[0], p[i + 1] - bg[1], p[i + 2] - bg[2]) <=
        s.bgTolerance * 4.42
    )
      p[i + 3] = 0;
    if (s.mode !== "color") {
      const l = Math.round(
        p[i] * 0.2126 + p[i + 1] * 0.7152 + p[i + 2] * 0.0722,
      );
      p[i] =
        p[i + 1] =
        p[i + 2] =
          s.mode === "mono" ? (l < s.threshold ? 0 : 255) : l;
    }
  }
  return image;
}
