import { defaultTrace, profiles, type TraceSettings } from "./types";

// Use only high-confidence dark-on-light artwork for single ink. Preserve
// colored accents, gray shading, white-on-black and light ink on transparency.
export function automatic(image: ImageData): TraceSettings {
  const { data, width, height } = image;
  const step = Math.max(1, Math.floor(Math.sqrt((width * height) / 150000)));
  let dark = 0,
    light = 0,
    mid = 0,
    clear = 0,
    border = 0,
    lightBorder = 0,
    total = 0;
  let sumDark = 0,
    sumLight = 0;
  for (let y = 0; y < height; y += step)
    for (let x = 0; x < width; x += step) {
      const i = (y * width + x) * 4;
      const a = data[i + 3],
        r = data[i],
        g = data[i + 1],
        b = data[i + 2];
      const edge =
        x === 0 || y === 0 || x + step >= width || y + step >= height;
      if (edge) border++;
      total++;
      if (a < 32) {
        clear++;
        if (edge) lightBorder++;
        continue;
      }
      const l = (r * 54 + g * 183 + b * 19) / 256;
      const chroma = Math.max(r, g, b) - Math.min(r, g, b);
      if (a > 100 && chroma > 35) return defaultTrace;
      if (l < 85) {
        dark++;
        sumDark += l;
      } else if (l > 210) {
        light++;
        sumLight += l;
        if (edge) lightBorder++;
      } else mid++;
    }
  if (
    dark < 8 ||
    light + clear < total * 0.08 ||
    lightBorder < border * 0.62 ||
    mid > Math.min(total * 0.18, dark * 0.65) ||
    (clear > total * 0.05 && light > dark * 0.02)
  )
    return defaultTrace;
  const threshold = Math.round(
    (sumDark / dark + (light ? sumLight / light : 255)) / 2,
  );
  return {
    ...defaultTrace,
    ...profiles.ink,
    threshold,
    speckle: width * height < 100000 ? 0 : 1,
  };
}
