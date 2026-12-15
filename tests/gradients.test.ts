import { expect, it } from "vitest";
import { PDFDocument, PDFDict, PDFName, PDFNumber } from "pdf-lib";
import { gradients } from "../src/gradients";
import { defaultTrace, defaultCut } from "../src/types";
import { svgDocument, physicalDoc, pdfDocument } from "../src/export";
import { prepareCut } from "../src/geometry";
function fixture(pixel: (x: number, y: number) => number[]) {
  const data = new Uint8ClampedArray(120 * 120 * 4);
  for (let y = 0; y < 120; y++)
    for (let x = 0; x < 120; x++) data.set(pixel(x, y), 4 * (120 * y + x));
  return { width: 120, height: 120, data } as ImageData;
}
for (const kind of ["linear", "radial"]) {
  it(
    "reconstructs " +
      kind +
      " color in user coordinates and exports vector shading",
    async () => {
      const image = fixture((x, y) => {
        const v =
          kind === "linear"
            ? x * 2
            : Math.min(255, Math.hypot(x - 41, y - 54) * 2.4);
        return [v, 55, 255 - v, Math.hypot(x - 59.5, y - 59.5) < 56 ? 255 : 0];
      });
      const original = image.data.slice();
      const doc = gradients(image, defaultTrace)!;
      expect(image.data.every((v, i) => v === original[i])).toBe(true);
      expect(doc.paths).toHaveLength(1);
      const g = doc.paths[0].gradient!;
      expect(g.kind).toBe(kind);
      const scaled = physicalDoc(doc, 60);
      expect(scaled.paths[0].gradient!.coords).toEqual(
        g.coords.map((v) => v / 2),
      );
      expect(svgDocument(scaled)).toContain("<" + kind + "Gradient");
      expect(svgDocument(scaled, true)).not.toContain("Gradient");
      const cut = prepareCut(doc, defaultCut);
      expect(cut.doc.paths.length).toBeGreaterThan(0);
      expect(svgDocument(cut.doc)).not.toMatch(/Gradient|url\(/);
      const bytes = await pdfDocument(scaled);
      const pdf = await PDFDocument.load(bytes);
      const res = pdf.getPage(0).node.Resources()!;
      const shading = res
        .lookup(PDFName.of("Shading"), PDFDict)
        .lookup(PDFName.of("Shade0"), PDFDict);
      expect(
        shading.lookup(PDFName.of("ShadingType"), PDFNumber).asNumber(),
      ).toBe(kind === "linear" ? 2 : 3);
    },
  );
}
it("rejects a two-axis mesh and a uniform ink as single gradients", () => {
  expect(
    gradients(
      fixture((x, y) => [x * 2, y * 2, 100, 255]),
      defaultTrace,
    ),
  ).toBeUndefined();
  expect(
    gradients(
      fixture(() => [55, 44, 0, 255]),
      defaultTrace,
    ),
  ).toBeUndefined();
});
