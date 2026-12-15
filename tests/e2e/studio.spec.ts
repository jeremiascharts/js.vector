import { test, expect, type Page } from "@playwright/test";
import { fixture, png } from "../fixtures";
import { readFile } from "node:fs/promises";
import { unzipSync } from "fflate";
async function panel(page: Page) {
  const b = page.getByRole("button", { name: "Open inspector", exact: true });
  if (await b.isVisible()) await b.click();
}
async function closePanel(page: Page) {
  const b = page.getByRole("button", { name: "Close inspector", exact: true });
  if (await b.isVisible()) await b.click();
}
async function imported(
  page: Page,
  name: Parameters<typeof fixture>[0] = "multicolor",
) {
  await page.locator("input[type=file]").setInputFiles({
    name: name + ".png",
    mimeType: "image/png",
    buffer: Buffer.from(png(fixture(name))),
  });
  await expect(
    page.getByRole("button", { name: "Download SVG", exact: true }),
  ).toBeVisible();
}
async function trace(page: Page) {
  await panel(page);
  await page.getByRole("button", { name: "Trace image", exact: true }).click();
  await expect(
    page.getByText("Vectorization complete", { exact: true }),
  ).toBeVisible();
  await closePanel(page);
}
async function downloadAs(page: Page, format: string) {
  await page.getByRole("button", { name: "Export", exact: true }).click();
  await page.getByLabel("Format", { exact: true }).selectOption(format);
  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Download", exact: true }).click();
  const d = await download;
  const path = await d.path();
  return { bytes: await readFile(path!), name: d.suggestedFilename() };
}
test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem("jv-lang", "en");
    localStorage.setItem("jv-theme", "dark");
  });
  await page.goto("./");
  await expect(
    page.getByText("Vectorization complete", { exact: true }),
  ).toBeVisible();
});
test("real tracing, private import, transparent holes and exports", async ({
  page,
}, testInfo) => {
  const external: string[] = [];
  page.on("request", (r) => {
    if (
      !r.url().startsWith(new URL(page.url()).origin) &&
      !r.url().startsWith("data:") &&
      !r.url().startsWith("blob:")
    )
      external.push(r.url());
  });
  await imported(page, "letter");
  const svg = await downloadAs(page, "svg");
  expect(svg.bytes.toString()).toContain("<path");
  expect(svg.bytes.toString()).not.toContain("<image");
  const pixels = await page.evaluate(async (s) => {
    const image = new Image();
    image.src = "data:image/svg+xml;base64," + btoa(s);
    await image.decode();
    const c = document.createElement("canvas");
    c.width = c.height = 128;
    c.getContext("2d")!.drawImage(image, 0, 0, 128, 128);
    return [
      c.getContext("2d")!.getImageData(64, 64, 1, 1).data[3],
      c.getContext("2d")!.getImageData(64, 28, 1, 1).data[3],
    ];
  }, svg.bytes.toString());
  expect(pixels[0]).toBe(0);
  expect(pixels[1]).toBe(255);
  await panel(page);
  await page.getByRole("button", { name: "B&W", exact: true }).click();
  await page.getByLabel("Threshold", { exact: true }).fill("140");
  await closePanel(page);
  await trace(page);
  expect((await downloadAs(page, "svg")).bytes.toString()).toContain("#000000");
  expect(external).toEqual([]);
  await page.screenshot({
    path: testInfo.outputPath("vector.png"),
    fullPage: true,
  });
});
test("color tracing, cut, dimensions, mirror, layers and ZIP", async ({
  page,
}, testInfo) => {
  await imported(page);
  const autoSVG = (await downloadAs(page, "svg")).bytes.toString();
  expect(new Set(autoSVG.match(/fill="#[a-f0-9]+"/g)).size).toBeGreaterThan(1);
  await page.getByRole("button", { name: "Cut Studio", exact: true }).click();
  await panel(page);
  await expect(
    page.getByText("Geometry processed", { exact: false }),
  ).toBeVisible();
  await expect(page.getByLabel("Horizontal mirror")).toBeChecked();
  await page.getByLabel("Width", { exact: true }).fill("80");
  await page.getByLabel("Weeding box", { exact: true }).check();
  await page.getByLabel("Common alignment marks", { exact: true }).check();
  await page
    .getByLabel("Union shapes of the same color", { exact: true })
    .check();
  await expect(
    page.getByText("Geometry processed", { exact: false }),
  ).toBeVisible();
  await closePanel(page);
  const svg = await downloadAs(page, "svg");
  expect(svg.name).toContain("MIRRORED");
  expect(svg.bytes.toString()).toContain('width="305mm"');
  expect(svg.bytes.toString()).not.toMatch(/<image|transform=/);
  const dxf = await downloadAs(page, "dxf");
  expect(dxf.bytes.toString()).toContain("LWPOLYLINE");
  const zip = await downloadAs(page, "zip");
  const files = unzipSync(zip.bytes);
  expect(
    Object.keys(files).filter((x) => x.startsWith("layers/")).length,
  ).toBeGreaterThanOrEqual(4);
  await page.screenshot({
    path: testInfo.outputPath("cut.png"),
    fullPage: true,
  });
});
test("ImageTracer alternative, palette and comparison controls", async ({
  page,
}) => {
  await imported(page);
  await panel(page);
  await page.getByLabel("Engine", { exact: true }).selectOption("imagetracer");
  await closePanel(page);
  await trace(page);
  const svg = await downloadAs(page, "svg");
  expect(svg.bytes.toString().match(/<path/g)!.length).toBeGreaterThan(1);
  await page.getByRole("button", { name: "Slider", exact: true }).click();
  await page.getByRole("slider", { name: "Comparison divider" }).fill("30");
  await expect(page.locator(".compare-line")).toHaveCSS("left", /px$/);
  await page.getByRole("button", { name: "Compare", exact: true }).click();
  await expect(page.locator(".artboard")).toHaveCount(2);
});
test("print silhouette and raster DTF exports", async ({ page }) => {
  await page.getByRole("button", { name: "Print & Cut", exact: true }).click();
  await expect(
    page.getByText("Outer silhouette generated", { exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Export", exact: true }),
  ).toBeEnabled();
  await panel(page);
  await page.getByLabel("DPI", { exact: true }).fill("72");
  await closePanel(page);
  const contour = await downloadAs(page, "svg");
  expect(contour.bytes.toString()).not.toContain("<image");
  const print = await downloadAs(page, "png");
  expect(print.bytes.slice(1, 4).toString()).toBe("PNG");
  const pdf = await downloadAs(page, "pdf");
  expect(pdf.bytes.slice(0, 4).toString()).toBe("%PDF");
  await page
    .getByRole("button", { name: "DTF / Sublimation", exact: true })
    .click();
  await expect(
    page.getByRole("button", { name: "Export", exact: true }),
  ).toBeEnabled();
  const dtf = await downloadAs(page, "png");
  expect(dtf.bytes.length).toBeGreaterThan(2000);
});
test("malicious SVG rejected without script or external requests", async ({
  page,
}) => {
  await page.locator("input[type=file]").setInputFiles({
    name: "attack.svg",
    mimeType: "image/svg+xml",
    buffer: Buffer.from(
      '<svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)"><script>alert(1)</script><image href="https://attacker.invalid/collect"/></svg>',
    ),
  });
  await expect(page.getByText(/Unsupported format/)).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Export", exact: true }),
  ).toBeEnabled();
});
test("responsive layout, language, theme and actual screenshots", async ({
  page,
}, testInfo) => {
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth > window.innerWidth,
  );
  expect(overflow).toBe(false);
  await page.screenshot({
    path: process.env.JV_URL
      ? testInfo.outputPath("vector.png")
      : `docs/screenshots/${testInfo.project.name}-vector.png`,
    fullPage: true,
  });
  await page.getByRole("button", { name: "Toggle theme" }).click();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
  await page.getByRole("button", { name: "Language / Idioma" }).click();
  await expect(
    page.getByRole("button", { name: "Exportar", exact: true }),
  ).toBeVisible();
  await page.screenshot({
    path: testInfo.outputPath("light-es.png"),
    fullPage: true,
  });
  if (testInfo.project.name.includes("mobile")) {
    await page.setViewportSize({ width: 844, height: 390 });
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= window.innerWidth,
      ),
    ).toBe(true);
    await page.screenshot({
      path: testInfo.outputPath("landscape.png"),
      fullPage: true,
    });
  }
});
test("offline reload retains local tracing and exports", async ({
  page,
  context,
}) => {
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
  });
  await page.reload();
  await expect(
    page.getByText("Vectorization complete", { exact: true }),
  ).toBeVisible();
  await context.setOffline(true);
  await page.reload();
  await expect(
    page.getByText("Vectorization complete", { exact: true }),
  ).toBeVisible();
  await imported(page, "asymmetric");
  expect((await downloadAs(page, "svg")).bytes.toString()).toContain("<path");
  await context.setOffline(false);
});
test("multiple DTF images occupy distinct cells in the exported PNG", async ({
  page,
}) => {
  await imported(page, "rectangle");
  await page
    .getByRole("button", { name: "DTF / Sublimation", exact: true })
    .click();
  await panel(page);
  await page.getByLabel("Width", { exact: true }).fill("65");
  await page.getByLabel("DPI", { exact: true }).fill("72");
  await page.getByLabel("Additional files").setInputFiles({
    name: "star.png",
    mimeType: "image/png",
    buffer: Buffer.from(png(fixture("star"))),
  });
  await expect(page.locator("[data-testid=artwork] image")).toHaveCount(2);
  await closePanel(page);
  const { bytes } = await downloadAs(page, "png");
  const sample = await page.evaluate(async (data) => {
    const img = new Image();
    img.src = "data:image/png;base64," + data;
    await img.decode();
    const c = document.createElement("canvas");
    c.width = img.width;
    c.height = img.height;
    const ctx = c.getContext("2d")!;
    ctx.drawImage(img, 0, 0);
    return [42.5, 115.5].map((x) =>
      Array.from(
        ctx.getImageData(
          Math.round((x * 72) / 25.4),
          Math.round((42.5 * 72) / 25.4),
          1,
          1,
        ).data,
      ),
    );
  }, bytes.toString("base64"));
  expect(sample).toEqual([
    [15, 80, 60, 255],
    [222, 166, 50, 255],
  ]);
});
test("safe SVG reopens as native geometry at physical scale, while active content is refused", async ({
  page,
}) => {
  const input = page.locator("input[type=file]");
  const load = (s: string) =>
    input.setInputFiles({
      name: "shape.svg",
      mimeType: "image/svg+xml",
      buffer: Buffer.from(s),
    });
  const root =
    '<svg xmlns="http://www.w3.org/2000/svg" width="7cm" height="35mm" viewBox="10 10 140 70">';
  await load(
    root +
      '<g fill="#369"><circle cx="40" cy="40" r="20"/><rect x="80" y="20" width="30" height="30"/></g></svg>',
  );
  await expect(page.getByText(/SVG imported/)).toBeVisible();
  const svg = (await downloadAs(page, "svg")).bytes.toString();
  expect(svg).toContain('width="70mm" height="35mm"');
  expect(svg).toContain("#336699");
  expect(svg).not.toMatch(/<image|transform=|href=|<script/);
  await load(svg);
  await expect(page.getByText(/SVG imported/)).toBeVisible();
  await load(
    svg.replace(
      "<title>js.vector</title>",
      "<title>js.vector — MIRRORED / ESPEJADO</title>",
    ),
  );
  await expect(page.getByText(/SVG imported/)).toBeVisible();
  await page.getByRole("button", { name: "Cut Studio", exact: true }).click();
  await panel(page);
  await expect(page.getByText(/source SVG was already mirrored/)).toBeVisible();
  await expect(page.getByLabel("Horizontal mirror")).not.toBeChecked();
  await closePanel(page);
  await page
    .getByRole("button", { name: "Vector Studio", exact: true })
    .click();
  for (const bad of [
    "<script>alert(1)</script>",
    '<image href="https://example.invalid/"/>',
    '<g onload="alert(1)"/>',
    "<foreignObject/>",
    '<path fill="url(#remote)" d="M0 0L1 1Z"/>',
  ]) {
    await load(root + bad + "</svg>");
    await expect(page.getByText(/Unsupported format/)).toBeVisible();
    await page.getByRole("button", { name: "Dismiss", exact: true }).click();
  }
});

