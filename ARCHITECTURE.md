# Architecture

## Runtime and data flow

`File / clipboard / drop → signature validation → browser image decoder → RGBA → disposable Worker → quantization / VTracer WASM or ImageTracerJS → normalized path document → preview / palette edits → disposable geometry Worker → physical document → exporter`.

- `src/types.ts`: the compact document model (`width`, `height`, ordered filled paths). Traced coordinates are pixels. Physical export/cut coordinates are millimeters. Cut markers have explicit roles and are retained in all individual layer exports.
- `src/engine.ts`, `pixels.ts`: local preprocessing, optional median/mode smoothing, RasterTrace quantizer, VTracer or ImageTracerJS adapter. There is no invented numeric progress; Worker stages describe actual work.
- `src/worker.ts`, `worker-client.ts`: each job owns a Worker. Cancellation, completion, errors and the 120-second job timeout terminate it, releasing its WASM instance. Transferable RGBA buffers avoid an extra postMessage copy. No SharedArrayBuffer, threads or cross-origin isolation.
- `src/geometry.ts`: adaptive subdivision of C/Q curves, integer Clipper operations at 10,000 units/mm, winding-aware holes, normalization, configurable cleanup, offsets, physical transforms, copy layout and diagnostics. Curves are retained where operations permit. Cross-layer subtraction is opt-in, so intentional stacking is not silently removed.
- `src/export.ts`: SVG generation, R14 LWPOLYLINE DXF with Y inversion and mm header, dynamically loaded PDF/ZIP, Canvas antialiasing and PNG pHYs DPI metadata. SVGs are constructed from validated internal geometry and colors, not inserted from user SVG strings.
- `src/App.tsx`: editor, four modules, source/result state, palettes, responsive panels, English/Spanish labels, keyboard shortcuts, focus-confined export/help dialogs. Geometry settings debounce for 200 ms; optional automatic retracing debounces for 450 ms. Process IDs prevent stale jobs replacing newer imports.
- `src/svg-import.ts` rebuilds the supported subset of SVG as a VectorDoc, normalizes the viewBox origin and converts physical lengths to mm. Only retracing, Original view and raster printing use the regenerated preview.
- `src/import.ts`: signature validation, decoded dimension limits, object-URL lifetime, local original demo raster. Pasting is event-based and only possible when the browser exposes image clipboard data.

## Print preparation

Print & Cut traces a black/white alpha mask; shapes are unioned and holes omitted for an exterior silhouette. Positive offsets become borders. Layout positions and image transforms are shared between preview, PNG and PDF. The exported cut file never embeds the raster. DTF supports several raster sources with a common width and a grid sized to the tallest design. It uses a bounding rectangle only for layout; its ZIP contains print data and instructions, not a fabricated cut contour.

## Performance boundaries

Full tracing refuses data outside a 4–16 MP device budget or 4096 px per side. Preview explicitly downsamples to <=800 px; it is not presented as full resolution. Raster import is capped at 32 MP / 16,384 px per side / 64 MiB; PNG export is capped at 32 MP / 16,384 px per side to protect Canvas memory. File count is not metered. Node overlays are limited to 2,000 anchors, with full document metrics shown separately. Diagnostics are computational checks, not machine/material certification.

## Production and offline updates

Vite base is `/js.vector/`. `new URL('./worker.ts', import.meta.url)` and `?url` WASM imports emit hashed local assets. A build-generated service worker precaches the complete release, including PDF/ZIP chunks and WASM. Cache IDs hash all assets and the worker-generation script. Installation succeeds atomically or the old version remains. No `skipWaiting` / `clients.claim`: active tabs stay on their matching release until closed; the next activation removes only old js.vector caches. Static cache matching ignores server `Vary` differences (e.g. Vite's Origin header) while retaining same-origin and scope restrictions.

## Reused code

RasterTrace commit `da5510e4570796b1a09b391fd456de74c5b3fefc`, MIT: WASM wrapper, compiled VTracer and pure image helpers. Its application UI, site branding and service worker were not reused. Full provenance and license texts are included. Rust source and Cargo.lock are in `wasm/`; release builds reuse the verified binary and do not need a Rust compiler.
