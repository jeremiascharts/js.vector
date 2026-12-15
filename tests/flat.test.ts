import { expect, it } from "vitest";
import { flat } from "../src/flat";
import { defaultTrace } from "../src/types";
import { flatten, area } from "../src/geometry";
function bitmap(pixel: (x: number, y: number) => number[]) {
  const data = new Uint8ClampedArray(100 * 100 * 4);
  for (let y = 0; y < 100; y++)
    for (let x = 0; x < 100; x++) data.set(pixel(x, y), 4 * (100 * y + x));
  return { width: 100, height: 100, data } as ImageData;
}
const dark = [3, 4, 8, 255],
  white = [255, 255, 255, 255],
  red = [238, 40, 90, 255],
  clear = [0, 0, 0, 0];
const square = bitmap((x, y) =>
  x >= 15 && y >= 15 && x < 85 && y < 85 ? dark : white,
);
it("fits a straight-sided hole and reverses the shared edge", () => {
  const doc = flat(square, defaultTrace)!;
  const loops = doc.paths.flatMap((p) => flatten(p.d));
  expect(loops.length).toBe(3);
  expect(loops.every((r) => r.closed && r.points.length === 4)).toBe(true);
  expect(loops.map((r) => area(r.points)).sort((a, b) => a - b)).toEqual([
    -4900, 4900, 10000,
  ]);
});
it("offers stacked shapes for display without subtracting the inner paint", () => {
  const doc = flat(square, { ...defaultTrace, hierarchy: "stacked" })!;
  expect(doc.paths.map((p) => area(flatten(p.d)[0].points))).toEqual([
    10000, 4900,
  ]);
  expect(doc.paths.every((p) => flatten(p.d).length === 1)).toBe(true);
});
it("keeps independent regions closed at a three-color junction", () => {
  const doc = flat(
    bitmap((x, y) => (x < 50 ? red : y > 60 ? white : dark)),
    defaultTrace,
  )!;
  expect(doc.paths.length).toBe(3);
  const loops = doc.paths.flatMap((p) => flatten(p.d));
  expect(loops.every((r) => r.closed)).toBe(true);
  expect(loops.reduce((sum, r) => sum + area(r.points), 0)).toBeCloseTo(
    10000,
    -1,
  );
});
it("keeps transparency and rejects gradients instead of inventing a palette", () => {
  const doc = flat(
    bitmap((x, y) => (x > 20 && y > 20 && x < 80 && y < 80 ? red : clear)),
    defaultTrace,
  )!;
  expect(doc.paths.length).toBe(1);
  expect(area(flatten(doc.paths[0].d)[0].points)).toBe(59 * 59);
  expect(
    flat(
      bitmap((x, y) => [x, y, 40, 255]),
      defaultTrace,
    ),
  ).toBeUndefined();
});
