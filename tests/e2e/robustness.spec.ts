import { test, expect } from "@playwright/test";
import { fixture, png } from "../fixtures";
import { writeFile } from "node:fs/promises";
test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("jv-lang", "en"));
  await page.goto("./");
  await expect(
    page.getByText("Vectorization complete", { exact: true }),
  ).toBeVisible();
});
test("paste and drag-and-drop use validated local raster files", async ({
  page,
}) => {
  const bytes = Array.from(png(fixture("circle")));
  for (const type of ["paste", "drop"]) {
    await page.evaluate(
      ({ bytes, type }) => {
        const transfer = new DataTransfer();
        transfer.items.add(
          new File([new Uint8Array(bytes)], type + ".png", {
            type: "image/png",
          }),
        );
        if (type === "paste") {
          // Firefox discards files passed to the synthetic ClipboardEvent constructor.
          // Supply the DataTransfer on this test event only. Native OS paste still depends on browser permissions.
          const event = new ClipboardEvent("paste", {
            clipboardData: transfer,
            bubbles: true,
            cancelable: true,
          });
          if (!event.clipboardData?.files.length)
            Object.defineProperty(event, "clipboardData", { value: transfer });
          document.dispatchEvent(event);
        } else
          document
            .querySelector(".app")!
            .dispatchEvent(
              new DragEvent("drop", {
                dataTransfer: transfer,
                bubbles: true,
                cancelable: true,
              }),
            );
      },
      { bytes, type },
    );
    await expect(
      page.getByText("Image imported. Ready to trace."),
    ).toBeVisible();
    await expect(page.locator(".file-preview strong")).toHaveText(
      type + ".png",
    );
  }
});
test("JPEG, WebP and BMP decoding", async ({ page }) => {
  const images = await page.evaluate(() => {
    const c = document.createElement("canvas");
    c.width = c.height = 64;
    const g = c.getContext("2d")!;
    g.fillStyle = "white";
    g.fillRect(0, 0, 64, 64);
    g.fillStyle = "black";
    g.fillRect(15, 15, 30, 30);
    return ["image/jpeg", "image/webp"].map((type) => ({
      type,
      url: c.toDataURL(type),
    }));
  });
  for (const { type, url } of images) {
    const bytes = Buffer.from(url.split(",")[1], "base64");
    await page
      .locator("input[type=file]")
      .setInputFiles({
        name: type.split("/")[1],
        mimeType: type,
        buffer: bytes,
      });
    await expect(page.locator(".file-preview strong")).toHaveText(
      type.split("/")[1],
    );
  }
  const bmp = Buffer.alloc(54 + 16 * 16 * 3);
  bmp.write("BM");
  bmp.writeUInt32LE(bmp.length, 2);
  bmp.writeUInt32LE(54, 10);
  bmp.writeUInt32LE(40, 14);
  bmp.writeInt32LE(16, 18);
  bmp.writeInt32LE(16, 22);
  bmp.writeUInt16LE(1, 26);
  bmp.writeUInt16LE(24, 28);
  bmp.fill(200, 54);
  await page
    .locator("input[type=file]")
    .setInputFiles({ name: "sample.bmp", mimeType: "image/bmp", buffer: bmp });
  await expect(page.locator(".file-preview strong")).toHaveText("sample.bmp");
});
test("heavy work can be cancelled while controls remain responsive", async ({
  page,
}, info) => {
  test.skip(
    info.project.name.includes("mobile"),
    "Desktop stress size; mobile uses same worker cancellation implementation",
  );
  await page
    .locator("input[type=file]")
    .setInputFiles({
      name: "noise.png",
      mimeType: "image/png",
      buffer: Buffer.from(png(fixture("noise", 2000))),
    });
  await expect(page.getByText("Image imported. Ready to trace.")).toBeVisible();
  await page.getByRole("button", { name: "Trace image", exact: true }).click();
  await page.getByRole("button", { name: "Toggle theme" }).click();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
  await page.locator(".processing button").press("Enter");
  await expect(
    page.getByText("Operation cancelled.", { exact: true }),
  ).toBeVisible();
  await expect.poll(() => page.workers().length).toBe(0);
  await page.getByRole("button", { name: "Load sample", exact: true }).click();
  await expect(
    page.getByText("Vectorization complete", { exact: true }),
  ).toBeVisible();
});
test("workers terminate and retained JS heap stays bounded across repeated traces", async ({
  page,
  context,
}, info) => {
  test.skip(
    info.project.name !== "chromium",
    "CDP heap measurement is Chromium-specific",
  );
  const cdp = await context.newCDPSession(page);
  await cdp.send("HeapProfiler.collectGarbage");
  const baseline = await cdp.send("Runtime.getHeapUsage");
  for (let i = 0; i < 12; i++) {
    await page
      .getByRole("button", { name: "Trace image", exact: true })
      .click();
    await expect(page.locator(".processing")).not.toBeVisible();
    await expect.poll(() => page.workers().length).toBe(0);
  }
  await cdp.send("HeapProfiler.collectGarbage");
  const after = await cdp.send("Runtime.getHeapUsage");
  const growth = after.usedSize - baseline.usedSize;
  expect(growth).toBeLessThan(20 * 1024 * 1024);
  await writeFile(
    "docs/memory.json",
    JSON.stringify(
      {
        scope:
          "Chromium main-thread retained JS heap; excludes native/WASM peak memory",
        iterations: 12,
        baseline,
        after,
        growthBytes: growth,
        activeWorkers: page.workers().length,
      },
      null,
      2,
    ),
  );
});
