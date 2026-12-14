import { loadImage, createCanvas } from "./export";
import { preprocess } from "./pixels";
import type { TraceSettings } from "./types";
export async function importRaster(file: File) {
  if (file.size > 64 * 1024 * 1024) throw new Error("fileBudget");
  const b = new Uint8Array(await file.slice(0, 16).arrayBuffer());
  const valid =
    (b[0] === 137 && b[1] === 80 && b[2] === 78 && b[3] === 71) ||
    (b[0] === 255 && b[1] === 216) ||
    (String.fromCharCode(...b.slice(0, 4)) === "RIFF" &&
      String.fromCharCode(...b.slice(8, 12)) === "WEBP") ||
    (b[0] === 66 && b[1] === 77);
  if (!valid) throw new Error("format");
  const url = URL.createObjectURL(file);
  try {
    const image = await loadImage(url);
    if (
      image.width * image.height > 32_000_000 ||
      image.width > 16384 ||
      image.height > 16384
    )
      throw new Error("imageBudget");
    return { url, width: image.width, height: image.height, name: file.name };
  } catch (e) {
    URL.revokeObjectURL(url);
    throw e;
  }
}
export async function imagePixels(url: string, preview: boolean) {
  const image = await loadImage(url);
  const limit = preview ? 800 : 4096;
  const memory = (navigator as Navigator & { deviceMemory?: number })
    .deviceMemory;
  const budget = memory
    ? Math.min(16_777_216, memory * 2_097_152)
    : navigator.maxTouchPoints > 0
      ? 4_194_304
      : 16_777_216;
  const factor = Math.min(1, limit / Math.max(image.width, image.height));
  if (
    !preview &&
    (image.width * image.height > budget ||
      Math.max(image.width, image.height) > 4096)
  )
    throw new Error("traceBudget");
  const c = createCanvas(image.width * factor, image.height * factor);
  c.getContext("2d")!.drawImage(image, 0, 0, c.width, c.height);
  const pixels = c.getContext("2d")!.getImageData(0, 0, c.width, c.height);
  c.width = c.height = 1;
  return pixels;
}
export async function removeBackground(url: string, s: TraceSettings) {
  const image = await loadImage(url);
  const c = createCanvas(image.width, image.height);
  const ctx = c.getContext("2d")!;
  ctx.drawImage(image, 0, 0);
  const pixels = ctx.getImageData(0, 0, c.width, c.height);
  preprocess(pixels, { ...s, mode: "color" });
  ctx.putImageData(pixels, 0, 0);
  const result = c.toDataURL("image/png");
  c.width = c.height = 1;
  return result;
}
export function demoImage() {
  const c = createCanvas(800, 800),
    g = c.getContext("2d")!;
  g.fillStyle = "#e5b44b";
  g.beginPath();
  g.arc(400, 348, 224, 0, Math.PI * 2);
  g.fill();
  g.fillStyle = "#224f46";
  g.beginPath();
  g.moveTo(138, 579);
  g.lineTo(326, 263);
  g.lineTo(470, 510);
  g.lineTo(558, 364);
  g.lineTo(682, 579);
  g.closePath();
  g.fill();
  g.fillStyle = "#f4efdf";
  g.beginPath();
  g.moveTo(326, 263);
  g.lineTo(260, 374);
  g.lineTo(321, 346);
  g.lineTo(363, 371);
  g.lineTo(397, 384);
  g.closePath();
  g.fill();
  g.fillStyle = "#e5b44b";
  g.beginPath();
  g.arc(558, 364, 19, 0, Math.PI * 2);
  g.fill();
  g.strokeStyle = "#224f46";
  g.lineWidth = 14;
  g.lineCap = "round";
  g.beginPath();
  g.moveTo(275, 628);
  g.lineTo(525, 628);
  g.stroke();
  return c.toDataURL("image/png");
}
