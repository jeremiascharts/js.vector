/* global navigator, caches */
import http from "node:http";
import { readFile } from "node:fs/promises";
import { extname } from "node:path";
import assert from "node:assert/strict";
import { chromium } from "@playwright/test";
let release = 1;
const server = http.createServer(async (req, res) => {
  const file =
    new URL(req.url, "http://localhost").pathname.replace(
      /^\/js.vector\//,
      "",
    ) || "index.html";
  if (!/^[a-z0-9._/-]+$/i.test(file) || file.includes(".."))
    return res.writeHead(400).end();
  try {
    let body = await readFile("dist/" + file);
    if (file === "sw.js" && release === 2)
      body = Buffer.from(
        body.toString().replace("js-vector-", "js-vector-updated-"),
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
      "Cache-Control": "no-store",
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
  await page.reload();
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
  await page.waitForFunction(
    async () => !!(await navigator.serviceWorker.getRegistration()).waiting,
  );
  const pending = await page.evaluate(() => caches.keys());
  assert.equal(pending.length, 3);
  await page.close();
  const next = await context.newPage();
  await next.goto(url);
  // Navigation can commit before the new worker finishes its activate handler.
  // Inspect activation and cache names in one snapshot, including on slow runners.
  const previous = keys.find((k) => k.startsWith("js-vector-"));
  assert(previous);
  let after = [];
  for (let i = 0; i < 200; i++) {
    const state = await next.evaluate(async () => {
      const reg = await navigator.serviceWorker.ready;
      return {
        active: reg.active?.state,
        waiting: !!reg.waiting,
        names: await caches.keys(),
      };
    });
    after = state.names;
    if (
      state.active === "activated" &&
      !state.waiting &&
      after.length === 2 &&
      !after.includes(previous)
    )
      break;
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  console.log({ keys, pending, after });
  assert.equal(after.length, 2);
  assert(after.includes("other-application"));
  assert(after.some((k) => k.startsWith("js-vector-updated-")));
  assert(!after.includes(keys.find((k) => k.startsWith("js-vector-"))));
  await context.setOffline(true);
  await next.reload();
  await next.waitForSelector("[data-testid=artwork] path");
  console.log({ keys, pending, after, offlineAfterUpgrade: true });
} finally {
  await browser.close();
  server.close();
}