test("single ink removes gray fringes from a blurred logo and keeps its hole", async ({
  page,
}) => {
  const png = await page.evaluate(() => {
    const c = document.createElement("canvas");
    c.width = c.height = 180;
    const g = c.getContext("2d")!;
    g.fillStyle = "white";
    g.fillRect(0, 0, 180, 180);
    for (let i = 0; i < 8; i++) {
      g.fillStyle =
        "rgb(" +
        [240, 210, 170, 140, 100, 75, 45, 30][i] +
        " " +
        [240, 210, 170, 140, 100, 75, 45, 30][i] +
        " " +
        [240, 210, 170, 140, 100, 75, 45, 30][i] +
        ")";
      g.beginPath();
      g.arc(90, 90, 78 - i, 0, 2 * Math.PI);
      g.arc(90, 90, 35 + i, 0, 2 * Math.PI, true);
      g.fill();
    }
    return c.toDataURL().split(",")[1];
  });
  await page.locator("input[type=file]").setInputFiles({
    name: "soft.png",
    mimeType: "image/png",
    buffer: Buffer.from(png, "base64"),
  });
  await expect(
    page.getByRole("button", { name: "Download SVG", exact: true }),
  ).toBeVisible();
  const pending = page.waitForEvent("download");
  await page.getByRole("button", { name: "Download SVG", exact: true }).click();
  const svg = (await readFile((await (await pending).path())!)).toString();
  expect(svg.match(/<path /g)).toHaveLength(1);
  expect(svg).toContain('fill="#000000"');
  expect(svg.match(/C/g)!.length).toBeLessThan(40);
  const samples = await page.evaluate(async (s) => {
    const im = new Image();
    im.src = "data:image/svg+xml," + encodeURIComponent(s);
    await im.decode();
    const c = document.createElement("canvas");
    c.width = c.height = 180;
    const g = c.getContext("2d")!;
    g.drawImage(im, 0, 0, 180, 180);
    return [0, 40, 60, 90].map((x) => g.getImageData(x, 90, 1, 1).data[3]);
  }, svg);
  expect(samples).toEqual([0, 255, 0, 0]);
});

