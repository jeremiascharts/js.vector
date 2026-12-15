# Verificación de js.vector

Ejecutar desde la raíz con Node 24. La suite usa la compilación de producción en la subruta de Pages.

```sh
npm ci
npm run lint
npm run typecheck
npm test
npm run licenses
npm run build
npm run verify:dist
npx playwright install chromium firefox webkit
npm run test:e2e
node scripts/test-update.mjs
JV_BENCH=1 npx playwright test tests/e2e/benchmark.spec.ts --project=chromium
```

## Cobertura

- Vitest genera 14 imágenes deterministas, entre ellas anillos, letras, estrellas, curvas, ruido, transparencia, detalles pequeños, capas y formas asimétricas. Comprueba umbral y eliminación de fondos, geometría, uniones, huecos, offsets, espejo, rotación, área mínima, límites de lámina y marcas comunes.
- Se comprueba la reapertura de un SVG de 70 × 35 mm con origen desplazado, la marca de espejo de js.vector y el rechazo de scripts, atributos de eventos, recursos externos y foreignObject.
- Se leen SVG con xmldom y con el decodificador del navegador, DXF con dxf-parser y el MediaBox del PDF con pdf-lib. ZIP se descomprime con fflate. Los lectores PDF y ZIP aquí pertenecen a las mismas bibliotecas de generación. Las pruebas de PNG comprueban pHYs y píxeles de dos diseños diferentes distribuidos en la lámina DTF.
- Playwright cubre Chromium, Firefox y WebKit de escritorio y las vistas móviles Pixel 7 y iPhone 13. Comprueba importación, ambos motores, color y monocromo, capas y descargas, comparación, corte, láminas, seguridad de entrada, idioma, tema, orientación y funcionamiento después de una recarga offline.
- Los eventos de pegado y arrastre son sintéticos. Firefox no conserva los archivos que se pasan al constructor ClipboardEvent. El simulador inyecta el DataTransfer únicamente en ese evento de prueba. No se han verificado el portapapeles del sistema ni los permisos de un teléfono físico.
- El caso de cancelación bajo carga se ejecuta en tres escritorios. La medición del heap mediante CDP solo se ejecuta en Chromium de escritorio. Las cinco instancias del benchmark se omiten en la suite normal y se ejecuta una serie aparte en Chromium. Las omisiones por plataforma son intencionales.
- Los informes JSON y trazas de fallos se generan en test-results/. GitHub Actions conserva la evidencia durante 14 días. Las mediciones de referencia están en [benchmarks.json](docs/benchmarks.json) y [memory.json](docs/memory.json). Las [capturas](docs/screenshots) se obtienen del editor real.

## Comprobaciones adicionales

`npm run verify:dist` verifica el prefijo, que el WASM compilado coincida byte por byte con el binario auditado y que todos los paquetes publicados figuren en la caché. El nombre de caché depende del contenido de la versión y del propio generador. No se fuerza la activación mientras quedan pestañas antiguas abiertas. `node scripts/test-update.mjs` simula dos versiones en Chromium, verifica que se espere al cierre de la pestaña inicial, que se conserve la caché de otra aplicación y que funcione el trazado tras desconectar la red. Para probar una actualización manualmente, mantener abierta una versión, publicar otra, cerrar todas las pestañas y volver a abrir. Comprobar que solo quede la caché js-vector de la versión activa y que el trazado funcione offline.

La certificación física queda pendiente. Usar un patrón de 100 mm con huecos y marcas comunes, medirlo tras importar en la edición real del programa, confirmar la orientación HTV y probar con un retal. Ver [matriz de programas y equipos](CUT_COMPATIBILITY.md).

## Prueba de logotipos automáticos

Tras compilar, ejecuta `JV_LOGOS=test-results/logos npx playwright test tests/e2e/logos.spec.ts --project=chromium`. La prueba importa por la interfaz 24 dibujos originales de Canvas, descarga y decodifica cada SVG y guarda fuentes, resultados y métricas. También verifica nueve combinaciones de tamaño y diseño. Las fuentes del sistema y la rasterización pueden variar entre plataformas. La prueba de reapertura de SVG, PDF y preparación para corte se ejecuta en los cinco perfiles del navegador. Los casos sintéticos no certifican resultados universales ni la producción física.

La prueba de actualización de `scripts/test-update.mjs` simula una respuesta HTML con diez minutos de caché HTTP. La segunda instalación debe recibir el HTML nuevo y, al cerrar la pestaña anterior, abrir sin red tanto la raíz de Pages como index.html con la segunda versión. También se comprueba la conservación de una caché ajena.
