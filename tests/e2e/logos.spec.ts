import { test, expect } from "@playwright/test";
import { makeLogo, logoCases } from "../logos";
import { readFile, writeFile, mkdir } from "node:fs/promises";
test("compare automatic logo exports with decoded inputs", async ({
  page,
}, info) => {
  test.skip(
    info.project.name !== "chromium",
    "Compare against one consistent Canvas renderer",
  );
  test.setTimeout(180000);
  const dir = process.env.JV_LOGOS ?? info.outputPath("logos");
  await mkdir(dir, { recursive: true });
  await page.addInitScript(() => localStorage.setItem("jv-lang", "en"));
  await page.goto("./");
  await page.getByText("Vectorization complete", { exact: true }).waitFor();
  const rows = [];
  for (const name of logoCases) {
    const source = await page.evaluate(makeLogo, name);
    const mimeType = name === "jpeg" ? "image/jpeg" : "image/png";
    const filename = name + (name === "jpeg" ? ".jpg" : ".png");
    const buffer = Buffer.from(source.split(",")[1], "base64");
    await writeFile(dir + "/" + filename, buffer);
    await page
      .locator("input[type=file]")
      .setInputFiles({ name: filename, mimeType, buffer });
    await expect(page.locator(".file-preview strong")).toHaveText(filename);
    await page.getByText("Vectorization complete", { exact: true }).waitFor();
    const footer = await page.locator("footer").innerText();
    const pending = page.waitForEvent("download");
    await page
      .getByRole("button", { name: "Download SVG", exact: true })
      .click();
    const svg = await readFile((await (await pending).path())!, "utf8");
    await writeFile(dir + "/" + name + ".svg", svg);
    expect(svg).not.toMatch(/<image|NaN|Infinity/);
    if (
      [
        "lineal",
        "radial",
        "fondo",
        "doble",
        "metal",
        "mixto",
        "cinta",
        "suave",
        "cristal",
      ].includes(name)
    ) {
      expect(svg).toContain(
        ["radial", "cristal"].includes(name)
          ? "<radialGradient"
          : "<linearGradient",
      );
    }
    if (name === "mixto") {
      expect(svg.match(/<(?:linear|radial)Gradient /g)).toHaveLength(1);
      expect(svg).toContain('fill="#112542"');
    }
    const expected = (
      { arcoiris: 19, facetas: 21, pasteles: 10, corona: 31 } as Partial<
        Record<typeof name, number>
      >
    )[name];
    if (expected) expect(svg.match(/<path /g)).toHaveLength(expected);
    const result = await page.evaluate(
      async ({ source, svg, name }) => {
        const im = new Image();
        im.src = source;
        await im.decode();
        const c = document.createElement("canvas");
        c.width = im.width;
        c.height = im.height;
        const g = c.getContext("2d")!;
        function draw() {
          g.clearRect(0, 0, c.width, c.height);
          g.drawImage(im, 0, 0, c.width, c.height);
          return g.getImageData(0, 0, c.width, c.height).data;
        }
        const a = draw();
        im.src = "data:image/svg+xml," + encodeURIComponent(svg);
        await im.decode();
        const b = draw();
        let sum = 0,
          err = 0,
          visible = 0;
        for (let i = 0; i < a.length; i += 4) {
          const aa = a[i + 3] / 255,
            ab = b[i + 3] / 255;
          if (!aa && !ab) continue;
          visible++;
          let d = 0;
          for (let j = 0; j < 3; j++)
            for (const bg of name === "monograma" ? [255, 255] : [0, 255])
              d += Math.abs(aa * (a[i + j] - bg) - ab * (b[i + j] - bg));
          sum += d / 6;
          if (d / 6 > 40) err++;
        }
        return {
          mae: +(sum / visible).toFixed(3),
          badPct: +((100 * err) / visible).toFixed(2),
        };
      },
      { source, svg, name },
    );
    // The single-ink workflow removes white intentionally. Evaluate it
    // over white, and evaluate all color logos over both black and white.
    expect(result.mae, name).toBeLessThan(
      ["filigrana", "mini", "jpeg", "trama", "tipografia"].includes(name)
        ? 15
        : 4,
    );
    const row = {
      name,
      ...result,
      bytes: Buffer.byteLength(svg),
      nodes: Number(footer.match(/(\d+) nodes/)?.[1]),
      engine: footer.match(/(\w+) · \d+ ms/)?.[1],
      ms: Number(footer.match(/(\d+) ms/)?.[1]),
    };
    console.log(row.name, row.mae, row.badPct, row.nodes, row.engine, row.ms);
    rows.push(row);
  }
  // Check scale separately so timings and pixel metrics keep the same basis.
  for (const width of [160, 960, 1920]) {
    for (const name of ["suave", "mixto", "radial"] as const) {
      const png = await page.evaluate(makeLogo, { name, width });
      const filename = name + width + ".png";
      await page.locator("input[type=file]").setInputFiles({
        name: filename,
        mimeType: "image/png",
        buffer: Buffer.from(png.split(",")[1], "base64"),
      });
      await expect(page.locator(".file-preview strong")).toHaveText(filename);
      await expect(
        page.locator(name === "radial" ? "radialGradient" : "linearGradient"),
      ).toHaveCount(1);
    }
  }
  await writeFile(dir + "/metrics.json", JSON.stringify(rows, null, 2));
});
