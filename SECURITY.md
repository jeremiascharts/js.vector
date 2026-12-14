# Security and privacy

Images stay in browser memory. There is no upload endpoint, account, analytics, telemetry, database, cloud inference or network image processing. Conversion requests do not contain image data. Production requests load same-origin application assets only; cached releases also operate offline. Source/help links are user-initiated navigation.

PNG/JPEG/WebP/BMP imports are checked by signature and decoded by the browser. Unsupported inputs, including **all SVG imports**, are rejected before display. Therefore imported SVG scripts, event handlers, foreignObject, external references and XML entities never enter the vector DOM. This release deliberately does not claim a general SVG sanitizer/importer. Engine-created paths are parsed into a restricted internal document, validated for finite bounded coordinates, normalized with svgpath and emitted by the application's own serializer. Colors are six-digit hex.

The HTML includes CSP: self-only scripts (with `wasm-unsafe-eval` for WASM), Workers and connections; no objects; image data/blob URLs only in addition to self; inline styles are needed for geometry/view state. No runtime `eval` or external CDN imports. Raster originals enter only `<img>`/`<image>` or Canvas, never HTML markup. Filenames are sanitized before download.

Resource limits protect against excessive decoded pixels and export canvases. Tracing and geometry workers are terminable; a 120-second watchdog limits runaway jobs. Blob URLs for prior sources are revoked on replacement and unmount; download URLs are revoked after 30 seconds. Workers are terminated after jobs. Only language/theme preferences use localStorage. The service-worker cache contains application code, license files and icons, **not imported images or exported designs**.

The versioned cache installs atomically, retains the old release while old tabs remain, and deletes only js.vector caches on activation. GitHub Pages cannot provide custom COOP/COEP; the app does not require them.

The file signature check does not replace browser decoder security. Keep browsers updated. Mathematical diagnostics have explicit bounds; very complex intersections are flagged as unchecked. Processing failures leave an error rather than certifying the file. Report a reproducible issue without uploading private artwork to the public repository; use a synthetic fixture when possible.
