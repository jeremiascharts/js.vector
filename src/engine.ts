import { preprocess } from "./pixels";
import ImageTracer from "imagetracerjs";
import init, { trace } from "./vendor/rastertrace_wasm.js";
import wasmUrl from "./vendor/rastertrace_wasm_bg.wasm?url";
import { quantize } from "./vendor/quantize.js";
import {
  medianFilter,
  smoothOutlines,
  despeckleColors,
} from "./vendor/filters.js";
import { rasterPalette, snapFills } from "./vendor/palette.js";
import type { TraceSettings, VectorDoc } from "./types";
import svgpath from "svgpath";
let ready: ReturnType<typeof init> | undefined;
export function parseEngineSvg(
  svg: string,
  width: number,
  height: number,
): VectorDoc {
  const paths = [];
  for (const tag of svg.matchAll(/<path\b[^>]*>/g)) {
    const d = tag[0].match(/\sd="([^"]+)"/)?.[1];
    const fill = tag[0].match(/\sfill="([^"]+)"/)?.[1];
    const opacity = tag[0].match(/opacity="([^"]+)"/)?.[1];
    if (
      !d ||
      !fill ||
      fill === "none" ||
      (opacity !== undefined && Number(opacity) < 0.5)
    )
      continue;
    let color = fill;
    if (/^rgb\(/.test(fill)) {
      const c = fill.match(/\d+/g)!.map(Number);
      color = "#" + c.map((x) => x.toString(16).padStart(2, "0")).join("");
    }
    if (!/^#[0-9a-f]{6}$/i.test(color)) continue;
    const transform = tag[0].match(/\stransform="([^"]+)"/)?.[1];
    const path = svgpath(d);
    if (transform) path.transform(transform);
    paths.push({
      d: path.abs().unshort().unarc().round(4).toString(),
      color: color.toLowerCase(),
    });
  }
  return { width, height, paths };
}
export async function vectorize(
  image: ImageData,
  s: TraceSettings,
  stage: (s: string) => void = () => {},
  detect = false,
) {
  const start = performance.now();
  stage("prepare");
  if (s.engine === "ink" && s.mode === "mono") {
    stage("trace");
    const { ink } = await import("./ink");
    const doc = ink(image, s);
    return { doc, ms: Math.round(performance.now() - start), engine: "Ink" };
  }
  if (s.engine === "auto" && s.mode === "color" && !s.removeBg && !s.smooth) {
    stage("trace");
    const { flat } = await import("./flat");
    // A small mark may only be a pixel thick. Leave component removal opt-in on import.
    const doc = flat(image, detect ? { ...s, speckle: 0 } : s);
    if (doc)
      return { doc, ms: Math.round(performance.now() - start), engine: "Flat" };
  }
  preprocess(image, s);
  for (let i = 3; i < image.data.length; i += 4) {
    const visible = image.data[i] >= 128;
    image.data[i] = visible ? 255 : 0;
    if (!visible) image.data[i - 3] = image.data[i - 2] = image.data[i - 1] = 0;
  }
  if (s.smooth > 0) {
    stage("denoise");
    medianFilter(image, Math.min(2, s.smooth));
  }
  if (s.mode === "mono") {
    for (let i = 0; i < image.data.length; i += 4) {
      if (image.data[i + 3] < 128)
        image.data[i] = image.data[i + 1] = image.data[i + 2] = 255;
      image.data[i + 3] = 255;
    }
  } else {
    stage("quantize");
    quantize(image, s.colors);
    if (s.speckle > 0) despeckleColors(image, s.speckle);
  }
  if (s.smooth > 0) smoothOutlines(image, Math.min(2, s.smooth));
  stage("trace");
  let svg: string;
  const engine = s.engine === "imagetracer" ? "imagetracer" : "vtracer";
  if (engine === "vtracer") {
    ready ??= init({ module_or_path: wasmUrl });
    await ready;
    svg = trace(
      new Uint8Array(image.data.buffer),
      image.width,
      image.height,
      s.curves ? "spline" : "polygon",
      s.hierarchy,
      s.mode === "mono" ? "binary" : "color",
      s.mode === "mono" ? s.speckle : 0,
      8,
      16,
      60,
      Math.max(0.5, s.detail * 4),
      10,
      45,
      3,
    );
    if (s.mode !== "mono") svg = snapFills(svg, rasterPalette(image) ?? []);
  } else {
    svg = ImageTracer.imagedataToSVG(image, {
      numberofcolors: s.mode === "mono" ? 2 : s.colors + 1,
      colorsampling: 0,
      colorquantcycles: 1,
      pal: (rasterPalette(image) ?? [])
        .map((c) => ({
          r: parseInt(c.fill.slice(1, 3), 16),
          g: parseInt(c.fill.slice(3, 5), 16),
          b: parseInt(c.fill.slice(5, 7), 16),
          a: 255,
        }))
        .concat([{ r: 0, g: 0, b: 0, a: 0 }]),
      ltres: s.detail,
      qtres: s.curves ? s.detail : 0,
      pathomit: s.speckle,
      strokewidth: 0,
      roundcoords: 3,
      viewbox: true,
      desc: false,
    });
  }
  let doc = parseEngineSvg(svg, image.width, image.height);
  if (s.mode === "mono")
    doc = { ...doc, paths: doc.paths.filter((p) => p.color !== "#ffffff") };
  if (!doc.paths.length) throw new Error("empty");
  return { doc, ms: Math.round(performance.now() - start), engine };
}
