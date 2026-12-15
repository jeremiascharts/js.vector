import { it, expect } from "vitest";
import { automatic } from "../src/automatic";
function sample(fg: number[], bg: number[]) {
  const data = new Uint8ClampedArray(40 * 40 * 4);
  for (let y = 0; y < 40; y++)
    for (let x = 0; x < 40; x++)
      data.set(
        x >= 10 && x < 30 && y >= 10 && y < 30 ? fg : bg,
        (40 * y + x) * 4,
      );
  return automatic({ data, width: 40, height: 40 } as ImageData);
}
const white = [255, 255, 255, 255],
  dark = [40, 36, 38, 255],
  transparent = [0, 0, 0, 0];
it("adapts ink threshold to dark artwork on white or transparency", () => {
  for (const bg of [white, transparent]) {
    const s = sample(dark, bg);
    expect(s.engine).toBe("ink");
    expect(s.threshold).toBeGreaterThan(135);
  }
});
it("preserves color, midtones and reversed artwork", () => {
  for (const [fg, bg] of [
    [[22, 75, 93, 255], white],
    [[152, 152, 152, 255], white],
    [white, dark],
    [white, transparent],
  ]) {
    expect(sample(fg, bg).mode).toBe("color");
  }
});
