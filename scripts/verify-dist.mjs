import { readFile, readdir } from "node:fs/promises";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
const html = await readFile("dist/index.html", "utf8"),
  sw = await readFile("dist/sw.js", "utf8");
assert(html.includes("/js.vector/assets/"));
assert(!html.includes("/src/"));
assert(!/https?:\/\/[^"']+\.(js|css)/.test(html));
const assets = await readdir("dist/assets");
const wasm = assets.find((x) => x.endsWith(".wasm"));
assert(wasm);
const a = await readFile("src/vendor/rastertrace_wasm_bg.wasm"),
  b = await readFile("dist/assets/" + wasm);
assert(a.equals(b));
for (const f of assets)
  assert(sw.includes("./assets/" + f), "Offline cache missing " + f);
assert(sw.includes("ignoreVary:true"));
assert(!sw.includes("skipWaiting"));
assert(!sw.includes("clients.claim"));
assert(sw.includes("k.startsWith('js-vector-')"));
assert(
  (await readFile("dist/THIRD_PARTY_NOTICES.txt", "utf8")).includes(
    "Boost Software License",
  ),
);
console.log(
  "Verified Pages base, local assets, atomic offline cache and WASM sha256:",
  createHash("sha256").update(b).digest("hex"),
);
