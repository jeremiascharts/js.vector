/* global navigator, caches */
import { createHash } from "node:crypto";
import http from "node:http";
import { setTimeout as delay } from "node:timers/promises";
async function waitForState(page, predicate, arg) {
  const end = Date.now() + 30000;
  while (!(await page.evaluate(predicate, arg))) {
    if (Date.now() > end)
      throw new Error("Timeout checking " + predicate.toString());
    await delay(75);
  }
}
import { readFile } from "node:fs/promises";
import { extname } from "node:path";
import assert from "node:assert/strict";
import { chromium } from "@playwright/test";
let release = 1;
const index = await readFile("dist/index.html", "utf8");
const updated = index.replace(
  "<head>",
  '<head><meta name="release" content="second">',
);
const digest = (html) => createHash("sha256").update(html).digest("base64");
const server = http.createServer(async (req, res) => {
  if (req.url === "/observer") {
    res.writeHead(200, { "Content-Type": "text/html" });
    res.end("<title>Cache observer</title>");
    return;
  }
  const file =
    new URL(req.url, "http://localhost").pathname.replace(
      /^\/js.vector\//,
      "",
    ) || "index.html";
  if (!/^[a-z0-9._/-]+$/i.test(file) || file.includes(".."))
    return res.writeHead(400).end();
  try {
    let body = await readFile("dist/" + file);
    if (file === "index.html" && release === 2) body = Buffer.from(updated);
    if (file === "sw.js" && release === 2)
      body = Buffer.from(
        body
          .toString()
          .replace(digest(index), digest(updated))
          .replace("js-vector-", "js-vector-updated-"),
      );
    const mime = {
      ".wasm": "application/wasm",
      ".js": "application/javascript",
      ".css": "text/css",
      ".html": "text/html",
      ".svg": "image/svg+xml",
      ".webmanifest": "application/manifest+json",
    };
    res.writeHead(200, {
      "Content-Type": mime[extname(file)] || "text/plain",
      "Cache-Control":
        file === "index.html" ? "public, max-age=600" : "no-store",
    });
    res.end(body);
  } catch {
    res.writeHead(404).end();
  }
});
await new Promise((r) => server.listen(0, "127.0.0.1", r));
const url = "http://127.0.0.1:" + server.address().port + "/js.vector/";
const browser = await chromium.launch();
try {
  const context = await browser.newContext();
  const page = await context.newPage();
  await page.goto(url);
  await page.evaluate(() => navigator.serviceWorker.ready);
  await waitForState(
    page,
    async () =>
      (await navigator.serviceWorker.ready).active?.state === "activated",
  );
  await page.reload();
  await waitForState(
    page,
    () => navigator.serviceWorker.controller?.state === "activated",
  );
  await page.waitForSelector("[data-testid=artwork] path");
  const keys = await page.evaluate(async () => {
    await caches.open("other-application");
    return caches.keys();
  });
  release = 2;
  await page.evaluate(async () => {
    const r = await navigator.serviceWorker.ready;
    await r.update();
  });
  await waitForState(
    page,
    async () => !!(await navigator.serviceWorker.getRegistration()).waiting,
  );
  const pending = await page.evaluate(() => caches.keys());
  assert.equal(pending.length, 3);
  // Reopening a controlled page immediately can keep the old worker alive.
  // Observe completion through the new release's activation work. Another
  // tab can miss the transient waiting state even when the first saw it.
  const observer = await context.newPage();
  await observer.goto(new URL("/observer", url).href);
  const previous = keys.find((k) => k.startsWith("js-vector-"));
  assert(previous);
  await page.close();
  await waitForState(
    observer,
    async ({ scope, previous }) => {
      const reg = await navigator.serviceWorker.getRegistration(scope);
      return (
        reg?.active?.state === "activated" &&
        !reg.waiting &&
        !(await caches.keys()).includes(previous)
      );
    },
    { scope: url, previous },
  );
  const after = await observer.evaluate(() => caches.keys());
  console.log({ keys, pending, after });
  assert.equal(after.length, 2);
  assert(after.includes("other-application"));
  assert(after.some((k) => k.startsWith("js-vector-updated-")));
  assert(!after.includes(keys.find((k) => k.startsWith("js-vector-"))));
  const next = await context.newPage();
  await context.setOffline(true);
  await next.goto(url);
  assert.equal(
    await next.locator('meta[name="release"]').count(),
    1,
    "Stale HTML after offline update",
  );
  await next.goto(url + "index.html");
  assert.equal(
    await next.locator('meta[name="release"]').count(),
    1,
    "Stale index.html after offline update",
  );
  await next.reload();
  await next.waitForSelector("[data-testid=artwork] path");
  console.log({ keys, pending, after, offlineAfterUpgrade: true });
} finally {
  await browser.close();
  server.close();
}
