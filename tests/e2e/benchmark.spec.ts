import { test, expect } from "@playwright/test";
import { fixtureNames, fixture, png } from "../fixtures";
import { readFile, writeFile } from "node:fs/promises";
test("measure engines on reproducible synthetic fixtures", async ({
  page,
}, info) => {
  test.skip(
    !process.env.JV_BENCH || info.project.name !== "chromium",
    "Opt-in benchmark: JV_BENCH=1, Chromium",
  );
  test.setTimeout(240000);
  await page.addInitScript(() => localStorage.setItem("jv-lang", "en"));
  await page.goto("./");
  await expect(
    page.getByText("Vectorization complete", { exact: true }),
  ).toBeVisible();
  const results = [];
  for (const engine of ["vtracer", "imagetracer", "vtracer-mono"])
    for (const name of fixtureNames) {
      const source = fixture(name);
      if (
        engine === "vtracer-mono" &&
        !Array.from(
          { length: source.width * source.height },
          (_, i) => i * 4,
        ).some(
          (i) =>
            source.data[i + 3] > 127 &&
            source.data[i] * 0.2126 +
              source.data[i + 1] * 0.7152 +
              source.data[i + 2] * 0.0722 <
              128,
        )
      ) {
        results.push({
          engine,
          fixture: name,
          resolution: source.width,
          expectedEmpty: true,
        });
        continue;
      }
      await page
        .locator("input[type=file]")
        .setInputFiles({
          name: name + ".png",
          mimeType: "image/png",
          buffer: Buffer.from(png(source)),
        });
      await expect(
        page.getByText("Image imported. Ready to trace.", { exact: true }),
      ).toBeVisible();
      await page
        .getByRole("combobox", { name: "Engine", exact: true })
        .selectOption(engine === "imagetracer" ? "imagetracer" : "vtracer");
      await page
        .getByRole("button", {
          name: engine === "vtracer-mono" ? "B&W" : "Color",
          exact: true,
        })
        .click();
      await page
        .getByRole("button", { name: "Trace image", exact: true })
        .click();
      await expect(
        page.getByText("Vectorization complete", { exact: true }),
      ).toBeVisible();
      const stats = await page.locator(".technical-stats").innerText();
      const time = Number(stats.match(/· (\d+) ms/)?.[1]);
      const nodes = Number(stats.match(/(\d+) nodes/)?.[1]);
      await page.getByRole("button", { name: "Export", exact: true }).click();
      await page
        .getByRole("combobox", { name: "Format", exact: true })
        .selectOption("svg");
      const event = page.waitForEvent("download");
      await page.getByRole("button", { name: "Download", exact: true }).click();
      const file = await event;
      const svg = (await readFile((await file.path())!)).toString();
      const measured = await page.evaluate(
        async ({ svg, pixels, w, mono }) => {
          const image = new Image();
          image.src =
            "data:image/svg+xml;charset=utf-8," + encodeURIComponent(svg);
          await image.decode();
          const canvas = document.createElement("canvas");
          canvas.width = canvas.height = w;
          canvas.getContext("2d")!.drawImage(image, 0, 0, w, w);
          const actual = canvas.getContext("2d")!.getImageData(0, 0, w, w).data;
          let union = 0,
            intersection = 0,
            error = 0;
          for (let i = 0; i < pixels.length; i += 4) {
            const expected =
              pixels[i + 3] >= 128 &&
              (!mono ||
                pixels[i] * 0.2126 +
                  pixels[i + 1] * 0.7152 +
                  pixels[i + 2] * 0.0722 <
                  128);
            const got = actual[i + 3] >= 128;
            if (expected || got) union++;
            if (expected && got) {
              intersection++;
              for (let k = 0; k < 3; k++)
                error += Math.abs(actual[i + k] - (mono ? 0 : pixels[i + k]));
            }
          }
          const xml = new DOMParser().parseFromString(svg, "image/svg+xml");
          return {
            iou: union ? intersection / union : 1,
            rgbMAE: intersection ? error / (intersection * 3) : 0,
            paths: xml.querySelectorAll("path").length,
          };
        },
        {
          svg,
          pixels: Array.from(source.data),
          w: source.width,
          mono: engine === "vtracer-mono",
        },
      );
      results.push({
        engine,
        fixture: name,
        resolution: source.width,
        ms: time,
        nodes,
        svgBytes: Buffer.byteLength(svg),
        ...measured,
      });
    }
  for (const engine of ["vtracer", "imagetracer"])
    for (const resolution of [800, 1600]) {
      const source = fixture("multilayer", resolution);
      await page
        .locator("input[type=file]")
        .setInputFiles({
          name: `large-${resolution}.png`,
          mimeType: "image/png",
          buffer: Buffer.from(png(source)),
        });
      await expect(
        page.getByText("Image imported. Ready to trace.", { exact: true }),
      ).toBeVisible();
      await page
        .getByRole("combobox", { name: "Engine", exact: true })
        .selectOption(engine);
      await page.getByRole("button", { name: "Color", exact: true }).click();
      await page
        .getByRole("button", { name: "Trace image", exact: true })
        .click();
      await expect(
        page.getByText("Vectorization complete", { exact: true }),
      ).toBeVisible();
      const stats = await page.locator(".technical-stats").innerText();
      results.push({
        engine,
        fixture: "multilayer-large",
        resolution,
        ms: Number(stats.match(/· (\d+) ms/)?.[1]),
        nodes: Number(stats.match(/(\d+) nodes/)?.[1]),
      });
    }
  await writeFile(
    "docs/benchmarks.json",
    JSON.stringify(
      {
        date: "2026-12-14",
        browser: info.project.name,
        platform: process.platform,
        arch: process.arch,
        results,
      },
      null,
      2,
    ),
  );
  expect(
    results
      .filter((r) => r.fixture === "letter")
      .every((r) => "iou" in r && Number(r.iou) > 0.9),
  ).toBe(true);
});
