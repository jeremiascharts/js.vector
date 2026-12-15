# Changelog

## 2026-12-15 — Automatic artwork tracing

- Recover up to 64 solid paints, guard close pastels, retain sharp single ink and use a second palette estimate for compressed artwork and thin marks.
- Fit linear and radial gradients, including multiple fills, in the local worker. Preserve them in SVG and vector PDF. Reopen generated gradient SVGs and use each fill as a flat ink in Cut Studio.
- Added 24 original logo studies, scale checks, color regression thresholds, PDF shading checks and an SVG round-trip test across browsers.

## 1.0.0 — 2026-12-14

- Added bilingual, dark/light, responsive editor with Vector Studio, Cut Studio, Print & Cut and raster DTF/Sublimation preparation.
- Added local PNG/JPEG/WebP/BMP import, paste/drop, VTracer WASM and ImageTracerJS workers, color/gray/mono preprocessing, palettes, adjustable presets and comparison modes.
- Added physical geometry, mirroring, rotation, offsets, cleanup, optional unions/subtraction, weeding boxes, shared manual alignment marks, sheet layout and bounded diagnostics.
- Added real SVG, DXF R14, vector PDF, print PDF, transparent PNG with DPI metadata and aligned layer ZIP exports.
- Added cancellation, resource budgets, offline atomic release caches, file validation, restricted internal SVG generation and local license notices.
- Added reproducible synthetic fixtures, geometry/export tests, cross-browser/mobile integration tests, measured engine comparison and deployment workflow.
- Added restricted SVG import, physical scaling, detection of mirrored js.vector exports and an offline upgrade test.
- Physical cutter validation, proprietary registration, arbitrary multi-design nesting, unrestricted SVG import and manual node editing remain outside this release.
