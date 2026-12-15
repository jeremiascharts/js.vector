# js.vector

A free, private raster-to-vector and fabrication preparation app. English / español. Runs entirely in your browser, including offline after the application has been cached. No accounts, uploads, tracking, subscriptions or conversion quotas.

**App:** https://jeremiascharts.github.io/js.vector/  
**Source:** https://github.com/jeremiascharts/js.vector

![Vector Studio](docs/screenshots/chromium-vector.png)

## Use / Uso

1. Import PNG, JPEG, WebP or browser-compatible BMP, drop a file, or paste an image. You can also open simple SVG files and proceed directly to step 3.
2. Tracing starts on import. Select **SVG** by the zoom controls to download the full-resolution result. Settings and manual retracing are optional.
3. Compare the original and result. Edit, merge, hide or isolate color layers.
4. Open **Cut Studio**. Set physical width and material. HTV initially mirrors the design; disable mirroring in the cutter software if the exported filename says `MIRRORED`.
5. Set sheet, margin, copies, optional offsets, unions, alignment marks and weeding boxes. Read the diagnostics.
6. Export SVG, DXF, vector PDF, transparent PNG, or ZIP with aligned color layers.

**Print & Cut** keeps the original raster, traces its alpha silhouette and generates a separate cut contour with configurable offset and white border. **DTF / Sublimation** lays out raster designs without requiring tracing, removes a background color and exports transparent PNG / printable PDF. A simple original T-shirt mockup is included.

SVG / DXF from Cut Studio contain only geometry. PNG DPI metadata and physical PDF page sizes are written explicitly. Print & Cut registration is **not** a proprietary Cricut/Silhouette registration system.

## Development

Node 24+, npm, modern browser:

```sh
npm ci
npm run dev
# http://127.0.0.1:5173/js.vector/
npm run lint
npm run typecheck
npm test
npm run licenses
npm run build
npm run verify:dist
npx playwright install chromium firefox webkit
npm run test:e2e
npm run preview
```

The release uses TypeScript, React, Vite, a single-threaded VTracer WASM binary in disposable Web Workers, ImageTracerJS, Clipper, svgpath, pdf-lib and fflate. Everything is bundled; there are no production CDN imports.

## Scope and limits

This is an initial functional release, not a complete replacement for a manual vector editor or RIP. Mathematical checks do not certify physical cut quality. Test dimensions, material, weeding and registration in the actual cutter software and on scrap material before production.

- Simple SVG import preserves physical scale for closed paths, sharp rectangles, polygons, circles and ellipses with solid fills. A matching viewBox and page aspect ratio are required. Scripts, styles, transforms, external content, strokes (except the js.vector weeding box), arbitrary gradients and even-odd fills are rejected. For print or retracing, SVG uses a regenerated preview of up to 1600 px per side. Vector export retains the original geometry.
- When reopening a mirrored js.vector SVG, its title marker prevents an automatic second HTV flip. This cannot detect mirrored artwork in arbitrary files. A previously exported cut sheet includes the margins and marks as geometry. Check the sheet size before laying it out again.
- Trace budgets: 4–16 MP depending on device information; maximum 4096 px per side. Quick preview uses at most 800 px. Large original imports up to 32 MP / 64 MiB can still be previewed or prepared for raster printing within export limits.
- Alpha is binary for tracing (50% cutoff); the original raster retains partial transparency for print.
- Node view displays at most 2,000 real path anchors. Diagnostics flag unverified self-intersections for contours beyond 1,500 flattened vertices; no claim of complete verification is made for those contours.
- Cut curves are retained when safe and when no union/offset/region subtraction is requested. Geometry operations and DXF use tolerance-controlled polylines. Thin or tiny details can disappear under the explicitly selected cleanup tolerance / minimum area.
- Sheet arrangement uses a regular grid. DTF accepts multiple designs at a common width with proportional heights. Cut and Print & Cut repeat one design per sheet. Export scale includes transparent image padding.
- Color similarity merge uses RGB distance. Automatic import uses local luminance, contrast, chroma and border sampling. It selects subpixel ink for dark logos on light backgrounds, a shared-boundary tracer for artwork with solid colors, a gradient fitter for smooth linear and radial fills, and VTracer for other complex color images. Flat artwork defaults to independent regions. For opaque nested artwork, choosing Stacked paints larger shapes first to avoid hairlines between adjoining colors. If a white fill was intended, select **Keep white and colors**. Oversized inputs start in a labeled preview.
- No individual anchor editing, project-file persistence, USB/Bluetooth cutter control, proprietary registration, CMYK/ICC management, professional white ink separation, or RIP generation.
- Unsaved designs disappear on closing/reloading the tab. Only language/theme preferences and application assets are retained.

See [ENGINE_COMPARISON](ENGINE_COMPARISON.md), [CUT_COMPATIBILITY](CUT_COMPATIBILITY.md), [TESTING](TESTING.md), [ARCHITECTURE](ARCHITECTURE.md), [SECURITY](SECURITY.md), [DEPLOYMENT](DEPLOYMENT.md) and [third-party notices](THIRD_PARTY_NOTICES.md).

## Español

Aplicación gratuita para vectorización real y preparación de archivos de corte. Las imágenes nunca se suben a un servidor. Las capas mantienen dimensiones y origen comunes. El modo HTV activa espejo inicialmente; el archivo exportado lo indica para evitar un segundo espejo. SVG requiere una edición compatible de Silhouette Studio; Basic utiliza DXF. Consulta las limitaciones anteriores y realiza una prueba física antes de producción.

### Logotipos de una tinta / Single-ink logos

Al importar se analiza la imagen y comienza el trazado. Pulsa **SVG** junto al zoom para descargar. Si el análisis no reconoce un logotipo oscuro con fondo claro o transparente, selecciona **Logotipo · una tinta** y pulsa **Vectorizar**. El blanco queda transparente. Empieza con umbral 128 y tolerancia 0,75 px. Aumenta el umbral para engrosar el negro o bájalo para abrir huecos. Una tolerancia menor conserva detalles y una mayor simplifica las curvas. Para conservar blanco como tinta o varios colores, usa el perfil Logotipo en color.

**Logo · single ink** interpolates luminance crossings before thresholding, smooths each boundary separately and fits cubic curves. White is transparent. Use color mode for white ink or multiple colors. The dedicated worker limits extraction to 500,000 boundary segments.

### Degradados automáticos / Automatic gradients

Al importar, js.vector busca colores planos y degradados lineales o radiales por región. Si el ajuste es fiable, SVG y PDF conservan degradados vectoriales. Se pueden volver a abrir los SVG que genera js.vector. Cambiar el color de la capa sustituye su degradado por una tinta plana. Cut Studio usa el contorno y una tinta representativa por relleno. Los degradados cónicos, las texturas y los detalles de muy pocos píxeles pueden quedar aproximados.

Automatic paint recovery runs on inputs up to 4,194,304 pixels. It supports flat colors and smooth local linear/radial gradients. SVG and PDF keep fitted gradients. Recoloring a layer replaces its gradient. Cut Studio uses a representative solid ink for its geometry. Larger images use the general tracer. See [logo tests](ENGINE_COMPARISON.md) for measurements and limits.
