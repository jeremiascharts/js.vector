export type Lang = "es" | "en";
export const profileNames: Record<string, [string, string]> = {
  auto: ["Automático", "Automatic"],
  ink: ["Logotipo · una tinta", "Logo · single ink"],
  logo: ["Logotipo", "Logo"],
  illustration: ["Ilustración", "Illustration"],
  line: ["Dibujo lineal", "Line art"],
  silhouette: ["Silueta", "Silhouette"],
  photo: ["Fotografía", "Photograph"],
  bw: ["Blanco y negro", "Black & white"],
  htv: ["Vinilo textil", "Heat transfer vinyl"],
  vinyl: ["Vinilo adhesivo", "Adhesive vinyl"],
  laser: ["Grabado láser", "Laser engraving"],
  cnc: ["Corte CNC", "CNC cutting"],
};
export const messages: Record<string, [string, string]> = {
  prepare: ["Preparando imagen…", "Preparing image…"],
  quantize: ["Reduciendo colores…", "Quantizing colors…"],
  denoise: ["Reduciendo ruido…", "Removing noise…"],
  trace: ["Trazando geometría…", "Tracing geometry…"],
  cut: ["Preparando corte…", "Preparing cut…"],
  empty: [
    "No hay geometría visible. Ajusta el umbral, las capas o el tamaño.",
    "No visible geometry. Adjust threshold, layers or size.",
  ],
  format: [
    "Formato no compatible. Usa PNG, JPEG, WebP, BMP o SVG simple con formas cerradas, rellenos sólidos y sin contenido externo.",
    "Unsupported format. Use PNG, JPEG, WebP, BMP or simple SVG with closed shapes, solid fills and no external content.",
  ],
  inkBudget: [
    "Demasiados bordes. Reduce el ruido o usa la vista previa.",
    "Too many edges. Reduce noise or use preview.",
  ],
  fileBudget: [
    "El archivo supera 64 MB. Reduce su tamaño antes de importarlo.",
    "File exceeds 64 MB. Reduce its size before importing.",
  ],
  imageBudget: [
    "La imagen supera 32 megapíxeles o 16.384 px por lado.",
    "Image exceeds 32 megapixels or 16,384 px per side.",
  ],
  traceBudget: [
    "La imagen supera el presupuesto de trazado (4–16 MP, máximo 4096 px por lado). Usa vista previa o reduce la imagen.",
    "Image exceeds tracing budget (4–16 MP, maximum 4096 px per side). Use preview or resize the image.",
  ],
  rasterBudget: [
    "La exportación supera 32 megapíxeles. Reduce DPI o tamaño de lámina.",
    "Export exceeds 32 megapixels. Reduce DPI or sheet size.",
  ],
  dimensions: [
    "Revisa las dimensiones: deben ser positivas y finitas.",
    "Check dimensions: they must be positive and finite.",
  ],
  timeout: [
    "Proceso detenido tras 120 segundos. Prueba menor resolución o menos colores.",
    "Stopped after 120 seconds. Try lower resolution or fewer colors.",
  ],
  cancelled: ["Operación cancelada.", "Operation cancelled."],
  image: ["No se pudo decodificar la imagen.", "Unable to decode image."],
  invalidGeometry: [
    "La geometría contiene datos inválidos.",
    "Geometry contains invalid data.",
  ],
  open: ["Trayectorias abiertas", "Open paths"],
  duplicate: ["Contornos duplicados", "Duplicate contours"],
  intersection: ["Autointersecciones", "Self-intersections"],
  tiny: [
    "Detalles pequeños para descarte",
    "Small details may be hard to weed",
  ],
  degenerate: ["Segmentos degenerados", "Degenerate segments"],
  outside: ["Geometría fuera de la lámina", "Geometry outside sheet"],
  unchecked: [
    "Contornos complejos: cruce sin verificar",
    "Complex contours: intersections not checked",
  ],
  sharedEdges: [
    "Segmentos compartidos: revisar doble corte",
    "Shared segments: check for double cutting",
  ],
  nodes: ["Muchos nodos", "High node count"],
  removed: [
    "Contornos pequeños o duplicados eliminados",
    "Small or duplicate contours removed",
  ],
  capacity: [
    "Copias que no caben: reduce tamaño o cantidad",
    "Copies do not fit: reduce size or count",
  ],
  overlapUnchecked: [
    "Demasiadas formas para verificar todos los solapes",
    "Too many shapes for a complete overlap check",
  ],
  overlap: [
    "Capas con superposición: puede ser intencional",
    "Overlapping layers: may be intentional",
  ],
};
export const cutterNames = [
  "Silhouette Cameo",
  "Silhouette Portrait",
  "Cricut Maker",
  "Cricut Explore",
  "Brother ScanNCut",
  "Generic plotter",
  "Custom",
];
