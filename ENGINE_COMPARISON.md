# Comparación de motores

La selección se basa en los [datos medidos en Chromium sobre macOS ARM64](docs/benchmarks.json). La prueba carga PNG sintéticos, ejecuta el Worker del editor, descarga cada SVG y lo vuelve a dibujar con el navegador. La intersección sobre unión (IoU) compara las siluetas con alfa ≥ 128. El error RGB medio absoluto usa únicamente píxeles coincidentes. Los nodos son extremos de instrucciones de trazado. La duración corresponde al trabajo interno del Worker, incluida la inicialización del motor, sin la decodificación previa ni la descarga.

| Motor y modalidad | Casos | IoU media | Nodos medios | Bytes medios del SVG | Tiempo central observado* |
|---|---:|---:|---:|---:|---:|
| VTracer WASM color | 14 | 97,78 % | 39,1 | 2.076 | 12 ms |
| ImageTracerJS color | 14 | 97,59 % | 22,6 | 757 | 9 ms |
| VTracer WASM binario | 13 | 97,65 % | 36,2 | 1.937 | 7 ms |

* Muestra central superior de los tiempos ordenados. Un registro por imagen, generalmente de 128 × 128, con una muestra de 32 × 32. La estrella amarilla no tenía píxeles por debajo del umbral monocromo y se excluyó de esa serie. Son resultados de formas simples. No permiten predecir el tiempo de una foto de alta resolución. El ruido dio las peores IoU, cerca de 89 %, porque la referencia incluye motas que el filtro elimina deliberadamente.

| Imagen de tres capas | VTracer | ImageTracerJS |
|---|---:|---:|
| 800 × 800 px | 77 ms / 369 nodos | 74 ms / 94 nodos |
| 1600 × 1600 px | 247 ms / 691 nodos | 215 ms / 146 nodos |

La geometría del anillo obtuvo IoU 98,53 % con VTracer y 97,98 % con ImageTracerJS. Las pruebas de navegador comprueban además el hueco mediante dos muestras de alfa del SVG descargado. La coincidencia en píxeles no garantiza precisión mecánica. Las operaciones de corte y la conversión a DXF controlan el error de aplanado en milímetros.

## Elección y referencias

- [VTracer](https://github.com/visioncortex/vtracer) queda como opción automática por su ligera ventaja geométrica en esta serie, curvas cúbicas y elección explícita entre regiones apiladas o independientes. Su modo binario con umbral de luminancia es la alternativa monocroma medida. La importación automática ahora elige el motor subpíxel en logotipos oscuros con fondo claro o transparente. Los tiempos de la tabla corresponden a los motores indicados, sin esta selección.
- [RasterTrace](https://github.com/bradsec/rastertrace/tree/da5510e4570796b1a09b391fd456de74c5b3fefc) emplea VTracer para color y binario. Se revisaron el Worker, la cuantización y la envoltura Rust. Se reutilizaron el binario, los enlaces y utilidades de píxeles con atribución MIT. El motor de la tabla es esa integración, no una medición independiente del sitio rastertrace.com. La interfaz, el modelo de láminas y la preparación de corte son propios.
- [ImageTracerJS](https://github.com/jankovicsandras/imagetracerjs) produjo menos nodos, SVG más compactos y menores tiempos en estas muestras. Es una alternativa manual para gráficos planos. Usa ajuste cuadrático y carece del selector de jerarquía de VTracer.
- [Potrace](https://potrace.sourceforge.net/) es una opción especializada para blanco y negro. Se evaluó su licencia y arquitectura, sin distribuirlo ni atribuirle tiempos no medidos. La licencia GPL sigue siendo relevante al entregar WASM en el navegador. Se optó por VTracer binario. Ver [licencias](THIRD_PARTY_NOTICES.md).
- [Clipper2](https://github.com/AngusJohnson/Clipper2) y el port de Clipper a JavaScript ofrecen operaciones de polígonos enteros. Se eligió clipper-lib 6.4.2 para uniones, diferencias, limpieza y offsets locales, sin un segundo módulo WASM.
- Se estudiaron [las opciones de salida de Vectorizer.AI](https://vectorizer.ai/api/outputOptions), [el flujo de paletas de Vector Magic](https://vectormagic.com/support/tutorials/how-to-use-vector-magic), [los perfiles de Illustrator](https://helpx.adobe.com/illustrator/desktop/manage-objects/traces-mockups-symbols/image-trace-presets.html) y [el editor de RasterTrace](https://rastertrace.com/). La app incorpora selección de paleta, tolerancia, supresión de ruido y comparación. Ninguna imagen se envía a esos servicios.
- Para Silhouette Studio, Cricut Design Space y CanvasWorkspace, ver [formatos por edición y límites de validación](CUT_COMPATIBILITY.md).

La prueba [de memoria](docs/memory.json) mide únicamente memoria JavaScript retenida en el hilo principal después de doce conversiones. No mide el pico del proceso, WASM o la GPU. Ambos motores funcionan en las pruebas de escritorios y vistas móviles emuladas. No se midieron teléfonos físicos.

Para repetir la serie después de compilar, ejecutar `JV_BENCH=1 npx playwright test tests/e2e/benchmark.spec.ts --project=chromium`.

## Automatic logo comparison · 2026-12-15

Local Chromium, identical Canvas inputs, previous release `9cf67fa` versus this change. Each input was imported with no parameter edits. The downloaded SVG was rendered at source size. Error is mean absolute RGB channel difference on a 0–255 scale over the union of visible pixels, composited on black and white. The single-ink monogram uses white only because its white background is intentionally removed. All 24 designs have equal weight. Dimensions are 320 × 240, except the 96 × 72 badge.

| Measure | Previous | Updated |
| --- | ---: | ---: |
| Mean absolute RGB error | 6.98 | 1.81 |
| Mean fraction of pixels with error above 40 | 2.32% | 0.87% |
| Average nodes per file | 485 | 245 |
| Linear glyph nodes | 479 | 18 |
| Radial disc nodes | 624 | 9 |

Error improved in 19 cases and stayed equal to three decimal places in five. The 19, 21 and 31 paint studies retained all their paints. These are development fixtures, not an independent evaluation of arbitrary images. The largest remaining errors occurred on fine overlapping strokes and low-resolution type. Conical blends use quantization and may show bands. The pixel score does not measure cutability. See TESTING.md for reproduction.