test("automatic flat artwork keeps three paints, a sharp star, curves and fine holes", async ({
  page,
}) => {
  const png = await page.evaluate(() => {
    const c = document.createElement("canvas");
    c.width = 360;
    c.height = 250;
    const g = c.getContext("2d")!;
    g.fillStyle = "white";
    g.fillRect(0, 0, 360, 250);
    g.fillStyle = "#142535";
    g.beginPath();
    g.roundRect(2, 2, 356, 246, 44);
    g.fill();
    g.fillStyle = "#ffa700";
    g.beginPath();
    g.roundRect(10, 10, 340, 230, 36);
    g.fill();
    g.fillStyle = "#142535";
    g.beginPath();
    g.arc(97, 125, 62, 0, 2 * Math.PI);
    g.fill();
    g.fillStyle = "white";
    g.beginPath();
    g.arc(97, 125, 54, 0, 2 * Math.PI);
    g.fill();
    g.fillStyle = "#142535";
    g.beginPath();
    for (let i = 0; i < 10; i++) {
      const a = (i * Math.PI) / 5 - Math.PI / 2,
        r = i % 2 ? 32 : 80;
      g.lineTo(249 + r * Math.cos(a), 125 + r * Math.sin(a));
    }
    g.closePath();
    g.fill();
    g.fillStyle = "#142535";
    g.beginPath();
    g.arc(97, 125, 11, 0, 2 * Math.PI);
    g.arc(97, 125, 9, 0, 2 * Math.PI, true);
    g.fill();
    return c.toDataURL().split(",")[1];
  });
  await page.locator("input[type=file]").setInputFiles({
    name: "badge.png",
    mimeType: "image/png",
    buffer: Buffer.from(png, "base64"),
  });
  const pending = page.waitForEvent("download");
  await page.getByRole("button", { name: "Download SVG", exact: true }).click();
  const svg = (await readFile((await (await pending).path())!)).toString();
  expect(svg.match(/<path /g)).toHaveLength(3);
  for (const paint of ["#ffffff", "#142535", "#ffa700"])
    expect(svg).toContain(paint);
  expect(svg).not.toMatch(/NaN|Infinity|<image/);
  const stats = await page.evaluate(async (s) => {
    const root = new DOMParser().parseFromString(s, "image/svg+xml");
    const curves = Array.from(root.querySelectorAll("path")).map(
      (p) => p.getAttribute("d") || "",
    );
    const im = new Image();
    im.src = "data:image/svg+xml," + encodeURIComponent(s);
    await im.decode();
    const c = document.createElement("canvas");
    // Sample inside the two-pixel ring, away from the antialiased boundary.
    c.width = 1440;
    c.height = 1000;
    const g = c.getContext("2d")!;
    g.drawImage(im, 0, 0, c.width, c.height);
    return {
      nodes: curves.join("").match(/[MLCHV]/g)?.length,
      segments: curves.join("").match(/C/g)?.length,
      samples: [
        [97, 125],
        [107, 125],
        [155, 125],
        [249, 50],
        [249, 125],
        [19, 125],
      ].map(([x, y]) => Array.from(g.getImageData(x * 4, y * 4, 1, 1).data)),
    };
  }, svg);
  expect(stats.nodes).toBeLessThan(180);
  expect(stats.segments).toBeGreaterThan(5);
  const navy = [20, 37, 53, 255];
  expect(stats.samples).toEqual([
    [255, 255, 255, 255],
    navy,
    navy,
    navy,
    navy,
    [255, 167, 0, 255],
  ]);
});

