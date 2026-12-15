import {
  useEffect,
  useMemo,
  useRef,
  useState,
  useId,
  isValidElement,
  cloneElement,
} from "react";
import {
  Upload,
  Download,
  Scissors,
  Layers,
  SlidersHorizontal,
  ZoomIn,
  ZoomOut,
  Maximize,
  Sun,
  Moon,
  PanelLeft,
  RotateCcw,
  Play,
  Square,
  ShieldCheck,
  ChevronDown,
  MousePointer2,
  Move,
  ScanLine,
  Image as ImageIcon,
  Info,
  X,
  Check,
  Undo2,
} from "lucide-react";
import {
  defaultTrace,
  defaultCut,
  profiles,
  type VectorDoc,
  type TraceSettings,
  type CutSettings,
  type CutResult,
} from "./types";
import { profileNames, messages, cutterNames, type Lang } from "./i18n";
import {
  demoImage,
  importRaster,
  imagePixels,
  removeBackground,
} from "./import";
import { workerJob } from "./worker-client";
import { metrics, pathNodes, fmt } from "./geometry";
import {
  physicalDoc,
  svgDocument,
  dxfDocument,
  pdfDocument,
  pngDocument,
  printPng,
  printPdf,
  zipDocument,
  download,
} from "./export";
import "./style.css";
type Module = "vector" | "cut" | "print" | "dtf";
type Source = {
  mirrored?: boolean;
  url: string;
  width: number;
  height: number;
  name: string;
};
type TraceResult = {
  chosen: TraceSettings;
  doc: VectorDoc;
  ms: number;
  engine: string;
};
function Field({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}) {
  const id = useId();
  const control =
    isValidElement<{ id?: string; "aria-label"?: string }>(children) &&
    ["select", "input"].includes(String(children.type))
      ? cloneElement(children, { id, "aria-label": label })
      : children;
  return (
    <label className="field" htmlFor={id}>
      <span>{label}</span>
      {control}
    </label>
  );
}
function NumberField({
  label,
  value,
  onChange,
  min = 0,
  max = 10000,
  step = 1,
  suffix = "",
}: {
  label: string;
  value: number;
  onChange: (n: number) => void;
  min?: number;
  max?: number;
  step?: number;
  suffix?: string;
}) {
  return (
    <Field label={label}>
      <span className="number-wrap">
        <input
          aria-label={label}
          type="number"
          min={min}
          max={max}
          step={step}
          value={Number(value.toFixed(3))}
          onChange={(e) => {
            const n = Number(e.target.value);
            if (Number.isFinite(n)) onChange(Math.max(min, Math.min(max, n)));
          }}
        />
        {suffix && <small>{suffix}</small>}
      </span>
    </Field>
  );
}
function Toggle({
  label,
  value,
  onChange,
}: {
  label: string;
  value: boolean;
  onChange: (v: boolean) => void;
}) {
  return (
    <label className="toggle">
      <input
        type="checkbox"
        checked={value}
        onChange={(e) => onChange(e.target.checked)}
      />
      <span>{label}</span>
    </label>
  );
}
export default function App() {
  const [lang, setLang] = useState<Lang>(() =>
    localStorage.getItem("jv-lang") === "en" ? "en" : "es",
  );
  const t = (es: string, en: string) => (lang === "es" ? es : en);
  const msg = (key: string) => messages[key]?.[lang === "es" ? 0 : 1] || key;
  const [theme, setTheme] = useState(
    () => localStorage.getItem("jv-theme") || "dark",
  );
  const [module, setModule] = useState<Module>("vector");
  const [source, setSource] = useState<Source | null>(null);
  const [extras, setExtras] = useState<Source[]>([]);
  const extraFiles = useRef<HTMLInputElement>(null);
  const extraURLs = useRef(new Set<string>());
  function clearExtras() {
    for (const url of extraURLs.current) URL.revokeObjectURL(url);
    extraURLs.current.clear();
    setExtras([]);
  }
  async function addDesigns(files: File[]) {
    const batch = sourceRef.current;
    const added: Source[] = [];
    try {
      let budget = [...(batch ? [batch] : []), ...extras].reduce(
        (n, f) => n + f.width * f.height,
        0,
      );
      for (const f of files) {
        const design = await importRaster(f);
        added.push(design);
        budget += design.width * design.height;
        if (budget > 32000000) throw new Error("imageBudget");
      }
      if (batch !== sourceRef.current) throw new Error("cancelled");
      for (const d of added) extraURLs.current.add(d.url);
      setExtras((prev) => [...prev, ...added]);
      setError("");
    } catch (e) {
      for (const d of added) URL.revokeObjectURL(d.url);
      setError(msg((e as Error).message));
    }
  }
  const [printUrl, setPrintUrl] = useState("");
  const [doc, setDoc] = useState<VectorDoc | null>(null);
  const [silhouette, setSilhouette] = useState<VectorDoc | null>(null);
  const [traceSettings, setTraceSettings] =
    useState<TraceSettings>(defaultTrace);
  const [cut, setCut] = useState<CutSettings>(defaultCut);
  const [cutResult, setCutResult] = useState<CutResult | null>(null);
  const [profile, setProfile] = useState("auto");
  const [material, setMaterial] = useState("htv");
  const [cutter, setCutter] = useState("Silhouette Cameo");
  const [colorEdits, setColorEdits] = useState<Record<string, string>>({});
  const [hidden, setHidden] = useState<string[]>([]);
  const [solo, setSolo] = useState<string | null>(null);
  const [mergeTolerance, setMergeTolerance] = useState(24);
  const [view, setView] = useState("result");
  const [outline, setOutline] = useState(false);
  const [nodes, setNodes] = useState(false);
  const [divider, setDivider] = useState(50);
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [left, setLeft] = useState(false);
  const [right, setRight] = useState(false);
  const [traceBusy, setTraceBusy] = useState(false);
  const [cutBusy, setCutBusy] = useState(false);
  const [exportBusy, setExportBusy] = useState(false);
  const [stage, setStage] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [elapsed, setElapsed] = useState<number | null>(null);
  const [engine, setEngine] = useState("");
  const [reduced, setReduced] = useState(false);
  const detected = useRef(false);
  const [dirty, setDirty] = useState(false);
  const [auto, setAuto] = useState(false);
  const [dpi, setDpi] = useState(300);
  const [unit, setUnit] = useState("mm");
  const [mockup, setMockup] = useState(false);
  const [whiteBorder, setWhiteBorder] = useState(true);
  const [format, setFormat] = useState("svg");
  const mirroredOutput =
    Boolean(source?.mirrored) !== (module !== "vector" && cut.mirror);
  const [exportScope, setExportScope] = useState("all");
  const [exportOpen, setExportOpen] = useState(false);
  const [help, setHelp] = useState(false);
  useEffect(() => {
    if (!exportOpen && !help) return;
    const previous = document.activeElement as HTMLElement | null;
    const dialog = document.querySelector<HTMLElement>('[role="dialog"]');
    const focusable = () =>
      Array.from(
        dialog?.querySelectorAll<HTMLElement>(
          "button:not(:disabled),input,select,a[href]",
        ) || [],
      );
    focusable()[0]?.focus();
    const trap = (e: KeyboardEvent) => {
      if (e.key !== "Tab") return;
      const items = focusable(),
        first = items[0],
        last = items.at(-1);
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last?.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first?.focus();
      }
    };
    document.addEventListener("keydown", trap);
    return () => {
      document.removeEventListener("keydown", trap);
      previous?.focus();
    };
  }, [exportOpen, help]);
  const fileRef = useRef<HTMLInputElement>(null);
  const traceJob = useRef<ReturnType<typeof workerJob<TraceResult>> | null>(
    null,
  );
  const cutJob = useRef<ReturnType<typeof workerJob<CutResult>> | null>(null);
  const generation = useRef(0);
  const drag = useRef<{ x: number; y: number; px: number; py: number } | null>(
    null,
  );
  const sourceRef = useRef<Source | null>(null);
  const updateTrace = (patch: Partial<TraceSettings>) => {
    if (traceBusy && module === "vector") cancel();
    setTraceSettings((s) => {
      const next = { ...s, ...patch };
      if (patch.engine === "ink") next.mode = "mono";
      if (next.mode !== "mono" && next.engine === "ink") next.engine = "auto";
      return next;
    });
    setDirty(true);
  };
  const savedLayouts = useRef<Partial<Record<Module, CutSettings>>>({});
  const updateCut = (patch: Partial<CutSettings>) =>
    setCut((s) => ({ ...s, ...patch }));
  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    localStorage.setItem("jv-theme", theme);
  }, [theme]);
  useEffect(() => {
    document.documentElement.lang = lang;
    localStorage.setItem("jv-lang", lang);
  }, [lang]);
  async function convert(
    input = source,
    settings = traceSettings,
    sil = false,
    url = printUrl,
    detect = false,
  ) {
    if (!input) return;
    traceJob.current?.cancel();
    const id = ++generation.current;
    setTraceBusy(true);
    setError("");
    setStage("prepare");
    try {
      const image = await imagePixels(
        sil ? url : input.url,
        sil ? false : settings.preview,
      ).catch((e) => {
        if (!detect || e.message !== "traceBudget") throw e;
        settings = { ...settings, preview: true };
        return imagePixels(input.url, true);
      });
      if (id !== generation.current) return;
      const job = workerJob<TraceResult>(
        {
          detect,
          kind: sil ? "silhouette" : "trace",
          pixels: image.data.buffer,
          width: image.width,
          height: image.height,
          settings: sil
            ? {
                ...settings,
                engine: "vtracer",
                mode: "mono",
                speckle: 0,
                removeBg: false,
              }
            : settings,
        },
        setStage,
      );
      traceJob.current = job;
      const r = await job.promise;
      if (id !== generation.current) return;
      if (sil) setSilhouette(r.doc);
      else {
        detected.current = detect;
        if (detect) setTraceSettings(r.chosen);
        setReduced(
          r.doc.width !== input.width || r.doc.height !== input.height,
        );
        setDoc(r.doc);
        setView("result");
        setExportScope("all");
        setColorEdits({});
        setHidden([]);
        setSolo(null);
        setDirty(false);
        setElapsed(r.ms);
        setEngine(r.engine);
      }
      setNotice(
        sil
          ? t("Silueta exterior generada", "Outer silhouette generated")
          : t("Vectorización completada", "Vectorization complete"),
      );
    } catch (e) {
      if (id === generation.current) setError(msg((e as Error).message));
    } finally {
      if (id === generation.current) {
        setTraceBusy(false);
        traceJob.current = null;
        setStage("");
      }
    }
  }
  const loadId = useRef(0);
  async function load(file: File) {
    const ticket = ++loadId.current;
    try {
      setError("");
      const vector =
        file.type === "image/svg+xml" || /\.svg$/i.test(file.name)
          ? await (await import("./svg-import")).importVector(file)
          : null;
      const next = vector?.source ?? (await importRaster(file));
      if (ticket !== loadId.current) {
        URL.revokeObjectURL(next.url);
        return;
      }
      clearExtras();
      setLeft(false);
      setRight(false);
      setView(vector ? "result" : "original");
      setReduced(false);
      setColorEdits({});
      setSolo(null);
      setHidden([]);
      setOutline(false);
      setExportScope("all");
      setElapsed(null);
      setNodes(false);
      setMockup(false);
      savedLayouts.current = {};
      setCut({
        ...defaultCut,
        width: vector?.physicalWidth ?? defaultCut.width,
        mirror: material === "htv" && !vector?.source.mirrored,
      });
      traceJob.current?.cancel();
      generation.current++;
      if (sourceRef.current?.url.startsWith("blob:"))
        URL.revokeObjectURL(sourceRef.current.url);
      sourceRef.current = next;
      setSource(next);
      setPrintUrl(next.url);
      detected.current = false;
      setDoc(vector?.doc ?? null);
      setSilhouette(null);
      setCutResult(null);
      setDirty(false);
      setEngine("");
      setProfile("auto");
      setTraceSettings(defaultTrace);
      setZoom(1);
      setPan({ x: 0, y: 0 });
      setModule("vector");
      setTraceBusy(false);
      if (!vector) void convert(next, defaultTrace, false, next.url, true);
      setNotice(
        vector
          ? t(
              "SVG importado como geometría vectorial.",
              "SVG imported as vector geometry.",
            )
          : t(
              "Imagen importada. Lista para vectorizar.",
              "Image imported. Ready to trace.",
            ),
      );
    } catch (e) {
      if (ticket === loadId.current) setError(msg((e as Error).message));
    }
  }
  function loadDemo() {
    loadId.current++;
    clearExtras();
    setView("result");
    setOutline(false);
    setExportScope("all");
    const url = demoImage();
    const next = { url, width: 800, height: 800, name: "Alpine — sample.png" };
    if (sourceRef.current?.url.startsWith("blob:"))
      URL.revokeObjectURL(sourceRef.current.url);
    sourceRef.current = next;
    setSource(next);
    setPrintUrl(url);
    setSilhouette(null);
    setDoc(null);
    setCutResult(null);
    setModule("vector");
    setTraceSettings(defaultTrace);
    setProfile("auto");
    void convert(next, defaultTrace);
  }
  useEffect(() => {
    loadDemo();
    return () => {
      traceJob.current?.cancel();
      for (const url of extraURLs.current) URL.revokeObjectURL(url);
      cutJob.current?.cancel();
      if (sourceRef.current?.url.startsWith("blob:"))
        URL.revokeObjectURL(sourceRef.current.url);
    };
  }, []);
  useEffect(() => {
    const paste = (e: ClipboardEvent) => {
      const file =
        [...(e.clipboardData?.files || [])].find((f) =>
          f.type.startsWith("image/"),
        ) ??
        [...(e.clipboardData?.items || [])]
          .find((i) => i.kind === "file" && i.type.startsWith("image/"))
          ?.getAsFile();
      if (file) {
        e.preventDefault();
        void load(file);
      }
    };
    document.addEventListener("paste", paste);
    return () => document.removeEventListener("paste", paste);
  }, [lang]);
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "o") {
        e.preventDefault();
        fileRef.current?.click();
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "e") {
        e.preventDefault();
        setExportOpen(true);
      }
      if (e.key === "Escape") {
        setExportOpen(false);
        setHelp(false);
        setLeft(false);
        setRight(false);
      }
      if (e.key === "0" && !(e.target instanceof HTMLInputElement)) {
        setZoom(1);
        setPan({ x: 0, y: 0 });
      }
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, []);
  useEffect(() => {
    if (!auto || !dirty || !source || module !== "vector") return;
    const timer = setTimeout(() => void convert(), 450);
    return () => clearTimeout(timer);
  }, [traceSettings, auto, source, module]);
  const palette = useMemo(
    () => (doc ? [...new Set(doc.paths.map((p) => p.color))] : []),
    [doc],
  );
  const visibleDoc = useMemo(
    () =>
      doc
        ? {
            ...doc,
            paths: doc.paths
              .filter(
                (p) => !hidden.includes(p.color) && (!solo || p.color === solo),
              )
              .map((p) =>
                colorEdits[p.color]
                  ? { ...p, gradient: undefined, color: colorEdits[p.color] }
                  : p,
              ),
          }
        : null,
    [doc, hidden, solo, colorEdits],
  );
  const printSources = source
    ? [{ ...source, url: printUrl }, ...(module === "dtf" ? extras : [])]
    : [];
  const urls = printSources.map((f) => f.url);
  const designCount = printSources.length || 1;
  const maxRatio = Math.max(...printSources.map((f) => f.height / f.width), 0);
  const layoutSource = useMemo(
    () =>
      module === "print"
        ? silhouette
        : module === "dtf" && source
          ? {
              width: source.width,
              height: source.width * maxRatio,
              paths: [
                {
                  color: "#000000",
                  d: `M0 0H${source.width}V${source.width * maxRatio}H0Z`,
                },
              ],
            }
          : visibleDoc,
    [module, silhouette, source, visibleDoc, maxRatio],
  );
  useEffect(() => {
    if (module === "vector" || !layoutSource) {
      setCutResult(null);
      return;
    }
    setCutBusy(true);
    setCutResult(null);
    let active = true;
    const timer = setTimeout(() => {
      const settings =
        module === "dtf"
          ? {
              ...cut,
              copies: cut.copies * designCount,
              minArea: 0,
              offset: 0,
              weed: false,
              registration: false,
            }
          : cut;
      const job = workerJob<CutResult>({
        kind: "cut",
        doc: layoutSource,
        settings,
        silhouette: module === "print",
      });
      cutJob.current = job;
      job.promise
        .then((r) => {
          if (active) setCutResult(r);
        })
        .catch((e) => {
          if (active && e.message !== "cancelled") setError(msg(e.message));
        })
        .finally(() => {
          if (active) {
            setCutBusy(false);
            cutJob.current = null;
          }
        });
    }, 200);
    return () => {
      active = false;
      clearTimeout(timer);
      cutJob.current?.cancel();
      setCutBusy(false);
    };
  }, [layoutSource, cut, module, designCount]);
  function switchModule(next: Module) {
    if (next === module) return;
    if (module === "vector" && traceBusy && next === "dtf") cancel();
    savedLayouts.current[module] = cut;
    setLeft(false);
    setRight(false);
    setExportScope("all");
    setFormat(next === "print" || next === "dtf" ? "png" : "svg");
    setModule(next);
    setOutline(next === "cut");
    setNodes(false);
    setView("result");
    setZoom(1);
    setPan({ x: 0, y: 0 });
    setMockup(false);
    setError("");
    const initial = {
      ...defaultCut,
      width: cut.width,
      mirror: next === "cut" && material === "htv" && !source?.mirrored,
    };
    if (next === "print" || next === "dtf")
      Object.assign(initial, {
        sheetW: 210,
        sheetH: 297,
        offset: next === "print" ? 2 : 0,
      });
    setCut(savedLayouts.current[next] ?? initial);
    if (next === "print" && !silhouette)
      void convert(source, traceSettings, true, printUrl);
  }
  function cancel() {
    generation.current++;
    traceJob.current?.cancel();
    traceJob.current = null;
    cutJob.current?.cancel();
    cutJob.current = null;
    setTraceBusy(false);
    setCutBusy(false);
    setStage("");
    setNotice(msg("cancelled"));
  }
  function merge() {
    const map: Record<string, string> = { ...colorEdits };
    const leaders: string[] = [];
    const rgb = (c: string) =>
      [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16));
    for (const color of palette) {
      const current = map[color] || color,
        a = rgb(current);
      const target = leaders.find((l) => {
        const b = rgb(l);
        return Math.hypot(...a.map((v, i) => v - b[i])) <= mergeTolerance;
      });
      if (target) map[color] = target;
      else leaders.push(current);
    }
    setColorEdits(map);
    setNotice(
      t(
        "Paleta agrupada; activa «Unir por color» para soldar formas.",
        "Palette merged; enable “Union by color” to weld shapes.",
      ),
    );
  }
  async function applyBackground() {
    if (!source) return;
    try {
      setExportBusy(true);
      setError("");
      const url = await removeBackground(source.url, {
        ...traceSettings,
        removeBg: true,
      });
      setPrintUrl(url);
      setSilhouette(null);
      if (module === "print") void convert(source, traceSettings, true, url);
      setNotice(
        t(
          "Fondo eliminado de la imagen de impresión.",
          "Background removed from print image.",
        ),
      );
    } catch (e) {
      setError(msg((e as Error).message));
    } finally {
      setExportBusy(false);
    }
  }
  const activeDoc = module === "vector" ? visibleDoc : cutResult?.doc;
  const stats = useMemo(
    () =>
      activeDoc && module !== "dtf"
        ? {
            ...metrics(activeDoc),
            kb: (new Blob([svgDocument(activeDoc)]).size / 1024).toFixed(1),
          }
        : null,
    [activeDoc, module],
  );
  const factor = unit === "cm" ? 10 : unit === "in" ? 25.4 : 1;
  const hasRaster = module === "print" || module === "dtf";
  const canExport =
    module === "vector"
      ? !!visibleDoc?.paths.length
      : !!cutResult?.placed &&
        !cutResult.diagnostics.some((d) => d.severity === "error");
  const width = activeDoc?.width || source?.width || 800,
    height = activeDoc?.height || source?.height || 800;
  const nodePoints = useMemo(
    () =>
      nodes && activeDoc
        ? activeDoc.paths.flatMap((p) => pathNodes(p.d)).slice(0, 2000)
        : [],
    [nodes, activeDoc],
  );
  function vectorSvg() {
    return (
      <>
        <defs>
          {activeDoc?.paths.map(({ gradient: g }, i) => {
            if (!g) return null;
            const [a, b, c, d] = g.coords;
            const stops = g.stops.map((v, j) => (
              <stop key={j} offset={j / (g.stops.length - 1)} stopColor={v} />
            ));
            return g.kind === "linear" ? (
              <linearGradient
                key={i}
                id={"jvGrad" + i}
                gradientUnits="userSpaceOnUse"
                x1={a}
                y1={b}
                x2={c}
                y2={d}
              >
                {stops}
              </linearGradient>
            ) : (
              <radialGradient
                key={i}
                id={"jvGrad" + i}
                gradientUnits="userSpaceOnUse"
                cx={a}
                cy={b}
                r={c}
              >
                {stops}
              </radialGradient>
            );
          })}
        </defs>
        {activeDoc?.paths.map((p, i) => (
          <path
            key={i}
            d={p.d}
            fill={
              outline || p.role === "weed"
                ? "none"
                : p.gradient
                  ? "url(#jvGrad" + i + ")"
                  : p.color
            }
            stroke={
              outline || p.role === "weed" ? "var(--drawing-line)" : undefined
            }
            strokeWidth={outline || p.role === "weed" ? 1 : undefined}
            vectorEffect="non-scaling-stroke"
          />
        ))}
        {nodePoints.map((p, i) => (
          <circle
            key={"n" + i}
            cx={p.X}
            cy={p.Y}
            r={width / 400}
            fill="var(--accent)"
            stroke="var(--panel)"
            strokeWidth={width / 1800}
          />
        ))}
      </>
    );
  }
  function printSvg() {
    return (
      <>
        {module === "print" &&
          whiteBorder &&
          cutResult?.doc.paths.map((p, i) => (
            <path key={i} d={p.d} fill="#fff" />
          ))}
        {cutResult?.positions.map((p, i) => {
          const item = printSources[i % designCount];
          const h = (cut.width * item.height) / item.width;
          return (
            <g
              key={i}
              transform={`translate(${p.x + cutResult.designW / 2} ${p.y + cutResult.designH / 2}) rotate(${cut.rotation}) scale(${cut.mirror ? -1 : 1} 1)`}
            >
              <image
                href={item.url}
                x={-cut.width / 2}
                y={-h / 2}
                width={cut.width}
                height={h}
              />
            </g>
          );
        })}
        {module === "print" &&
          cutResult?.doc.paths.map((p, i) => (
            <path
              key={"c" + i}
              d={p.d}
              fill="none"
              stroke="#d44d70"
              strokeWidth=".2"
            />
          ))}
      </>
    );
  }
  async function exportFile(quick = false) {
    if (!canExport || !source) return;
    const scope = quick ? "all" : exportScope,
      fileType = quick ? "svg" : format;
    setExportBusy(true);
    setError("");
    try {
      let target =
        module === "vector"
          ? physicalDoc(visibleDoc!, cut.width)
          : cutResult!.doc;
      if (scope !== "all")
        target = {
          ...target,
          paths: target.paths.filter((p) => p.color === scope || p.role),
        };
      if (module !== "dtf" && !target.paths.some((p) => !p.role))
        throw new Error("empty");
      const basename =
        (source.name
          .replace(/\.[^.]+$/, "")
          .replace(/-MIRRORED(?=-|$)/g, "")
          .replace(/[^\p{L}\p{N} _-]/gu, "")
          .slice(0, 70) || "design") +
        (module === "vector" ? "-vector" : hasRaster ? "-print" : "-cut") +
        (mirroredOutput ? "-MIRRORED" : "") +
        (scope !== "all" ? "-" + scope.slice(1) : "");
      const mirror = mirroredOutput;
      let data: string | Uint8Array;
      let mime: string;
      if (fileType === "svg") {
        data = svgDocument(target, false, mirror);
        mime = "image/svg+xml";
      } else if (fileType === "dxf") {
        data = dxfDocument(target, cut.tolerance);
        mime = "application/dxf";
      } else if (fileType === "pdf") {
        data = hasRaster
          ? await printPdf(
              await printPng(
                urls,
                cutResult!,
                cut,
                dpi,
                module === "print" && whiteBorder,
              ),
              cut.sheetW,
              cut.sheetH,
            )
          : await pdfDocument(target);
        mime = "application/pdf";
      } else if (fileType === "png") {
        data = hasRaster
          ? await printPng(
              urls,
              cutResult!,
              cut,
              dpi,
              module === "print" && whiteBorder,
            )
          : await pngDocument(target, dpi);
        mime = "image/png";
      } else {
        const info = `js.vector\n${new Date().toISOString()}\n${target.width} × ${target.height} mm\nMaterial: ${module === "dtf" ? "DTF / sublimation" : module === "print" ? "Printable" : module === "vector" ? "Vector" : material}\nProfile: ${cutter}\nMirror / Espejo: ${mirror ? "YES / SÍ — DO NOT MIRROR AGAIN / NO VOLVER A ESPEJAR" : "NO"}\nTolerance: ${cut.tolerance} mm\nAll layers share the same viewBox, dimensions and origin.\nTodas las capas comparten dimensiones y origen.\n${cutResult?.diagnostics.map((d) => `${d.code}: ${d.count}`).join("\n") || ""}\nAlways verify imported dimensions and perform a test cut. Generic alignment marks are not proprietary machine registration marks.\nVerifica las dimensiones importadas y realiza una prueba física. Las marcas de alineación no son registros propietarios.\nNo white ink separation / No separación de tinta blanca.\n`;
        data = await zipDocument(
          target,
          { ...cut, mirror },
          info,
          hasRaster
            ? await printPng(
                urls,
                cutResult!,
                cut,
                dpi,
                module === "print" && whiteBorder,
              )
            : undefined,
          module === "dtf",
        );
        mime = "application/zip";
      }
      download(
        typeof data === "string" ? data : new Uint8Array(data).buffer,
        basename + "." + fileType,
        mime,
      );
      setNotice(t("Archivo exportado.", "File exported."));
      setExportOpen(false);
    } catch (e) {
      setError(msg((e as Error).message));
    } finally {
      setExportBusy(false);
    }
  }
  const effectiveDpi = source
    ? Math.round(source.width / (cut.width / 25.4))
    : 0;
  return (
    <div
      className="app"
      onDragOver={(e) => e.preventDefault()}
      onDrop={(e) => {
        e.preventDefault();
        if (e.dataTransfer.files[0]) void load(e.dataTransfer.files[0]);
      }}
    >
      <header className="topbar">
        <a className="wordmark" href="./" aria-label="js.vector">
          <span className="brand-mark">
            <svg viewBox="0 0 24 24">
              <path d="M4 5h16L12 20Z" />
              <rect x="2" y="3" width="4" height="4" />
              <rect x="18" y="3" width="4" height="4" />
              <rect x="10" y="18" width="4" height="4" />
            </svg>
          </span>
          js<span>.vector</span>
        </a>
        <span className="bar-divider" />
        <span className="filename" title={source?.name}>
          {source?.name || t("Sin título", "Untitled")}
        </span>
        <span className="local-badge">
          <ShieldCheck size={13} />
          {t("100 % local", "100% local")}
        </span>
        <div className="top-actions">
          <button
            className="icon-button"
            onClick={() => setHelp(true)}
            aria-label={t("Ayuda", "Help")}
          >
            <Info />
          </button>
          <button
            className="icon-button"
            onClick={() => setTheme(theme === "dark" ? "light" : "dark")}
            aria-label={t("Cambiar tema", "Toggle theme")}
          >
            {theme === "dark" ? <Sun /> : <Moon />}
          </button>
          <button
            className="language"
            onClick={() => setLang(lang === "es" ? "en" : "es")}
            aria-label="Language / Idioma"
          >
            {lang.toUpperCase()}
          </button>
          <button
            className="export-primary"
            onClick={() => {
              setExportScope("all");
              setFormat(
                hasRaster
                  ? "png"
                  : module === "cut" && cutter.startsWith("Silhouette")
                    ? "dxf"
                    : "svg",
              );
              setExportOpen(true);
            }}
            disabled={!canExport || cutBusy || traceBusy}
          >
            <Download size={15} />
            {t("Exportar", "Export")}
            <ChevronDown size={12} />
          </button>
        </div>
      </header>
      <nav className="modulebar" aria-label={t("Módulos", "Modules")}>
        <button
          className="mobile-panel icon-button"
          onClick={() => {
            setRight(false);
            setLeft(!left);
          }}
          aria-label={t("Abrir capas", "Open layers")}
        >
          <PanelLeft />
        </button>
        <div className="module-tabs">
          {(["vector", "cut", "print", "dtf"] as Module[]).map((m, i) => (
            <button
              key={m}
              aria-label={
                [
                  "Vector Studio",
                  "Cut Studio",
                  "Print & Cut",
                  "DTF / Sublimation",
                ][i]
              }
              className={module === m ? "active" : ""}
              onClick={() => switchModule(m)}
            >
              {i === 0 ? (
                <MousePointer2 size={14} />
              ) : i === 1 ? (
                <Scissors size={14} />
              ) : i === 2 ? (
                <ScanLine size={14} />
              ) : (
                <ImageIcon size={14} />
              )}
              <span>
                {
                  [
                    "Vector Studio",
                    "Cut Studio",
                    "Print & Cut",
                    "DTF / Sublimation",
                  ][i]
                }
              </span>
            </button>
          ))}
        </div>
        <span className="workspace-label">
          {t("ESPACIO DE TRABAJO", "WORKSPACE")}
        </span>
        <button
          className="mobile-panel icon-button"
          onClick={() => {
            setLeft(false);
            setRight(!right);
          }}
          aria-label={t("Abrir inspector", "Open inspector")}
        >
          <SlidersHorizontal />
        </button>
      </nav>
      <main className="workspace">
        <aside className={"sidebar left-panel " + (left ? "is-open" : "")}>
          <div className="panel-heading">
            {t("DOCUMENTO", "DOCUMENT")}
            <button
              className="mobile-panel icon-button"
              onClick={() => setLeft(false)}
              aria-label={t("Cerrar panel", "Close panel")}
            >
              <X />
            </button>
          </div>
          <div className="import-zone">
            <input
              ref={fileRef}
              type="file"
              accept="image/png,image/jpeg,image/webp,image/bmp,.bmp,image/svg+xml,.svg"
              hidden
              onChange={(e) => {
                if (e.target.files?.[0]) void load(e.target.files[0]);
                e.target.value = "";
              }}
            />
            <button
              className="import-button"
              onClick={() => fileRef.current?.click()}
            >
              <Upload size={16} />
              {t("Importar imagen", "Import image")}
              <kbd>⌘ O</kbd>
            </button>
            <p>
              {t(
                "Importa o pega una imagen. Se vectoriza sola.",
                "Import or paste an image to trace it automatically.",
              )}
            </p>
            <div className="file-preview">
              {source && (
                <img
                  src={source.url}
                  alt={t("Imagen original", "Original image")}
                />
              )}
              <div>
                <strong>{source?.name || "—"}</strong>
                <small>
                  {source
                    ? `${source.width} × ${source.height} px`
                    : "PNG · JPG · WebP · BMP"}
                </small>
              </div>
            </div>
            <button className="text-button" onClick={loadDemo}>
              {t("Cargar ejemplo", "Load sample")}
            </button>
          </div>
          <section>
            <h2>{t("PERFIL DE TRAZADO", "TRACE PRESET")}</h2>
            <select
              aria-label={t("Perfil", "Preset")}
              value={profile}
              onChange={(e) => {
                setProfile(e.target.value);
                if (e.target.value === "auto" && source) {
                  setDirty(false);
                  void convert(source, defaultTrace, false, source.url, true);
                  return;
                }
                updateTrace({ ...defaultTrace, ...profiles[e.target.value] });
              }}
            >
              {Object.entries(profileNames).map(([id, n]) => (
                <option key={id} value={id}>
                  {n[lang === "es" ? 0 : 1]}
                </option>
              ))}
            </select>
            <p className="muted">
              {doc?.paths.some((p) => p.gradient) && !dirty
                ? t(
                    "Degradado detectado. SVG y PDF conservan la transición. Al cambiar su color o preparar el corte se usa una tinta plana.",
                    "Gradient detected. SVG and PDF preserve the blend. Recoloring or preparing a cut uses a solid ink.",
                  )
                : engine === "Flat" &&
                    !dirty &&
                    doc &&
                    traceSettings.hierarchy === "cutout"
                  ? t(
                      "Colores planos detectados. Las capas comparten los mismos bordes.",
                      "Flat colors detected. Layers share the same boundaries.",
                    )
                  : profile === "auto" && engine === "Ink" && !dirty
                    ? t(
                        "Una tinta detectada. El blanco queda transparente.",
                        "Single ink detected. White becomes transparent.",
                      )
                    : traceSettings.engine === "ink"
                      ? t(
                          "Negro sobre blanco o transparencia. Ajusta el umbral para engrosar o adelgazar el trazo.",
                          "Black on white or transparency. Adjust threshold to change stroke weight.",
                        )
                      : t(
                          "Un punto de partida. Cada ajuste es editable.",
                          "A starting point. Every setting is editable.",
                        )}
            </p>
            {profile === "auto" && engine === "Ink" && !dirty && source && (
              <button
                className="full-button"
                disabled={traceBusy}
                onClick={() => {
                  const settings = {
                    ...defaultTrace,
                    engine: "vtracer" as const,
                    preview: reduced,
                  };
                  setProfile("logo");
                  setTraceSettings(settings);
                  void convert(source, settings);
                }}
              >
                {t("Conservar blanco y colores", "Keep white and colors")}
              </button>
            )}
          </section>
          <section className="layers-section">
            <h2>
              <Layers size={13} />
              {t("CAPAS DE COLOR", "COLOR LAYERS")}
              <span>{palette.length || "—"}</span>
            </h2>
            {palette.length ? (
              <>
                <div className="layer-controls">
                  <button
                    onClick={() => {
                      setHidden([]);
                      setSolo(null);
                    }}
                  >
                    {t("Ensamblado", "Assembled")}
                  </button>
                  <button
                    onClick={() => {
                      setColorEdits({});
                      setHidden([]);
                      setSolo(null);
                    }}
                    title={t("Restablecer paleta", "Reset palette")}
                  >
                    <Undo2 size={13} />
                  </button>
                </div>
                <div className="layer-list">
                  {palette.map((color, i) => (
                    <div
                      className={
                        "layer-row " + (solo === color ? "selected" : "")
                      }
                      key={color}
                    >
                      <input
                        type="checkbox"
                        aria-label={
                          t("Mostrar capa", "Show layer") + " " + (i + 1)
                        }
                        checked={!hidden.includes(color)}
                        onChange={(e) =>
                          setHidden((v) =>
                            e.target.checked
                              ? v.filter((c) => c !== color)
                              : [...v, color],
                          )
                        }
                      />
                      <input
                        type="color"
                        aria-label={
                          t("Color de capa", "Layer color") + " " + (i + 1)
                        }
                        value={colorEdits[color] || color}
                        onChange={(e) =>
                          setColorEdits((v) => ({
                            ...v,
                            [color]: e.target.value,
                          }))
                        }
                      />
                      <button
                        className="layer-name"
                        onClick={() => setSolo(solo === color ? null : color)}
                        title={t("Aislar capa", "Isolate layer")}
                      >
                        <strong>
                          {module === "vector" &&
                          !colorEdits[color] &&
                          doc?.paths.some(
                            (p) => p.gradient && p.color === color,
                          )
                            ? t("Degradado", "Gradient")
                            : t("Color", "Color")}{" "}
                          {String(i + 1).padStart(2, "0")}
                        </strong>
                        <small>
                          {(colorEdits[color] || color).toUpperCase()}
                        </small>
                      </button>
                      <small className="layer-count">
                        {doc?.paths.filter((p) => p.color === color).length}
                      </small>
                    </div>
                  ))}
                </div>
                <details>
                  <summary>
                    {t("Combinar colores similares", "Merge similar colors")}
                  </summary>
                  <NumberField
                    label={t("Distancia RGB", "RGB distance")}
                    value={mergeTolerance}
                    onChange={setMergeTolerance}
                    max={150}
                  />
                  <button className="full-button" onClick={merge}>
                    {t("Combinar paleta", "Merge palette")}
                  </button>
                </details>
              </>
            ) : (
              <p className="muted">
                {t(
                  "Vectoriza para separar los colores.",
                  "Trace an image to separate colors.",
                )}
              </p>
            )}
          </section>
          <div className="sidebar-bottom">
            <ShieldCheck size={16} />
            <p>
              {t("Tus imágenes se quedan aquí.", "Your images stay here.")}
              <small>
                {t("Sin cuentas. Sin subidas.", "No accounts. No uploads.")}
              </small>
            </p>
          </div>
        </aside>
        <div className="editor">
          <div className="viewbar">
            <div className="view-switch">
              {module === "vector" ? (
                [
                  ["result", t("Vector", "Vector")],
                  ["original", t("Original", "Original")],
                  ["side", t("Comparar", "Compare")],
                  ["slider", t("Divisor", "Slider")],
                  ["overlay", t("Superponer", "Overlay")],
                ].map(([id, label]) => (
                  <button
                    key={id}
                    className={view === id ? "selected" : ""}
                    onClick={() => setView(id)}
                  >
                    {label}
                  </button>
                ))
              ) : (
                <span className="sheet-caption">
                  {hasRaster
                    ? t("Lámina de impresión", "Print sheet")
                    : t("Lámina de corte", "Cut sheet")}{" "}
                  <b>
                    {fmt(cut.sheetW)} × {fmt(cut.sheetH)} mm
                  </b>
                </span>
              )}
            </div>
            <div className="view-options">
              {!hasRaster && (
                <button
                  className={outline ? "selected" : ""}
                  onClick={() => setOutline(!outline)}
                  title={t("Contornos", "Outlines")}
                >
                  <ScanLine size={15} />
                </button>
              )}
              <button
                className={nodes ? "selected" : ""}
                onClick={() => setNodes(!nodes)}
                disabled={hasRaster}
                title={t(
                  "Nodos (máx. 2000 visibles)",
                  "Nodes (max. 2000 shown)",
                )}
              >
                <svg viewBox="0 0 18 18" width="15" height="15">
                  <path d="M4 4h10v10H4Z" fill="none" stroke="currentColor" />
                  <path d="M2 2h4v4H2zM12 12h4v4h-4z" fill="currentColor" />
                </svg>
              </button>
            </div>
          </div>
          <div
            className="canvas-area"
            data-testid="canvas-area"
            onPointerDown={(e) => {
              if ((e.target as HTMLElement).closest("button,input")) return;
              {
                e.currentTarget.setPointerCapture(e.pointerId);
                drag.current = {
                  x: e.clientX,
                  y: e.clientY,
                  px: pan.x,
                  py: pan.y,
                };
              }
            }}
            onPointerMove={(e) => {
              if (drag.current)
                setPan({
                  x: drag.current.px + e.clientX - drag.current.x,
                  y: drag.current.py + e.clientY - drag.current.y,
                });
            }}
            onPointerUp={() => (drag.current = null)}
            onPointerCancel={() => (drag.current = null)}
            onWheel={(e) => {
              if (e.ctrlKey || e.metaKey)
                setZoom((z) =>
                  Math.max(0.15, Math.min(6, z - e.deltaY * 0.004)),
                );
            }}
          >
            <div className="ruler horizontal">
              {Array.from({ length: 11 }, (_, i) => (
                <span key={i}>{Math.round((width * i) / 10)}</span>
              ))}
            </div>
            <div className="canvas-meta">
              <span>
                {module === "vector"
                  ? t("MESA DE TRABAJO", "ARTBOARD")
                  : t("LÁMINA", "SHEET")}{" "}
                01
              </span>
              <span>{module === "vector" ? "px" : "mm"}</span>
            </div>
            <div className="tool-rail">
              <button
                className="selected"
                onClick={() => {
                  setPan({ x: 0, y: 0 });
                }}
                title={t("Centrar diseño", "Center design")}
              >
                <Move />
              </button>
              <span />
              <button
                onClick={() => {
                  setZoom(1);
                  setPan({ x: 0, y: 0 });
                }}
                title={t("Ajustar al área visible", "Fit to view")}
              >
                <Maximize />
              </button>
            </div>
            <div
              className={
                "artboard-wrap " +
                (view === "side" && module === "vector" ? "side-by-side" : "") +
                (mockup ? " mockup" : "")
              }
              style={{
                ...{
                  "--ratio": mockup
                    ? 1
                    : ((view === "side" && module === "vector" ? 2.04 : 1) *
                        width) /
                      height,
                },
                transform: `translate(${pan.x}px,${pan.y}px) scale(${zoom})`,
                aspectRatio: mockup
                  ? "1"
                  : view === "side" && module === "vector"
                    ? `${width * 2 + width * 0.04}/${height}`
                    : `${width}/${height}`,
              }}
            >
              {mockup ? (
                <svg
                  className="shirt"
                  viewBox="0 0 500 500"
                  aria-label={t(
                    "Mockup propio de polera",
                    "Original T-shirt mockup",
                  )}
                >
                  <path
                    d="M155 60L75 95 28 207l80 31 28-61v270h228V177l28 61 80-31L425 95l-80-35c-12 45-178 45-190 0Z"
                    fill="#eae9e4"
                    stroke="#bcbdb9"
                    strokeWidth="2"
                  />
                  <path
                    d="M155 60c35 65 155 65 190 0"
                    fill="none"
                    stroke="#c0c2bb"
                    strokeWidth="3"
                  />
                  <image
                    href={printUrl}
                    x="170"
                    y="160"
                    width="160"
                    height={
                      (160 * (source?.height || 1)) / (source?.width || 1)
                    }
                  />
                </svg>
              ) : (
                <>
                  {view === "side" && module === "vector" && (
                    <div className="artboard checker">
                      <span className="artboard-tag">
                        {t("Original", "Original")}
                      </span>
                      <svg viewBox={`0 0 ${width} ${height}`}>
                        <image
                          href={source?.url}
                          width={width}
                          height={height}
                        />
                      </svg>
                    </div>
                  )}
                  <div
                    className={
                      "artboard " + (module === "vector" ? "checker" : "sheet")
                    }
                  >
                    <span className="artboard-tag">
                      {module === "vector"
                        ? view === "original"
                          ? t("Original", "Original")
                          : t("Vector", "Vector")
                        : mirroredOutput
                          ? t("ESPEJADO", "MIRRORED")
                          : t("VISTA FRONTAL", "FRONT VIEW")}
                    </span>
                    <svg
                      data-testid="artwork"
                      viewBox={`0 0 ${width} ${height}`}
                      aria-label={t(
                        "Vista previa del diseño",
                        "Design preview",
                      )}
                    >
                      {module === "vector" ? (
                        <>
                          {view !== "original" && doc && (
                            <g opacity={view === "overlay" ? 0.55 : 1}>
                              {vectorSvg()}
                            </g>
                          )}
                          {(!doc ||
                            view === "original" ||
                            view === "overlay" ||
                            view === "slider") && (
                            <image
                              href={source?.url}
                              width={width}
                              height={height}
                              style={
                                view === "slider"
                                  ? {
                                      clipPath: `inset(0 ${100 - divider}% 0 0)`,
                                    }
                                  : undefined
                              }
                              opacity={view === "overlay" ? 0.45 : 1}
                            />
                          )}
                        </>
                      ) : (
                        <>
                          <rect
                            x={cut.margin}
                            y={cut.margin}
                            width={Math.max(0, cut.sheetW - cut.margin * 2)}
                            height={Math.max(0, cut.sheetH - cut.margin * 2)}
                            fill="none"
                            stroke="#c5c8c5"
                            strokeWidth=".25"
                            strokeDasharray="2 2"
                          />
                          {hasRaster ? printSvg() : vectorSvg()}
                        </>
                      )}
                    </svg>
                    {view === "slider" && module === "vector" && (
                      <div
                        className="compare-line"
                        onPointerDown={(e) => {
                          e.stopPropagation();
                          e.currentTarget.setPointerCapture(e.pointerId);
                        }}
                        onPointerMove={(e) => {
                          if (e.currentTarget.hasPointerCapture(e.pointerId)) {
                            const box =
                              e.currentTarget.parentElement!.getBoundingClientRect();
                            setDivider(
                              Math.max(
                                0,
                                Math.min(
                                  100,
                                  (100 * (e.clientX - box.left)) / box.width,
                                ),
                              ),
                            );
                          }
                        }}
                        style={{ left: divider + "%" }}
                      >
                        <span>↔</span>
                      </div>
                    )}
                  </div>
                </>
              )}
            </div>
            {module === "vector" && !doc && source && !traceBusy && (
              <button className="ready-trace" onClick={() => void convert()}>
                <Play />
                {t("Vectorizar imagen", "Trace imported image")}
              </button>
            )}
            {module === "cut" && !doc && (
              <div className="canvas-empty">
                <Scissors size={24} />
                <strong>
                  {t("Primero crea un vector", "Create a vector first")}
                </strong>
                <button onClick={() => switchModule("vector")}>
                  Vector Studio
                </button>
              </div>
            )}
            {(traceBusy || cutBusy) && (
              <div className="processing" role="status">
                <span className="spinner" />
                {msg(traceBusy ? stage : "cut")}
                <button onClick={cancel}>{t("Cancelar", "Cancel")}</button>
              </div>
            )}
            <div className="zoom-bar">
              {module === "vector" &&
                !traceBusy &&
                !source?.url.startsWith("blob:") && (
                  <button
                    className="quick-svg"
                    onClick={() => fileRef.current?.click()}
                  >
                    <Upload size={14} />
                    {t("Elegir imagen", "Choose image")}
                  </button>
                )}
              {module === "vector" &&
                canExport &&
                !dirty &&
                !traceBusy &&
                !reduced &&
                source?.url.startsWith("blob:") && (
                  <button
                    className="quick-svg"
                    disabled={exportBusy}
                    onClick={() => void exportFile(true)}
                    aria-label={t("Descargar SVG", "Download SVG")}
                  >
                    <Download size={14} /> SVG
                  </button>
                )}
              <button
                onClick={() => setZoom((z) => Math.max(0.15, z - 0.25))}
                aria-label={t("Alejar", "Zoom out")}
              >
                <ZoomOut />
              </button>
              <span>{Math.round(zoom * 100)}%</span>
              <button
                onClick={() => setZoom((z) => Math.min(6, z + 0.25))}
                aria-label={t("Acercar", "Zoom in")}
              >
                <ZoomIn />
              </button>
              <span className="bar-divider" />
              <button
                onClick={() => {
                  setZoom(1);
                  setPan({ x: 0, y: 0 });
                }}
                aria-label={t("Ajustar", "Fit")}
              >
                <Maximize />
              </button>
            </div>
          </div>
          {view === "slider" && module === "vector" && (
            <div className="comparison-control">
              <span>{t("Original", "Original")}</span>
              <input
                aria-label={t("Posición del divisor", "Comparison divider")}
                type="range"
                min="0"
                max="100"
                value={divider}
                onChange={(e) => setDivider(Number(e.target.value))}
              />
              <span>{t("Vector", "Vector")}</span>
            </div>
          )}
          <div className="editor-caption">
            <span>
              {module === "vector"
                ? t(
                    "Arrastra para desplazar · 0 para ajustar",
                    "Drag to pan · 0 to fit",
                  )
                : t(
                    "Dimensiones en milímetros · verifica al importar",
                    "Dimensions in millimeters · verify on import",
                  )}
            </span>
            <span>
              {module === "vector"
                ? (doc ? reduced : traceSettings.preview)
                  ? t("Vista previa ≤800 px", "Preview ≤800 px")
                  : t("Resolución completa*", "Full resolution*")
                : cutResult
                  ? `${cutResult.placed} / ${cut.copies * designCount} ${t("copias", "copies")}`
                  : "—"}
            </span>
          </div>
        </div>
        <aside className={"sidebar inspector " + (right ? "is-open" : "")}>
          <div className="panel-heading">
            <span>
              <SlidersHorizontal size={13} />
              {t("INSPECTOR", "INSPECTOR")}
            </span>
            <button
              className="icon-button"
              title={t("Restablecer parámetros", "Reset parameters")}
              onClick={() => {
                if (module === "vector") {
                  setTraceSettings(defaultTrace);
                  setProfile("auto");
                  setDirty(false);
                  if (source)
                    void convert(source, defaultTrace, false, source.url, true);
                } else
                  setCut({
                    ...defaultCut,
                    mirror:
                      module === "cut" &&
                      material === "htv" &&
                      !source?.mirrored,
                  });
              }}
            >
              <RotateCcw size={13} />
            </button>
            <button
              className="mobile-panel icon-button"
              onClick={() => setRight(false)}
              aria-label={t("Cerrar inspector", "Close inspector")}
            >
              <X />
            </button>
          </div>
          {module === "vector" ? (
            <>
              <section>
                <h2>{t("VECTORIZACIÓN", "VECTORIZATION")}</h2>
                <Field label={t("Motor", "Engine")}>
                  <select
                    value={traceSettings.engine}
                    onChange={(e) =>
                      updateTrace({
                        engine: e.target.value as TraceSettings["engine"],
                      })
                    }
                  >
                    <option value="auto">{t("Automático", "Automatic")}</option>
                    <option value="vtracer">VTracer · WASM</option>
                    <option value="ink">
                      {t("Una tinta · subpíxel", "Single ink · subpixel")}
                    </option>
                    <option value="imagetracer">ImageTracerJS</option>
                  </select>
                </Field>
                <div className="segmented">
                  {(["color", "mono", "gray"] as const).map((m, i) => (
                    <button
                      className={traceSettings.mode === m ? "selected" : ""}
                      key={m}
                      onClick={() => updateTrace({ mode: m })}
                    >
                      {
                        [
                          t("Color", "Color"),
                          t("B/N", "B&W"),
                          t("Grises", "Gray"),
                        ][i]
                      }
                    </button>
                  ))}
                </div>
                {traceSettings.mode !== "mono" ? (
                  <Field label={t("Colores", "Colors")}>
                    <div className="range-row">
                      <input
                        aria-label={t("Colores", "Colors")}
                        type="range"
                        min="2"
                        max="64"
                        value={traceSettings.colors}
                        onChange={(e) =>
                          updateTrace({ colors: Number(e.target.value) })
                        }
                      />
                      <output>{traceSettings.colors}</output>
                    </div>
                  </Field>
                ) : (
                  <NumberField
                    label={t("Umbral", "Threshold")}
                    value={traceSettings.threshold}
                    min={1}
                    max={254}
                    onChange={(v) => updateTrace({ threshold: v })}
                  />
                )}
                <Field label={t("Regiones", "Regions")}>
                  <select
                    disabled={
                      traceSettings.engine === "imagetracer" ||
                      traceSettings.mode === "mono"
                    }
                    value={traceSettings.hierarchy}
                    onChange={(e) =>
                      updateTrace({
                        hierarchy: e.target.value as "stacked" | "cutout",
                      })
                    }
                  >
                    <option value="cutout">
                      {t("Independientes", "Independent")}
                    </option>
                    <option value="stacked">
                      {t("Superpuestas", "Overlapping")}
                    </option>
                  </select>
                </Field>
              </section>
              <section>
                <h2>{t("DETALLE Y CURVAS", "DETAIL & CURVES")}</h2>
                <NumberField
                  label={t("Filtro de componentes", "Component filter")}
                  value={traceSettings.speckle}
                  max={30}
                  onChange={(v) => updateTrace({ speckle: v })}
                  suffix={traceSettings.engine === "ink" ? "px²" : "px"}
                />
                <NumberField
                  label={t("Suavizado / ruido", "Smoothing / noise")}
                  value={traceSettings.smooth}
                  max={2}
                  onChange={(v) => updateTrace({ smooth: v })}
                />
                <NumberField
                  label={t("Tolerancia de ajuste", "Fitting tolerance")}
                  value={traceSettings.detail}
                  min={0.25}
                  max={4}
                  step={0.25}
                  onChange={(v) => updateTrace({ detail: v })}
                />
                <Toggle
                  label={t("Ajustar curvas Bézier", "Fit Bézier curves")}
                  value={traceSettings.curves}
                  onChange={(v) => updateTrace({ curves: v })}
                />
              </section>
              <section>
                <h2>{t("FONDO", "BACKGROUND")}</h2>
                <Toggle
                  label={t(
                    "Eliminar color de fondo",
                    "Remove background color",
                  )}
                  value={traceSettings.removeBg}
                  onChange={(v) => updateTrace({ removeBg: v })}
                />
                <Field label={t("Color de fondo", "Background color")}>
                  <input
                    type="color"
                    aria-label={t("Color de fondo", "Background color")}
                    value={traceSettings.bg}
                    onChange={(e) => updateTrace({ bg: e.target.value })}
                  />
                </Field>
                <NumberField
                  label={t("Tolerancia de fondo", "Background tolerance")}
                  value={traceSettings.bgTolerance}
                  max={100}
                  onChange={(v) => updateTrace({ bgTolerance: v })}
                />
                <p className="muted">
                  {t(
                    "La transparencia se conserva. El trazado usa un umbral alfa de 50 %.",
                    "Transparency is preserved. Tracing uses a 50% alpha threshold.",
                  )}
                </p>
              </section>
              <section>
                <Toggle
                  label={t(
                    "Vista previa rápida (800 px)",
                    "Quick preview (800 px)",
                  )}
                  value={traceSettings.preview}
                  onChange={(v) => updateTrace({ preview: v })}
                />
                <Toggle
                  label={t(
                    "Aplicar cambios al ajustar",
                    "Apply edits automatically",
                  )}
                  value={auto}
                  onChange={setAuto}
                />
                <p className="muted">
                  {t(
                    "*Completo: hasta 4096 px por lado y 16 MP. No se escala hacia arriba.",
                    "*Full: up to 4096 px per side and 16 MP. No upscaling.",
                  )}
                </p>
              </section>
              <div className="inspector-action">
                <button
                  className="action-button"
                  disabled={!source}
                  onClick={() =>
                    traceBusy
                      ? cancel()
                      : void convert(
                          source,
                          traceSettings,
                          false,
                          printUrl,
                          !dirty && detected.current,
                        )
                  }
                >
                  {traceBusy ? <Square size={14} /> : <Play size={14} />}{" "}
                  {traceBusy
                    ? t("Cancelar", "Cancel")
                    : t("Vectorizar", "Trace image")}
                </button>
                {reduced && doc && !traceBusy && (
                  <button
                    className="full-button"
                    onClick={() => {
                      const full = { ...traceSettings, preview: false };
                      setTraceSettings(full);
                      setDirty(false);
                      void convert(
                        source,
                        full,
                        false,
                        printUrl,
                        !dirty && detected.current,
                      );
                    }}
                  >
                    {t(
                      "Vectorizar a resolución completa",
                      "Trace at full resolution",
                    )}
                  </button>
                )}
                {dirty && doc && (
                  <small>
                    {t(
                      "Hay ajustes pendientes de aplicar",
                      "Settings have unapplied changes",
                    )}
                  </small>
                )}
                <button
                  className="full-button"
                  disabled={!doc}
                  onClick={() => switchModule("cut")}
                >
                  <Scissors size={14} />
                  {t("Preparar para corte", "Prepare for cutting")}
                </button>
              </div>
            </>
          ) : (
            <>
              <section>
                <h2>
                  {hasRaster
                    ? t("PREPARACIÓN DE IMPRESIÓN", "PRINT PREPARATION")
                    : t("MATERIAL Y MÁQUINA", "MATERIAL & MACHINE")}
                </h2>
                {module === "cut" && (
                  <>
                    <Field label={t("Material", "Material")}>
                      <select
                        value={material}
                        onChange={(e) => {
                          setMaterial(e.target.value);
                          updateCut({
                            mirror:
                              e.target.value === "htv" && !source?.mirrored,
                          });
                        }}
                      >
                        <option value="htv">
                          {t(
                            "Vinilo textil · HTV",
                            "Heat transfer vinyl · HTV",
                          )}
                        </option>
                        <option value="vinyl">
                          {t("Vinilo adhesivo", "Adhesive vinyl")}
                        </option>
                        <option value="print">
                          {t("Material imprimible", "Printable material")}
                        </option>
                        <option value="paper">
                          {t("Papel / cartulina", "Paper / cardstock")}
                        </option>
                        <option value="custom">
                          {t("Personalizado", "Custom")}
                        </option>
                      </select>
                    </Field>
                    <Field label={t("Perfil de exportación", "Export profile")}>
                      <select
                        value={cutter}
                        onChange={(e) => setCutter(e.target.value)}
                      >
                        {cutterNames.map((n) => (
                          <option key={n} value={n}>
                            {n === "Generic plotter"
                              ? t("Plotter genérico", "Generic plotter")
                              : n === "Custom"
                                ? t("Personalizado", "Custom")
                                : n}
                          </option>
                        ))}
                      </select>
                    </Field>
                    <p className="muted">
                      {cutter.startsWith("Silhouette")
                        ? t(
                            "Studio Basic: DXF. SVG requiere Designer o superior.",
                            "Studio Basic: DXF. SVG requires Designer or higher.",
                          )
                        : cutter.startsWith("Cricut")
                          ? t(
                              "SVG recomendado. DXF solo en escritorio.",
                              "SVG recommended. DXF on desktop only.",
                            )
                          : cutter.startsWith("Brother")
                            ? t(
                                "Importa SVG o DXF en CanvasWorkspace.",
                                "Import SVG or DXF into CanvasWorkspace.",
                              )
                            : t(
                                "Comprueba unidades y formato en tu software.",
                                "Check units and format in your software.",
                              )}
                    </p>
                  </>
                )}
                <Toggle
                  label={t("Espejo horizontal", "Horizontal mirror")}
                  value={cut.mirror}
                  onChange={(v) => updateCut({ mirror: v })}
                />
                {source?.mirrored && (
                  <p className="callout">
                    {t(
                      "El SVG de origen ya venía espejado. Activar el espejo invierte esa orientación.",
                      "The source SVG was already mirrored. Turning on mirror reverses that orientation.",
                    )}
                  </p>
                )}
                {mirroredOutput && (
                  <p className="callout">
                    {t(
                      "Archivo ya espejado. Desactiva el espejo en el software de corte.",
                      "File already mirrored. Disable mirroring in the cutter software.",
                    )}
                  </p>
                )}
              </section>
              <section>
                {module === "dtf" && (
                  <>
                    <input
                      ref={extraFiles}
                      hidden
                      type="file"
                      multiple
                      accept="image/png,image/jpeg,image/webp,image/bmp"
                      aria-label={t("Archivos adicionales", "Additional files")}
                      onChange={(e) => {
                        void addDesigns(Array.from(e.target.files || []));
                        e.target.value = "";
                      }}
                    />
                    <button
                      className="full-button"
                      onClick={() => extraFiles.current?.click()}
                    >
                      <Upload />
                      {t("Añadir diseños a la lámina", "Add designs to sheet")}
                    </button>
                    <p className="muted">
                      {t(
                        "Ancho común y alto proporcional. El fondo se edita en la imagen principal.",
                        "Shared width and proportional height. Background edits apply to the primary image.",
                      )}
                    </p>
                    {extras.map((f, i) => (
                      <div key={f.url} className="extra-file">
                        <img src={f.url} alt="" />
                        <span>{f.name}</span>
                        <button
                          aria-label={t("Quitar ", "Remove ") + f.name}
                          onClick={() => {
                            setExtras(extras.filter((_, j) => j !== i));
                            extraURLs.current.delete(f.url);
                            URL.revokeObjectURL(f.url);
                          }}
                        >
                          <X />
                        </button>
                      </div>
                    ))}
                    <hr />
                  </>
                )}
                <h2>{t("DIMENSIONES DEL DISEÑO", "DESIGN DIMENSIONS")}</h2>
                <Field label={t("Unidades", "Units")}>
                  <select
                    value={unit}
                    onChange={(e) => setUnit(e.target.value)}
                  >
                    <option value="mm">mm</option>
                    <option value="cm">cm</option>
                    <option value="in">in</option>
                  </select>
                </Field>
                <NumberField
                  label={t("Ancho", "Width")}
                  value={cut.width / factor}
                  onChange={(v) => updateCut({ width: v * factor })}
                  min={0.1 / factor}
                  max={2000 / factor}
                  step={1 / factor}
                  suffix={unit}
                />
                <div className="field">
                  <span>{t("Alto proporcional", "Proportional height")}</span>
                  <output>
                    {fmt(
                      (cut.width * (source?.height || 1)) /
                        (source?.width || 1) /
                        factor,
                    )}{" "}
                    {unit}
                  </output>
                </div>
                <NumberField
                  label={t("Rotación", "Rotation")}
                  value={cut.rotation}
                  min={-180}
                  max={180}
                  onChange={(v) => updateCut({ rotation: v })}
                  suffix="°"
                />
                <p className="muted">
                  {t(
                    "El tamaño incluye el margen transparente de la imagen original.",
                    "Size includes transparent padding in the original image.",
                  )}
                </p>
                <button
                  className="full-button"
                  onClick={() => {
                    const aspect =
                        module === "dtf"
                          ? maxRatio
                          : (source?.height || 1) / (source?.width || 1),
                      a = (cut.rotation * Math.PI) / 180;
                    const rw =
                        Math.abs(Math.cos(a)) + aspect * Math.abs(Math.sin(a)),
                      rh =
                        Math.abs(Math.sin(a)) + aspect * Math.abs(Math.cos(a));
                    const pad =
                      2 *
                      (cut.margin +
                        Math.max(0, cut.offset) +
                        (cut.weed ? 3 : 0) +
                        (cut.registration ? 5 : 0));
                    updateCut({
                      width: Math.max(
                        0.1,
                        Math.min(
                          (cut.sheetW - pad) / rw,
                          (cut.sheetH - pad) / rh,
                        ) - 0.01,
                      ),
                      copies: 1,
                    });
                  }}
                >
                  {t("Ajustar a la lámina", "Fit to sheet")}
                </button>
              </section>
              <section>
                <h2>{t("LÁMINA Y COPIAS", "SHEET & COPIES")}</h2>
                <Field label={t("Tamaño de lámina", "Sheet size")}>
                  <select
                    value=""
                    onChange={(e) => {
                      const [w, h] = e.target.value.split("x").map(Number);
                      if (w && h) updateCut({ sheetW: w, sheetH: h });
                    }}
                  >
                    <option value="">
                      {t("Personalizado / elegir…", "Custom / choose…")}
                    </option>
                    <option value="210x297">A4 · 210 × 297 mm</option>
                    <option value="297x420">A3 · 297 × 420 mm</option>
                    <option value="215.9x279.4">
                      {t("Carta", "Letter")} · 216 × 279 mm
                    </option>
                    <option value="305x305">12 × 12 in · 305 mm</option>
                    <option value="203x305">8 × 12 in · 203 × 305 mm</option>
                  </select>
                </Field>
                <div className="two-fields">
                  <NumberField
                    label={t("Lámina: ancho", "Sheet width")}
                    value={cut.sheetW}
                    min={10}
                    max={2000}
                    onChange={(v) => updateCut({ sheetW: v })}
                    suffix="mm"
                  />
                  <NumberField
                    label={t("Lámina: alto", "Sheet height")}
                    value={cut.sheetH}
                    min={10}
                    max={2000}
                    onChange={(v) => updateCut({ sheetH: v })}
                    suffix="mm"
                  />
                </div>
                <NumberField
                  label={t("Margen", "Margin")}
                  value={cut.margin}
                  max={100}
                  onChange={(v) => updateCut({ margin: v })}
                  suffix="mm"
                />
                <NumberField
                  label={
                    designCount > 1
                      ? t("Copias por diseño", "Copies per design")
                      : t("Copias", "Copies")
                  }
                  value={cut.copies}
                  min={1}
                  max={Math.floor(500 / designCount)}
                  onChange={(v) => updateCut({ copies: Math.round(v) })}
                />
                <NumberField
                  label={t("Separación", "Spacing")}
                  value={cut.gap}
                  max={100}
                  onChange={(v) => updateCut({ gap: v })}
                  suffix="mm"
                />
                <button
                  className="full-button"
                  disabled={!cutResult || cutResult.capacity < designCount}
                  onClick={() =>
                    updateCut({
                      copies: Math.floor(
                        Math.min(500, cutResult?.capacity || 1) / designCount,
                      ),
                    })
                  }
                >
                  {t("Llenar lámina (retícula)", "Fill sheet (grid)")}
                </button>
              </section>
              {module !== "dtf" && (
                <section>
                  <h2>{t("CONTORNOS DE CORTE", "CUT CONTOURS")}</h2>
                  <NumberField
                    label={t(
                      "Offset (+ exterior / − interior)",
                      "Offset (+ outside / − inside)",
                    )}
                    value={cut.offset}
                    min={-20}
                    max={20}
                    step={0.1}
                    onChange={(v) => updateCut({ offset: v })}
                    suffix="mm"
                  />
                  <NumberField
                    label={t("Tolerancia de curvas", "Curve tolerance")}
                    value={cut.tolerance}
                    min={0.01}
                    max={1}
                    step={0.01}
                    onChange={(v) => updateCut({ tolerance: v })}
                    suffix="mm"
                  />
                  <NumberField
                    label={t("Área mínima", "Minimum area")}
                    value={cut.minArea}
                    min={0}
                    max={100}
                    step={0.1}
                    onChange={(v) => updateCut({ minArea: v })}
                    suffix="mm²"
                  />
                  {module === "cut" && (
                    <>
                      <Toggle
                        label={t(
                          "Conservar curvas cuando sea posible",
                          "Preserve curves where possible",
                        )}
                        value={cut.preserveCurves}
                        onChange={(v) => updateCut({ preserveCurves: v })}
                      />
                      <p className="muted">
                        {t(
                          "Uniones, offsets y reparación compleja usan polilíneas con tolerancia.",
                          "Unions, offsets and complex repair use polylines within tolerance.",
                        )}
                      </p>
                      <Toggle
                        label={t(
                          "Unir formas del mismo color",
                          "Union shapes of the same color",
                        )}
                        value={cut.union}
                        onChange={(v) => updateCut({ union: v })}
                      />
                      <Toggle
                        label={t(
                          "Eliminar solapes entre capas",
                          "Remove overlaps between layers",
                        )}
                        value={cut.independent}
                        onChange={(v) => updateCut({ independent: v })}
                      />
                      <p className="muted">
                        {t(
                          "Activa solo si deseas regiones independientes. Puede cambiar el montaje.",
                          "Enable only for independent regions. May change the assembly.",
                        )}
                      </p>
                      <Toggle
                        label={t("Marco de descarte", "Weeding box")}
                        value={cut.weed}
                        onChange={(v) => updateCut({ weed: v })}
                      />
                      <Toggle
                        label={t(
                          "Marcas de alineación comunes",
                          "Common alignment marks",
                        )}
                        value={cut.registration}
                        onChange={(v) => updateCut({ registration: v })}
                      />
                      <p className="muted">
                        {t(
                          "Marcas para montaje manual. No son registros de Cricut ni Silhouette.",
                          "Marks for manual assembly. Not Cricut or Silhouette registration.",
                        )}
                      </p>
                    </>
                  )}
                  {module === "print" && (
                    <Toggle
                      label={t(
                        "Borde blanco imprimible",
                        "Printable white border",
                      )}
                      value={whiteBorder}
                      onChange={setWhiteBorder}
                    />
                  )}
                </section>
              )}
              {hasRaster && (
                <section>
                  <h2>{t("IMAGEN Y RESOLUCIÓN", "IMAGE & RESOLUTION")}</h2>
                  <NumberField
                    label="DPI"
                    value={dpi}
                    min={72}
                    max={1200}
                    onChange={setDpi}
                  />
                  <p className={effectiveDpi < 150 ? "callout" : "muted"}>
                    {t("Resolución efectiva", "Effective resolution")}:{" "}
                    {effectiveDpi} DPI.{" "}
                    {t(
                      "Más DPI de exportación no añade detalle.",
                      "Higher export DPI does not add detail.",
                    )}
                  </p>
                  <Field label={t("Fondo a eliminar", "Background to remove")}>
                    <input
                      type="color"
                      aria-label={t("Fondo a eliminar", "Background to remove")}
                      value={traceSettings.bg}
                      onChange={(e) => updateTrace({ bg: e.target.value })}
                    />
                  </Field>
                  <NumberField
                    label={t("Tolerancia de fondo", "Background tolerance")}
                    value={traceSettings.bgTolerance}
                    max={100}
                    onChange={(v) => updateTrace({ bgTolerance: v })}
                  />
                  <button
                    className="full-button"
                    disabled={exportBusy}
                    onClick={() => void applyBackground()}
                  >
                    {t(
                      "Eliminar fondo por color",
                      "Remove background by color",
                    )}
                  </button>
                  <button
                    className="text-button"
                    onClick={() => {
                      if (source) {
                        setPrintUrl(source.url);
                        setSilhouette(null);
                        if (module === "print")
                          void convert(source, traceSettings, true, source.url);
                      }
                    }}
                  >
                    {t("Restaurar imagen original", "Restore original image")}
                  </button>
                  {module === "dtf" && (
                    <>
                      <Toggle
                        label={t("Vista previa en polera", "T-shirt preview")}
                        value={mockup}
                        onChange={setMockup}
                      />
                      <p className="muted">
                        {t(
                          "Mockup orientativo. Sin separación de tinta blanca ni archivos RIP.",
                          "Illustrative mockup. No white ink separations or RIP files.",
                        )}
                      </p>
                    </>
                  )}
                </section>
              )}
              <section className="diagnostics">
                <h2>{t("REVISIÓN DEL DISEÑO", "DESIGN CHECK")}</h2>
                {cutBusy ? (
                  <p>{msg("cut")}</p>
                ) : cutResult ? (
                  <>
                    <p className="check-summary">
                      <Check size={14} />
                      {t("Geometría procesada", "Geometry processed")} ·{" "}
                      {cutResult.placed} {t("copias", "copies")}
                    </p>
                    {cutResult.diagnostics.map((d, i) => (
                      <p key={i} className={"diagnostic " + d.severity}>
                        {msg(d.code)} <b>{d.count}</b>
                      </p>
                    ))}
                    {module !== "dtf" && (
                      <>
                        <p className="muted">
                          {t(
                            "Se cierran contornos y eliminan duplicados y degenerados automáticamente. Los detalles bajo el área mínima se eliminan.",
                            "Contours are closed; duplicates and degenerate geometry are removed automatically. Details below minimum area are removed.",
                          )}
                        </p>
                        <p className="callout">
                          {t(
                            "Revisión geométrica, no certificación de corte. Comprueba medidas y realiza un corte de prueba.",
                            "Geometry check, not a cutting certification. Verify dimensions and perform a test cut.",
                          )}
                        </p>
                      </>
                    )}
                  </>
                ) : (
                  <p className="muted">
                    {t("Esperando geometría.", "Waiting for geometry.")}
                  </p>
                )}
              </section>
            </>
          )}
        </aside>
      </main>
      <footer className="statusbar">
        <div
          role="status"
          className={error ? "status-error" : "status-message"}
        >
          {error ? (
            <>
              <Info size={13} />
              {error}
              <button
                onClick={() => setError("")}
                aria-label={t("Cerrar aviso", "Dismiss")}
              >
                <X size={12} />
              </button>
            </>
          ) : (
            <>
              <span className="status-dot" />
              {traceBusy ? msg(stage) : notice || t("Listo", "Ready")}
            </>
          )}
        </div>
        <div className="technical-stats">
          {stats && (
            <>
              <span>
                {stats.paths} {t("trayectorias", "paths")}
              </span>
              <span>
                {stats.nodes} {t("nodos", "nodes")}
              </span>
              <span>
                {stats.colors}{" "}
                {activeDoc?.paths.some((p) => p.gradient)
                  ? stats.colors === 1
                    ? t("relleno", "fill")
                    : t("rellenos", "fills")
                  : t("colores", "colors")}
              </span>
              <span>{stats.kb} KB</span>
            </>
          )}
          {elapsed !== null && (
            <span>
              {engine} · {elapsed} ms
            </span>
          )}
          <a href="./THIRD_PARTY_NOTICES.txt" target="_blank" rel="noreferrer">
            v1.0
          </a>
        </div>
      </footer>
      {exportOpen && (
        <div
          className="modal-backdrop"
          onClick={() => !exportBusy && setExportOpen(false)}
        >
          <div
            className="dialog"
            role="dialog"
            aria-modal="true"
            aria-labelledby="export-title"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="dialog-heading">
              <h2 id="export-title">{t("Exportar diseño", "Export design")}</h2>
              <button
                className="icon-button"
                onClick={() => setExportOpen(false)}
                aria-label={t("Cerrar", "Close")}
              >
                <X />
              </button>
            </div>
            <p>
              {hasRaster
                ? t(
                    "Imagen de impresión y contorno se exportan por separado.",
                    "Print image and cut contour are exported separately.",
                  )
                : t(
                    "Geometría real, sin recursos externos.",
                    "Real geometry, without external resources.",
                  )}
            </p>
            <Field label={t("Formato", "Format")}>
              <select
                value={format}
                onChange={(e) => setFormat(e.target.value)}
              >
                {(module === "dtf"
                  ? ["png", "pdf", "zip"]
                  : ["svg", "dxf", "pdf", "png", "zip"]
                ).map((f) => (
                  <option key={f} value={f}>
                    {f.toUpperCase()}
                    {hasRaster && ["svg", "dxf"].includes(f)
                      ? t(" · solo contorno", " · contour only")
                      : f === "zip" && module === "dtf"
                        ? t(" · PNG e instrucciones", " · PNG and instructions")
                        : f === "zip"
                          ? t(" · diseño + capas", " · design + layers")
                          : ""}
                  </option>
                ))}
              </select>
            </Field>
            {!hasRaster && (
              <Field label={t("Capas", "Layers")}>
                <select
                  value={exportScope}
                  onChange={(e) => setExportScope(e.target.value)}
                >
                  <option value="all">
                    {t("Todas las capas visibles", "All visible layers")}
                  </option>
                  {[
                    ...new Set(
                      activeDoc?.paths
                        .filter((p) => !p.role)
                        .map((p) => p.color),
                    ),
                  ].map((c) => (
                    <option key={c} value={c}>
                      {c.toUpperCase()}
                    </option>
                  ))}
                </select>
              </Field>
            )}
            {module === "vector" && (
              <NumberField
                label={t("Ancho de exportación", "Export width")}
                value={cut.width}
                min={0.1}
                max={2000}
                onChange={(v) => updateCut({ width: v })}
                suffix="mm"
              />
            )}
            {error && (
              <p role="alert" className="callout">
                {error}
              </p>
            )}
            {(format === "png" ||
              (hasRaster && ["pdf", "zip"].includes(format))) && (
              <NumberField
                label="DPI (PNG)"
                value={dpi}
                min={72}
                max={1200}
                onChange={setDpi}
              />
            )}
            <div className="export-facts">
              <span>{t("Dimensiones", "Dimensions")}</span>
              <strong>
                {fmt(module === "vector" ? cut.width : cut.sheetW)} ×{" "}
                {fmt(
                  module === "vector"
                    ? (cut.width * (visibleDoc?.height || 1)) /
                        (visibleDoc?.width || 1)
                    : cut.sheetH,
                )}{" "}
                mm
              </strong>
            </div>
            {mirroredOutput && (
              <p className="callout">
                {t(
                  "YA ESPEJADO. No volver a espejar al importar.",
                  "ALREADY MIRRORED. Do not mirror again after import.",
                )}
              </p>
            )}
            {hasRaster && (
              <p className="callout">
                {t(
                  "Sin registro propietario. Verifica el flujo de alineación en tu máquina antes de imprimir.",
                  "No proprietary registration. Verify your machine’s alignment workflow before printing.",
                )}
              </p>
            )}
            {reduced && !hasRaster && (
              <p className="callout">
                {t(
                  "Trazado de vista previa. Para obtener el detalle completo, desactiva la vista rápida y vuelve a vectorizar.",
                  "Preview trace. Turn off quick preview and trace again for full detail.",
                )}
              </p>
            )}
            {dirty && module === "vector" && (
              <p className="callout">
                {t(
                  "Se exportará el último resultado; hay ajustes sin vectorizar.",
                  "Exporting the last result; some settings have not been traced.",
                )}
              </p>
            )}
            <button
              className="action-button"
              disabled={exportBusy || !canExport}
              onClick={() => void exportFile()}
            >
              <Download size={16} />
              {exportBusy
                ? t("Preparando archivo…", "Preparing file…")
                : t("Descargar", "Download")}
            </button>
            <small>
              {t(
                "El archivo se genera en este dispositivo.",
                "The file is generated on this device.",
              )}
            </small>
          </div>
        </div>
      )}
      {help && (
        <div className="modal-backdrop" onClick={() => setHelp(false)}>
          <div
            className="dialog help"
            role="dialog"
            aria-modal="true"
            aria-label={t("Ayuda", "Help")}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="dialog-heading">
              <h2>js.vector</h2>
              <button
                className="icon-button"
                onClick={() => setHelp(false)}
                aria-label={t("Cerrar", "Close")}
              >
                <X />
              </button>
            </div>
            <p>
              {t(
                "Elige una imagen y espera el trazado automático. Pulsa SVG junto al zoom para descargar o abre Cut Studio para preparar el corte.",
                "Choose an image and wait for automatic tracing. Tap SVG by the zoom controls to download or open Cut Studio to prepare a cut.",
              )}
            </p>
            <p>
              {t(
                "Print & Cut conserva el original y crea una silueta exterior. DTF trabaja con el raster sin forzar vectorización.",
                "Print & Cut preserves the original and creates an outer silhouette. DTF works with raster images without requiring vectorization.",
              )}
            </p>
            <p>
              {t(
                "Los archivos SVG de corte contienen trayectorias. DXF usa polilíneas R14 en mm; las curvas se aproximan con la tolerancia indicada.",
                "Cut SVG files contain paths. DXF uses R14 polylines in mm; curves are approximated with the selected tolerance.",
              )}
            </p>
            <p>
              {t(
                "Sin cuentas, analítica ni subidas. La app funciona offline tras la primera carga completa. Tus archivos no se guardan al cerrar.",
                "No accounts, analytics or uploads. The app works offline after the first complete load. Your files are not retained after closing.",
              )}
            </p>
            <p>
              {t(
                "Espejo HTV activado inicialmente. Revisa siempre tamaño, orientación y descarte en tu software. Las máquinas no se controlan desde esta aplicación.",
                "HTV mirroring is initially enabled. Always review size, orientation and weeding in your software. This app does not control machines.",
              )}
            </p>
            <a
              href="https://github.com/jeremiascharts/js.vector"
              target="_blank"
              rel="noreferrer"
            >
              {t(
                "Código fuente y documentación",
                "Source code and documentation",
              )}
            </a>
            <a
              href="./THIRD_PARTY_NOTICES.txt"
              target="_blank"
              rel="noreferrer"
            >
              {t("Licencias y atribuciones", "Licenses and attribution")}
            </a>
          </div>
        </div>
      )}
    </div>
  );
}
