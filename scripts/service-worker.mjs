import { readdir, readFile, writeFile } from "node:fs/promises";
import { createHash } from "node:crypto";
async function files(dir) {
  const out = [];
  for (const e of await readdir(dir, { withFileTypes: true })) {
    const p = dir + "/" + e.name;
    if (e.isDirectory()) out.push(...(await files(p)));
    else if (e.name !== "sw.js") out.push(p);
  }
  return out;
}
const entries = await files("dist");
const hash = createHash("sha256");
hash.update(await readFile("scripts/service-worker.mjs"));
for (const p of entries) hash.update(await readFile(p));
const version = "js-vector-" + hash.digest("hex").slice(0, 16);
const urls = entries.map((p) => "./" + p.slice(5));
await writeFile(
  "dist/sw.js",
  `const CACHE=${JSON.stringify(version)};const FILES=${JSON.stringify(urls)};
self.addEventListener('install',e=>{e.waitUntil(caches.open(CACHE).then(c=>c.addAll(FILES)));});
self.addEventListener('activate',e=>{e.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(k=>k.startsWith('js-vector-')&&k!==CACHE).map(k=>caches.delete(k)))));});
self.addEventListener('fetch',e=>{const u=new URL(e.request.url);if(e.request.method!=='GET'||u.origin!==location.origin||!u.pathname.startsWith(new URL(self.registration.scope).pathname))return;e.respondWith((async()=>{const cached=await caches.match(e.request,{cacheName:CACHE,ignoreVary:true});if(cached)return cached;try{return await fetch(e.request);}catch(err){if(e.request.mode==='navigate')return (await caches.match('./index.html',{cacheName:CACHE}));throw err;}})());});
`,
);
console.log("Offline cache:", version, urls.length, "assets");
