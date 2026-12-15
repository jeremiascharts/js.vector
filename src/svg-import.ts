import svgpath from "svgpath";
import { svgDocument } from "./export";
import type { VectorDoc, Shape, Gradient } from "./types";

// Never attach input nodes to the page. Only numeric path commands and validated
// paints cross into the document model. Reject unsupported rendering semantics.
function invalid(): never {
  throw new Error("format");
}
function number(value: string | null, fallback = 0) {
  if (value === null) return fallback;
  if (!/^[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?$/i.test(value.trim()))
    invalid();
  const n = Number(value);
  if (!Number.isFinite(n) || Math.abs(n) > 1e6) invalid();
  return n;
}
function dimension(value: string | null) {
  if (!value) return;
  const m = value.trim().match(/^([\d.]+)(mm|cm|in|px|pt)?$/);
  if (!m) invalid();
  const unit = m[2] || "px";
  const mm =
    number(m[1]) *
    (
      { mm: 1, cm: 10, in: 25.4, px: 25.4 / 96, pt: 25.4 / 72 } as Record<
        string,
        number
      >
    )[unit];
  if (!(mm > 0)) invalid();
  return mm;
}
function color(value: string) {
  const hex =
    (
      {
        black: "#000000",
        white: "#ffffff",
        red: "#ff0000",
        blue: "#0000ff",
        green: "#008000",
      } as Record<string, string>
    )[value.toLowerCase()] ?? value;
  if (typeof hex !== "string" || !/^#(?:[\da-f]{3}|[\da-f]{6})$/i.test(hex))
    invalid();
  return (
    hex.length === 4 ? "#" + [...hex.slice(1)].map((c) => c + c).join("") : hex
  ).toLowerCase();
}
function geometry(e: Element) {
  const n = (key: string) => number(e.getAttribute(key));
  const point = (x: number, y: number) => [x, y].join(" ");
  if (e.localName === "path") return e.getAttribute("d") || invalid();
  if (e.localName === "rect") {
    const w = n("width"),
      h = n("height");
    if (w <= 0 || h <= 0 || n("rx") || n("ry")) invalid();
    return "M" + point(n("x"), n("y")) + "h" + w + "v" + h + "h" + -w + "Z";
  }
  if (e.localName === "polygon") {
    const a = (e.getAttribute("points") ?? "")
      .trim()
      .split(/[\s,]+/)
      .map((v) => number(v));
    if (a.length < 6 || a.length % 2) invalid();
    return "M" + a.join(" ") + "Z";
  }
  const x = n("cx"),
    y = n("cy"),
    rx = n(e.localName === "circle" ? "r" : "rx"),
    ry = n(e.localName === "circle" ? "r" : "ry");
  if (rx <= 0 || ry <= 0) invalid();
  const arc = "A" + point(rx, ry) + " 0 1 0 ";
  return (
    "M" +
    point(x - rx, y) +
    arc +
    point(x + rx, y) +
    arc +
    point(x - rx, y) +
    "Z"
  );
}
export async function importVector(file: File) {
  if (file.size > 4 * 1024 * 1024) invalid();
  const input = (await file.text())
    .trim()
    .replace(/^<\?xml\s+[^?]*\?>\s*/i, "");
  if (
    !/^<svg[\s>]/.test(input) ||
    /<[!?]|(?:href|on[a-z]+)\s*=|url\s*\((?!#jvGrad\d+\))/i.test(input)
  )
    invalid();
  const root = new DOMParser().parseFromString(
    input,
    "image/svg+xml",
  ).documentElement;
  if (
    root.localName !== "svg" ||
    root.namespaceURI !== "http://www.w3.org/2000/svg"
  )
    invalid();
  const w = dimension(root.getAttribute("width")),
    h = dimension(root.getAttribute("height"));
  const box = root
    .getAttribute("viewBox")
    ?.trim()
    .split(/[\s,]+/)
    .map((v) => number(v)) ?? [
    0,
    0,
    ((w || 0) * 96) / 25.4,
    ((h || 0) * 96) / 25.4,
  ];
  const [x, y, width, height] = box;
  if (
    box.length !== 4 ||
    width <= 0 ||
    height <= 0 ||
    width > 1e5 ||
    height > 1e5 ||
    Math.max(width / height, height / width) > 4096
  )
    invalid();
  if (w && h && Math.abs(w / h / (width / height) - 1) > 0.001) invalid();
  // Accept only the local, evenly spaced gradients emitted by this app.
  // Rebuild from numbers and validated colors. Never retain a source URL.
  const definitions = new Map<string, { gradient: Gradient; color: string }>();
  const allowed = (el: Element, keys: string[]) => {
    if (
      el.namespaceURI !== root.namespaceURI ||
      Array.from(el.attributes).some((a) => !keys.includes(a.name))
    )
      invalid();
  };
  const defs = Array.from(root.children).filter(
    (el) => el.localName === "defs",
  );
  if (defs.length > 1) invalid();
  if (defs.length) {
    allowed(defs[0], []);
    for (const el of defs[0].children) {
      const kind =
        el.localName === "linearGradient"
          ? "linear"
          : el.localName === "radialGradient"
            ? "radial"
            : invalid();
      const keys =
        kind === "linear" ? ["x1", "y1", "x2", "y2"] : ["cx", "cy", "r"];
      allowed(el, ["id", "gradientUnits", "data-ink", ...keys]);
      const id = el.getAttribute("id") ?? "";
      if (
        !/^jvGrad[0-9]{1,5}$/.test(id) ||
        definitions.has(id) ||
        definitions.size >= 64 ||
        el.getAttribute("gradientUnits") !== "userSpaceOnUse"
      )
        invalid();
      const coords = keys.map(
        (key) =>
          number(el.getAttribute(key) ?? invalid()) -
          (key[0] === "x" || key === "cx" ? x : key === "r" ? 0 : y),
      );
      if (
        kind === "radial"
          ? coords[2] <= 0
          : coords[0] === coords[2] && coords[1] === coords[3]
      )
        invalid();
      const n = el.children.length;
      if (n < 2 || n > 64) invalid();
      const stops = Array.from(el.children).map((st, j) => {
        allowed(st, ["stop-color", "offset"]);
        if (
          st.localName !== "stop" ||
          st.children.length ||
          number(st.getAttribute("offset") ?? invalid()) !== j / (n - 1)
        )
          invalid();
        return color(st.getAttribute("stop-color") ?? invalid());
      });
      definitions.set(id, {
        gradient: { kind, coords, stops },
        color: color(
          el.getAttribute("data-ink") ?? stops[Math.floor(stops.length / 2)],
        ),
      });
    }
  }
  const paths: Shape[] = [];
  let count = 0,
    nodes = 0;
  function visit(e: Element, inherited: string, depth: number) {
    if (e === defs[0]) return;
    if (++count > 10000 || depth > 32 || e.namespaceURI !== root.namespaceURI)
      invalid();
    if (
      ![
        "svg",
        "g",
        "path",
        "rect",
        "polygon",
        "circle",
        "ellipse",
        "title",
        "desc",
      ].includes(e.localName)
    )
      invalid();
    if (depth && e.localName === "svg") invalid();
    for (const a of e.attributes)
      if (
        ![
          "xmlns",
          "id",
          "viewBox",
          "width",
          "height",
          "version",
          "fill",
          "fill-rule",
          "d",
          "points",
          "x",
          "y",
          "cx",
          "cy",
          "r",
          "rx",
          "ry",
          "stroke",
          "stroke-width",
        ].includes(a.name)
      )
        invalid();
    if (
      e.getAttribute("fill-rule") &&
      e.getAttribute("fill-rule") !== "nonzero"
    )
      invalid();
    const fill = e.getAttribute("fill") ?? inherited;
    const stroke = e.getAttribute("stroke");
    const weed =
      e.localName === "path" &&
      fill === "none" &&
      stroke === "#111111" &&
      e.getAttribute("stroke-width") === "0.1";
    if (stroke && stroke !== "none" && !weed) invalid();
    if (e.localName === "svg" || e.localName === "g") {
      for (const child of e.children) visit(child, fill, depth + 1);
      return;
    }
    if (e.children.length) invalid();
    if (e.localName === "title" || e.localName === "desc") return;
    const d = geometry(e);
    if (!/^[MmLlHhVvQqTtCcSsAaZz0-9eE+\-.,\s]+$/.test(d)) invalid();
    const path = svgpath(d).abs().unshort().unarc().translate(-x, -y).round(5);
    if (path.err) invalid();
    let open = false;
    path.iterate((segment) => {
      if (++nodes > 100000) invalid();
      if (segment[0] === "M") {
        if (open) invalid();
        open = true;
      }
      if (segment[0].toUpperCase() === "Z") {
        if (!open) invalid();
        open = false;
      } else if (!open) invalid();
      for (const n of segment.slice(1))
        if (typeof n !== "number" || !Number.isFinite(n) || Math.abs(n) > 1e6)
          invalid();
    });
    if (open) invalid();
    const ref = fill.match(/^url\(#(jvGrad[0-9]+)\)$/)?.[1];
    const paint = ref ? (definitions.get(ref) ?? invalid()) : undefined;
    if (ref) definitions.delete(ref);
    paths.push({
      d: path.toString(),
      ...(paint ?? { color: color(weed ? stroke! : fill) }),
      ...(weed ? { role: "weed" as const } : {}),
    });
  }
  visit(root, "#000000", 0);
  if (!paths.some((p) => !p.role)) invalid();
  const physicalWidth = w ?? (h ? (h * width) / height : (width * 25.4) / 96);
  if (physicalWidth < 0.1 || physicalWidth > 2000) invalid();
  const doc: VectorDoc = { width, height, paths };
  const scale = 1600 / Math.max(width, height);
  const pxW = Math.max(1, Math.round(width * scale)),
    pxH = Math.max(1, Math.round(height * scale));
  const clean = svgDocument(doc).replace(
    /width="[^"]+" height="[^"]+"/,
    'width="' + pxW + '" height="' + pxH + '"',
  );
  const url = URL.createObjectURL(new Blob([clean], { type: "image/svg+xml" }));
  return {
    doc,
    physicalWidth,
    source: {
      url,
      name: file.name,
      width: pxW,
      height: pxH,
      mirrored: Array.from(root.children).some(
        (child) =>
          child.localName === "title" &&
          child.textContent === "js.vector — MIRRORED / ESPEJADO",
      ),
    },
  };
}
