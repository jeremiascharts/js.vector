# Third-party provenance and licensing

The complete redistribution notices ship in [public/THIRD_PARTY_NOTICES.txt](public/THIRD_PARTY_NOTICES.txt), accessible from the editor. [DEPENDENCY_LICENSES.json](DEPENDENCY_LICENSES.json) inventories both development and runtime npm dependencies at locked versions. `npm run licenses` regenerates the npm inventory and assembles runtime license texts, including transitive dependencies; the RasterTrace WASM dependency notices are retained verbatim.

| Component | License | Use |
|---|---|---|
| RasterTrace | MIT | `src/vendor/{quantize,color,filters,raster,palette}.js`, WASM wrapper and binary; source commit `da5510e4570796b1a09b391fd456de74c5b3fefc` |
| VTracer 1.0.0-alpha.4 | MIT | Color and binary vectorization inside bundled WASM |
| visioncortex | MIT OR Apache-2.0, MIT option | VTracer geometry |
| flo_curves | Apache-2.0 | Curve fitting in the WASM dependency tree |
| wasm-bindgen and other Rust dependencies | See WASM_NOTICES.txt | Binding/runtime; MIT, Apache-2.0, BSD and Unicode notices included |
| ImageTracerJS 1.2.6 | Unlicense | Alternative JS tracer |
| clipper-lib 6.4.2 | Boost Software License 1.0 | Integer polygon Boolean and offset operations; npm's label `BSL` means **Boost**, not Business Source License |
| svgpath 2.7.2 | MIT | Parse/normalize/transform path coordinates |
| React / React DOM / scheduler | MIT | Interface |
| lucide-react | ISC + Feather-derived MIT notices | Icons |
| pdf-lib and dependencies | MIT | Local vector/raster PDF generation |
| fflate | MIT | ZIP and PNG test compression |

RasterTrace JS files were adapted only to normalize import URLs for bundling and add provenance comments; unused exports are tree-shaken. The source/compiled WASM binding is copied unmodified. Its Rust source and lockfile accompany the binary in `wasm/`. No RasterTrace branding or proprietary UI/assets are included. The sample mountain drawing, app icon and T-shirt mockup were authored for js.vector.

The WASM file is versioned alongside its generated JS wrapper and verified byte-for-byte after bundling (`npm run verify:dist`). Rebuild using the toolchain instructions in DEPLOYMENT.md; do not swap binary and binding versions independently.

## Potrace and GPL analysis

[Potrace](https://potrace.sourceforge.net/) is GPL-2.0-or-later, with separate commercial licensing available. Compiling GPL code to WebAssembly and serving it to browsers does not erase redistribution obligations: the binary is delivered to users. Corresponding source, notices and applicable GPL terms must be supplied; a closely linked combined program may need GPL-compatible distribution of the combined work. Worker boundaries or WASM are not automatic licensing exemptions. See the [FSF GPL FAQ](https://www.gnu.org/licenses/gpl-faq.html), [FSF explanation of browser-delivered programs](https://static.fsf.org/nosvn/bulletin/FSF_Bulletin_Fall_2021.pdf) and [OSI linking discussion](https://opensource.org/faq).

**Potrace/GPL code is not included in js.vector.** VTracer binary mode provides the measured monochrome implementation, avoiding this distribution complication while retaining an MIT application. Clipper2 was evaluated under Boost; the established JS port of Clipper 6.4.2 provides the required operations without another WASM build or cross-origin requirement. The app does not claim to ship Clipper2.

License review is tied to the locked dependencies and the named upstream commit. Updating dependencies requires regenerating the inventory and reviewing changed license text and transitive dependencies.

The single-ink profile uses fit-curve 0.2.0 (MIT, Volker Poplawski). Its license ships in THIRD_PARTY_NOTICES.txt.
