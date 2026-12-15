import type { VectorDoc, CutResult, CutSettings } from "./types";
import { flatten, fmt } from "./geometry";
import svgpath from "svgpath";
export function physicalDoc(doc: VectorDoc, width: number): VectorDoc {
  const scale = width / doc.width;
  return {
    width,
    height: doc.height * scale,
    paths: doc.paths.map((p) => ({
      ...p,
      ...(p.gradient
        ? {
            gradient: {
              ...p.gradient,
              coords: p.gradient.coords.map((v) => v * scale),
            },
          }
        : {}),
      d: svgpath(p.d).scale(scale).round(4).toString(),
    })),
  };
}
export function svgDocument(doc: VectorDoc, outline = false, mirrored = false) {
  const defs = outline
    ? ""
    : doc.paths
        .map(({ gradient: g, color }, i) => {
          if (!g) return "";
          const [a, b, c, d] = g.coords.map(fmt);
          const position =
            g.kind === "linear"
              ? `x1="${a}" y1="${b}" x2="${c}" y2="${d}"`
              : `cx="${a}" cy="${b}" r="${c}"`;
          const stops = g.stops
            .map(
              (v, j) =>
                `<stop offset="${j / (g.stops.length - 1)}" stop-color="${v}"/>`,
            )
            .join("");
          return `<${g.kind}Gradient id="jvGrad${i}" gradientUnits="userSpaceOnUse" data-ink="${color}" ${position}>${stops}</${g.kind}Gradient>`;
        })
        .join("");
  return `<?xml version="1.0" encoding="UTF-8"?>\n<svg xmlns="http://www.w3.org/2000/svg" width="${fmt(doc.width)}mm" height="${fmt(doc.height)}mm" viewBox="0 0 ${fmt(doc.width)} ${fmt(doc.height)}"><title>js.vector${mirrored ? " — MIRRORED / ESPEJADO" : ""}</title><desc>Local processing. Verify dimensions and test cut before production.${mirrored ? " Already mirrored: disable mirror in cutter software." : ""}</desc>${defs ? "<defs>" + defs + "</defs>" : ""}${doc.paths.map((p, i) => `<path d="${p.d}" fill="${outline || p.role === "weed" ? "none" : p.gradient ? "url(#jvGrad" + i + ")" : p.color}"${outline || p.role === "weed" ? ' stroke="' + p.color + '" stroke-width="0.1"' : ""} fill-rule="nonzero"/>`).join("")}</svg>`;
}
export function dxfDocument(doc: VectorDoc, tolerance = 0.1) {
  const pairs: (string | number)[] = [];
  const put = (...p: (string | number)[]) => pairs.push(...p);
  put(
    0,
    "SECTION",
    2,
    "HEADER",
    9,
    "$ACADVER",
    1,
    "AC1014",
    9,
    "$INSUNITS",
    70,
    4,
    9,
    "$MEASUREMENT",
    70,
    1,
    9,
    "$EXTMIN",
    10,
    0,
    20,
    0,
    30,
    0,
    9,
    "$EXTMAX",
    10,
    doc.width,
    20,
    doc.height,
    30,
    0,
    0,
    "ENDSEC",
  );
  const colors = [...new Set(doc.paths.map((p) => p.color))];
  put(0, "SECTION", 2, "TABLES", 0, "TABLE", 2, "LAYER", 70, colors.length);
  colors.forEach((c, i) =>
    put(
      0,
      "LAYER",
      100,
      "AcDbSymbolTableRecord",
      100,
      "AcDbLayerTableRecord",
      2,
      "COLOR_" + c.slice(1),
      70,
      0,
      62,
      (i % 7) + 1,
      6,
      "CONTINUOUS",
    ),
  );
  put(0, "ENDTAB", 0, "ENDSEC", 0, "SECTION", 2, "ENTITIES");
  // Deduplicate directed or reversed coincident segments. A shared boundary
  // must be cut once. Only split a loop when an earlier entity owns an edge.
  const edges = new Set<string>();
  for (const path of doc.paths) {
    function write(points: number[][], closed: boolean) {
      if (points.length < (closed ? 3 : 2)) return;
      put(
        0,
        "LWPOLYLINE",
        100,
        "AcDbEntity",
        8,
        "COLOR_" + path.color.slice(1),
        100,
        "AcDbPolyline",
        90,
        points.length,
        70,
        closed ? 1 : 0,
      );
      for (const [x, y] of points) put(10, x, 20, y);
    }
    for (const r of flatten(path.d, tolerance)) {
      const points = r.points
        .map((p) => [Number(fmt(p.X)), Number(fmt(doc.height - p.Y))])
        .filter((p, i, list) => i === 0 || p.join() !== list[i - 1].join());
      if (points.length < 3) continue;
      const n = points.length;
      const fresh = Array.from({ length: r.closed ? n : n - 1 }, (_, i) => {
        const a = points[i].join(),
          b = points[(i + 1) % n].join();
        const key = a < b ? a + ";" + b : b + ";" + a;
        if (a === b || edges.has(key)) return false;
        edges.add(key);
        return true;
      });
      if (fresh.every(Boolean)) {
        write(points, r.closed);
        continue;
      }
      let run: number[][] = [];
      const first = r.closed ? (fresh.indexOf(false) + 1) % n : 0;
      for (let j = 0; j < fresh.length; j++) {
        const i = (first + j) % n;
        if (!fresh[i]) {
          write(run, false);
          run = [];
          continue;
        }
        if (!run.length) run.push(points[i]);
        run.push(points[(i + 1) % n]);
      }
      write(run, false);
    }
  }
  put(0, "ENDSEC", 0, "EOF");
  return pairs.join("\n") + "\n";
}
export async function pdfDocument(doc: VectorDoc) {
  const {
    PDFDocument,
    rgb,
    PDFName,
    PDFOperator,
    PDFOperatorNames,
    drawSvgPath,
    clip,
    endPath,
    popGraphicsState,
  } = await import("pdf-lib");
  const pdf = await PDFDocument.create();
  const k = 72 / 25.4;
  const page = pdf.addPage([doc.width * k, doc.height * k]);
  const shadings = pdf.context.obj({});
  for (const [index, p] of doc.paths.entries()) {
    if (p.gradient) {
      const { kind, coords, stops } = p.gradient;
      const colors = stops.map((color) =>
        [1, 3, 5].map((j) => parseInt(color.slice(j, j + 2), 16) / 255),
      );
      const name = PDFName.of("Shade" + index);
      const [x, y, r] = coords;
      const functions = colors.slice(1).map((c, i) => ({
        FunctionType: 2,
        Domain: [0, 1],
        C0: colors[i],
        C1: c,
        N: 1,
      }));
      const shading = pdf.context.obj({
        ShadingType: kind === "linear" ? 2 : 3,
        ColorSpace: "DeviceRGB",
        Coords: kind === "linear" ? coords : [x, y, 0, x, y, r],
        Extend: [true, true],
        Function: {
          FunctionType: 3,
          Domain: [0, 1],
          Functions: functions,
          Bounds: functions.slice(1).map((_, i) => (i + 1) / functions.length),
          Encode: functions.flatMap(() => [0, 1]),
        },
      });
      shadings.set(name, pdf.context.register(shading));
      // Keep pdf-lib's SVG transform and path, replacing final fill + restore
      // with a clipped PDF axial/radial shading in the same coordinate system.
      const ops = drawSvgPath(p.d, {
        x: 0,
        y: doc.height * k,
        scale: k,
        color: rgb(0, 0, 0),
        borderWidth: 0,
        borderColor: undefined,
      });
      page.pushOperators(
        ...ops.slice(0, -2),
        clip(),
        endPath(),
        PDFOperator.of(PDFOperatorNames.ShadingFill, [name]),
        popGraphicsState(),
      );
      continue;
    }
    const [r, g, b] = [1, 3, 5].map(
      (i) => parseInt(p.color.slice(i, i + 2), 16) / 255,
    );
    page.drawSvgPath(p.d, {
      x: 0,
      y: doc.height * k,
      scale: k,
      ...(p.role === "weed"
        ? { borderColor: rgb(r, g, b), borderWidth: 0.1 * k }
        : { color: rgb(r, g, b), borderWidth: 0 }),
    });
  }
  if (shadings.keys().length)
    page.node.Resources()!.set(PDFName.of("Shading"), shadings);
  pdf.setTitle("js.vector");
  pdf.setProducer("js.vector — local browser export");
  return pdf.save();
}
export function download(data: BlobPart, name: string, type: string) {
  const blob = new Blob([data], { type });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}
export function loadImage(url: string) {
  return new Promise<HTMLImageElement>((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error("image"));
    image.src = url;
  });
}
export function createCanvas(width: number, height: number) {
  if (width * height > 32_000_000 || width > 16384 || height > 16384)
    throw new Error("rasterBudget");
  const canvas = document.createElement("canvas");
  canvas.width = Math.ceil(width);
  canvas.height = Math.ceil(height);
  return canvas;
}
export async function pngDocument(doc: VectorDoc, dpi: number) {
  const canvas = createCanvas(
    (doc.width / 25.4) * dpi,
    (doc.height / 25.4) * dpi,
  );
  const image = await loadImage(
    "data:image/svg+xml;charset=utf-8," + encodeURIComponent(svgDocument(doc)),
  );
  canvas.getContext("2d")!.drawImage(image, 0, 0, canvas.width, canvas.height);
  return canvasPng(canvas, dpi);
}
function crc32(data: Uint8Array) {
  let c = 0xffffffff;
  for (const byte of data) {
    c ^= byte;
    for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (c & 1 ? 0xedb88320 : 0);
  }
  return (c ^ 0xffffffff) >>> 0;
}
export function pngDpi(bytes: Uint8Array, dpi: number) {
  const parts: Uint8Array[] = [bytes.slice(0, 8)];
  let at = 8;
  while (at + 12 <= bytes.length) {
    const v = new DataView(bytes.buffer, bytes.byteOffset + at);
    const len = v.getUint32(0),
      type = new TextDecoder().decode(bytes.slice(at + 4, at + 8));
    if (type !== "pHYs") parts.push(bytes.slice(at, at + len + 12));
    at += len + 12;
    if (type === "IHDR") {
      const chunk = new Uint8Array(21);
      const view = new DataView(chunk.buffer);
      view.setUint32(0, 9);
      chunk.set(new TextEncoder().encode("pHYs"), 4);
      view.setUint32(8, Math.round(dpi / 0.0254));
      view.setUint32(12, Math.round(dpi / 0.0254));
      chunk[16] = 1;
      view.setUint32(17, crc32(chunk.slice(4, 17)));
      parts.push(chunk);
    }
  }
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let pos = 0;
  parts.forEach((p) => {
    out.set(p, pos);
    pos += p.length;
  });
  return out;
}
export async function canvasPng(canvas: HTMLCanvasElement, dpi: number) {
  const blob = await new Promise<Blob>((resolve, reject) =>
    canvas.toBlob(
      (b) => (b ? resolve(b) : reject(new Error("rasterBudget"))),
      "image/png",
    ),
  );
  const bytes = pngDpi(new Uint8Array(await blob.arrayBuffer()), dpi);
  canvas.width = canvas.height = 1;
  return bytes;
}
export async function printPng(
  imageUrl: string | string[],
  result: CutResult,
  s: CutSettings,
  dpi: number,
  whiteBorder: boolean,
) {
  const canvas = createCanvas((s.sheetW / 25.4) * dpi, (s.sheetH / 25.4) * dpi),
    ctx = canvas.getContext("2d")!;
  const k = dpi / 25.4;
  ctx.scale(k, k);
  if (whiteBorder) {
    ctx.fillStyle = "#ffffff";
    for (const p of result.doc.paths) ctx.fill(new Path2D(p.d), "nonzero");
  }
  const images = await Promise.all(
    (Array.isArray(imageUrl) ? imageUrl : [imageUrl]).map(loadImage),
  );
  for (const [i, p] of result.positions.entries()) {
    const image = images[i % images.length];
    const h = (s.width * image.height) / image.width;
    ctx.save();
    ctx.translate(p.x + result.designW / 2, p.y + result.designH / 2);
    ctx.rotate((s.rotation * Math.PI) / 180);
    ctx.scale(s.mirror ? -1 : 1, 1);
    ctx.drawImage(image, -s.width / 2, -h / 2, s.width, h);
    ctx.restore();
  }
  return canvasPng(canvas, dpi);
}
export async function printPdf(
  bytes: Uint8Array,
  width: number,
  height: number,
) {
  const { PDFDocument } = await import("pdf-lib");
  const pdf = await PDFDocument.create();
  const page = pdf.addPage([(width * 72) / 25.4, (height * 72) / 25.4]);
  const png = await pdf.embedPng(bytes);
  page.drawImage(png, {
    x: 0,
    y: 0,
    width: page.getWidth(),
    height: page.getHeight(),
  });
  return pdf.save();
}
export async function zipDocument(
  doc: VectorDoc,
  settings: CutSettings,
  info: string,
  print?: Uint8Array,
  rasterOnly = false,
) {
  const { zipSync, strToU8 } = await import("fflate");
  const files: Record<string, Uint8Array> = rasterOnly
    ? { "README.txt": strToU8(info) }
    : {
        "design.svg": strToU8(svgDocument(doc, false, settings.mirror)),
        "cut.dxf": strToU8(dxfDocument(doc, settings.tolerance)),
        "README.txt": strToU8(info),
      };
  if (!rasterOnly)
    for (const color of new Set(
      doc.paths.filter((p) => !p.role).map((p) => p.color),
    )) {
      const layer = {
        ...doc,
        paths: doc.paths.filter((p) => p.color === color || p.role),
      };
      files["layers/" + color.slice(1) + ".svg"] = strToU8(
        svgDocument(layer, false, settings.mirror),
      );
      files["layers/" + color.slice(1) + ".dxf"] = strToU8(
        dxfDocument(layer, settings.tolerance),
      );
    }
  if (print) files["print.png"] = print;
  return zipSync(files, { level: 6 });
}
