import { describe, it, expect } from "vitest";
import {
  boolean,
  offset,
  area,
  flatten,
  prepareCut,
  diagnose,
  selfIntersects,
} from "../src/geometry";
import { defaultCut, type VectorDoc } from "../src/types";
import {
  dxfDocument,
  svgDocument,
  physicalDoc,
  pdfDocument,
  pngDpi,
  zipDocument,
} from "../src/export";
import { preprocess } from "../src/pixels";
import { defaultTrace } from "../src/types";
import { fixture, png, fixtureNames } from "./fixtures";
import DxfParser from "dxf-parser";
import { PDFDocument } from "pdf-lib";
import { DOMParser } from "@xmldom/xmldom";
import { unzipSync, strFromU8 } from "fflate";
const square = (x = 0, y = 0, size = 10) => [
  { X: x, Y: y },
  { X: x + size, Y: y },
  { X: x + size, Y: y + size },
  { X: x, Y: y + size },
];
const doc: VectorDoc = {
  width: 100,
  height: 50,
  paths: [
    { color: "#ff0000", d: "M10 10H30V30H10Z" },
    { color: "#0000ff", d: "M50 10H80V40H50Z" },
  ],
};
describe("physical geometry", () => {
  it("retains Bézier geometry for simple cut preparation and flattens on request", () => {
    const d = {
      width: 20,
      height: 20,
      paths: [{ color: "#000000", d: "M0 0C0 10 10 10 10 0Z" }],
    };
    expect(
      prepareCut(d, { ...defaultCut, width: 20 }).doc.paths[0].d,
    ).toContain("C");
    expect(
      prepareCut(d, { ...defaultCut, width: 20, preserveCurves: false }).doc
        .paths[0].d,
    ).not.toContain("C");
  });
  it("unions overlapping contours and offsets actual geometry", () => {
    const union = boolean([square(), square(5)]);
    expect(union.reduce((n, p) => n + area(p), 0)).toBeCloseTo(150);
    expect(
      offset([square()], 2).reduce((n, p) => n + area(p), 0),
    ).toBeGreaterThan(190);
    expect(offset([square()], -2).reduce((n, p) => n + area(p), 0)).toBeCloseTo(
      36,
    );
  });
  it("preserves holes in boolean operations and offset", () => {
    const rings = boolean([square(0, 0, 20), square(5, 5, 10).reverse()]);
    expect(rings).toHaveLength(2);
    expect(rings.reduce((n, p) => n + area(p), 0)).toBeCloseTo(300);
    expect(offset(rings, 1)).toHaveLength(2);
  });
  it("mirrors an asymmetric design and keeps dimensions", () => {
    const a = prepareCut(doc, {
      ...defaultCut,
      width: 100,
      mirror: false,
      minArea: 0,
    });
    const b = prepareCut(doc, {
      ...defaultCut,
      width: 100,
      mirror: true,
      minArea: 0,
    });
    const ax = flatten(a.doc.paths[0].d)[0].points.map((p) => p.X),
      bx = flatten(b.doc.paths[0].d)[0].points.map((p) => p.X);
    expect(Math.min(...ax)).toBe(20);
    expect(Math.min(...bx)).toBe(80);
    expect(a.designW).toBe(b.designW);
  });
  it("rotates, scales, lays out and reports overflow", () => {
    const r = prepareCut(doc, {
      ...defaultCut,
      width: 50,
      rotation: 90,
      copies: 3,
      sheetW: 60,
      sheetH: 100,
      margin: 5,
    });
    expect(r.designW).toBeCloseTo(25);
    expect(r.designH).toBeCloseTo(50);
    expect(r.placed).toBe(1);
    expect(r.diagnostics.some((d) => d.code === "capacity")).toBe(true);
  });
  it("deduplicates, removes degenerates and preserves shared layer origin", () => {
    const r = prepareCut(
      {
        ...doc,
        paths: [
          ...doc.paths,
          doc.paths[0],
          { color: "#ff0000", d: "M1 1L1 1Z" },
        ],
      },
      { ...defaultCut, mirror: false },
    );
    expect(r.doc.paths).toHaveLength(2);
    expect(r.doc.width).toBe(305);
    expect(r.doc.paths.every((p) => p.d.endsWith("Z"))).toBe(true);
  });
  it("keeps intentional overlap unless requested", () => {
    const d = {
      width: 20,
      height: 20,
      paths: [
        { color: "#ff0000", d: "M0 0H10V10H0Z" },
        { color: "#0000ff", d: "M5 0H15V10H5Z" },
      ],
    };
    const a = prepareCut(d, {
      ...defaultCut,
      width: 20,
      mirror: false,
      independent: false,
    });
    const b = prepareCut(d, {
      ...defaultCut,
      width: 20,
      mirror: false,
      independent: true,
    });
    expect(a.diagnostics.some((d) => d.code === "overlap")).toBe(true);
    expect(b.diagnostics.some((d) => d.code === "overlap")).toBe(false);
  });
  it("diagnoses open, self-crossing, duplicate and outside paths", () => {
    expect(
      selfIntersects([
        { X: 0, Y: 0 },
        { X: 10, Y: 10 },
        { X: 0, Y: 10 },
        { X: 10, Y: 0 },
      ]),
    ).toBe(true);
    const r = diagnose({
      width: 10,
      height: 10,
      paths: [
        { d: "M-1 0L2 2L5 0", color: "#000000" },
        { d: "M-1 0L2 2L5 0", color: "#000000" },
      ],
    });
    expect(r.map((d) => d.code)).toEqual(
      expect.arrayContaining(["open", "outside", "duplicate"]),
    );
  });
  it("flattens Bézier curves within tolerance", () => {
    const ring = flatten("M0 0C0 10 10 10 10 0Z", 0.01)[0];
    expect(ring.points.length).toBeGreaterThan(16);
    expect(Math.max(...ring.points.map((p) => p.Y))).toBeCloseTo(7.5);
    expect(flatten("M0 0Q5 10 10 0Z", 0.01)[0].points.length).toBeGreaterThan(
      10,
    );
  });
  it("adds weeding and common registration geometry", () => {
    const r = prepareCut(doc, {
      ...defaultCut,
      weed: true,
      registration: true,
    });
    expect(r.doc.paths.filter((p) => p.role === "registration")).toHaveLength(
      4,
    );
    expect(r.doc.paths.filter((p) => p.role === "weed")).toHaveLength(1);
  });
});
describe("independent export parsing", () => {
  it("exports pure SVG with mm dimensions and baked coordinates", () => {
    const s = svgDocument(physicalDoc(doc, 254));
    const xml = new DOMParser().parseFromString(s, "image/svg+xml");
    expect(xml.documentElement.getAttribute("width")).toBe("254mm");
    expect(xml.getElementsByTagName("path").length).toBe(2);
    expect(s).not.toMatch(/<image|<script|transform=|href=/);
  });
  it("exports R14 DXF with mm units, closed polylines and unique contours", () => {
    const parsed = new DxfParser().parseSync(
      dxfDocument({ ...doc, paths: [...doc.paths, doc.paths[0]] }),
    );
    expect(parsed?.header?.$INSUNITS).toBe(4);
    expect(parsed?.header?.$ACADVER).toBe("AC1014");
    expect(parsed?.entities).toHaveLength(2);
    expect(parsed?.entities[0].type).toBe("LWPOLYLINE");
    expect((parsed?.entities[0] as any).shape).toBe(true);
  });
  it("writes PDF with exact physical MediaBox", async () => {
    const bytes = await pdfDocument(doc);
    const pdf = await PDFDocument.load(bytes);
    expect(pdf.getPage(0).getWidth()).toBeCloseTo((100 * 72) / 25.4);
    expect(pdf.getPage(0).getHeight()).toBeCloseTo((50 * 72) / 25.4);
    expect(bytes.length).toBeGreaterThan(500);
  });
  it("writes ZIP layers using matching origin and common alignment marks", async () => {
    const r = prepareCut(doc, {
      ...defaultCut,
      registration: true,
      weed: true,
    });
    const bytes = await zipDocument(r.doc, defaultCut, "test");
    const files = unzipSync(bytes);
    expect(Object.keys(files)).toHaveLength(7);
    for (const name of Object.keys(files).filter((n) => n.endsWith(".svg"))) {
      const xml = new DOMParser().parseFromString(
        strFromU8(files[name]),
        "image/svg+xml",
      );
      expect(xml.documentElement.getAttribute("viewBox")).toBe("0 0 305 305");
      expect(xml.getElementsByTagName("path").length).toBeGreaterThanOrEqual(6);
    }
  });
  it("inserts PNG DPI metadata without duplicate chunks", () => {
    const bytes = pngDpi(pngDpi(png(fixture("circle")), 150), 300);
    const text = new TextDecoder().decode(bytes);
    expect(text.split("pHYs")).toHaveLength(2);
    const idx = Buffer.from(bytes).indexOf("pHYs");
    expect(new DataView(bytes.buffer).getUint32(idx + 4)).toBe(11811);
  });
});
describe("raster preprocessing", () => {
  it.each(fixtureNames)("generates reproducible %s fixture", (name) => {
    expect(png(fixture(name))).toEqual(png(fixture(name)));
  });
  it("removes background without corrupting opaque foreground", () => {
    const image = {
      width: 2,
      height: 1,
      data: new Uint8ClampedArray([255, 255, 255, 255, 10, 20, 30, 255]),
    } as ImageData;
    preprocess(image, { ...defaultTrace, removeBg: true });
    expect(image.data[3]).toBe(0);
    expect(image.data[7]).toBe(255);
  });
  it("uses luminance and threshold for monochrome", () => {
    const image = {
      width: 2,
      height: 1,
      data: new Uint8ClampedArray([200, 0, 0, 255, 0, 255, 0, 255]),
    } as ImageData;
    preprocess(image, { ...defaultTrace, mode: "mono", threshold: 128 });
    expect(image.data[0]).toBe(0);
    expect(image.data[4]).toBe(255);
  });
});
it("does not recut a shared DXF edge or paint over a design with the weeding frame", () => {
  const shapes = {
    width: 20,
    height: 10,
    paths: [
      { color: "#123456", d: "M0 0H10V10H0Z" },
      { color: "#abcdef", d: "M10 0H20V10H10Z" },
    ],
  };
  const entities = new DxfParser().parseSync(dxfDocument(shapes))!
    .entities as any[];
  expect(
    entities.reduce((n, e) => n + e.vertices.length - (e.shape ? 0 : 1), 0),
  ).toBe(7);
  const weeded = prepareCut(shapes, { ...defaultCut, weed: true });
  expect(svgDocument(weeded.doc)).toMatch(/fill="none" stroke="#111111"/);
  const empty = prepareCut(shapes, {
    ...defaultCut,
    width: 2,
    minArea: 5,
    weed: true,
  });
  expect(
    empty.diagnostics.some((d) => d.code === "empty" && d.severity === "error"),
  ).toBe(true);
});