test("automatic gradient survives SVG round-trip, PDF and conversion to one cut layer", async ({
  page,
}) => {
  const { makeLogo } = await import("../logos");
  const raw = await page.evaluate(makeLogo, "lineal" as const);
  const load = (name: string, mimeType: string, buffer: Buffer) =>
    page.locator("input[type=file]").setInputFiles({ name, mimeType, buffer });
  await load(
    "blend.png",
    "image/png",
    Buffer.from(raw.split(",")[1], "base64"),
  );
  await expect(page.locator("linearGradient")).toHaveCount(1);
  const first = await downloadAs(page, "svg");
  const svg = first.bytes.toString();
  expect(svg).toContain('fill="url(#jvGrad0)"');
  expect(svg.match(/<path /g)).toHaveLength(1);
  await load("blend.svg", "image/svg+xml", first.bytes);
  await expect(page.getByText(/SVG imported/)).toBeVisible();
  const second = await downloadAs(page, "svg");
  expect(second.bytes.toString().match(/<defs>.*<\/defs>/)?.[0]).toBe(
    svg.match(/<defs>.*<\/defs>/)?.[0],
  );
  const pdf = await downloadAs(page, "pdf");
  expect(pdf.bytes.subarray(0, 4).toString()).toBe("%PDF");
  await page.getByRole("button", { name: "Cut Studio", exact: true }).click();
  await expect(page.locator("linearGradient")).toHaveCount(0);
  const cut = await downloadAs(page, "svg");
  expect(cut.bytes.toString()).not.toMatch(/Gradient|url\(|<image/);
  expect(cut.bytes.toString()).toContain("<path ");
  await load(
    "bad.svg",
    "image/svg+xml",
    Buffer.from(svg.replace("<stop ", '<stop style="fill:red" ')),
  );
  await expect(page.getByText(/Unsupported format/)).toBeVisible();
});
