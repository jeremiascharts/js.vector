import { readFile, readdir, writeFile } from "node:fs/promises";
const lock = JSON.parse(await readFile("package-lock.json", "utf8"));
const inventory = [];
let notices =
  "js.vector — Third-party notices\n\nRasterTrace components: bradsec/rastertrace @ da5510e4570796b1a09b391fd456de74c5b3fefc\nReused: WASM wrapper/binary and color, quantization, palette and filter utilities.\nModified only JS import URLs and provenance comments. No upstream UI, branding, analytics or service worker reused.\n\n" +
  (await readFile("src/vendor/RASTERTRACE_LICENSE", "utf8")) +
  "\n\n" +
  (await readFile("public/WASM_NOTICES.txt", "utf8"));
for (const [path, pkg] of Object.entries(lock.packages)) {
  if (!path || !path.startsWith("node_modules/")) continue;
  inventory.push({
    name: path.replace(/^.*node_modules\//, ""),
    version: pkg.version,
    license: pkg.license,
    development: !!pkg.dev,
  });
  if (pkg.dev) continue;
  const files = await readdir(path);
  let license = "";
  for (const file of files.filter((f) =>
    /^licen[sc]e(?:\.|$)|^copying(?:\.|$)/i.test(f),
  ))
    try {
      license += "\n" + (await readFile(path + "/" + file, "utf8"));
    } catch {
      /* Directory: no license text. */
    }
  if (!license && path.endsWith("/clipper-lib")) {
    const js = await readFile(path + "/clipper.js", "utf8");
    license = js.slice(0, js.indexOf("(function")) || js.slice(0, 9000);
  }
  if (!license) throw new Error("Missing runtime license: " + path);
  notices +=
    "\n\n" +
    "=".repeat(70) +
    "\n" +
    path +
    " " +
    pkg.version +
    " (" +
    pkg.license +
    ")\n" +
    license;
}
await writeFile(
  "DEPENDENCY_LICENSES.json",
  JSON.stringify(inventory, null, 2) + "\n",
);
await writeFile("public/THIRD_PARTY_NOTICES.txt", notices);
console.log(
  "Inventoried",
  inventory.length,
  "packages; included runtime license texts.",
);
