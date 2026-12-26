// PdfPages.tsx — a PDF sheet in our own viewer: its pages, and fields to write in over them. What's written is kept at the server
// (per character and file, never in the file) and drawn by pdf.js; `save` gives the PDF with it written in. The table puts its
// rolling spots on top (sessionSrc/panels/sheets/PdfSheet.tsx); the profile shows it as it is.
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import type { SheetValue, SheetValues } from "@criticaltable/shared";
import { api } from "../../shared/api";
import { openLib } from "../../shared/libCache";
import { toast } from "../../shared/notice";
import { drawPage, openPdf, type PDFDocumentProxy, type PDFPageProxy } from "../../shared/pdf";
import { modelOf } from "../../shared/sheet/detect";
import { recalculated, valuesNow, withTyped } from "../../shared/sheet/form";
import { detectPrinted, type Printed } from "../../shared/sheet/printed";
import { readSheet } from "../../shared/sheet/read";
import type { Rect, SheetField, SheetInput, SheetWord } from "../../shared/sheet/types";
import { FilePage, useWheelZoom } from "./FilePage";
import { t as tr } from "../../i18n/i18n";

export type SheetRead = { doc: PDFDocumentProxy; pages: PDFPageProxy[]; fields: SheetField[]; words: SheetWord[]; inputs: SheetInput[]; printed: Printed; /** every place that could be clicked */ spots: SheetField[]; model: string | null };
async function read(url: string, asset: number): Promise<SheetRead> {
  const doc = await openLib(asset, url, openPdf), pages: PDFPageProxy[] = [];
  for (let i = 1; i <= doc.numPages; i++) pages.push(await doc.getPage(i));
  const { fields, words, inputs } = await readSheet(doc), printed = detectPrinted(words);
  // without fields, what's written on it: the same sheet, whoever looks at it
  const model = await modelOf(fields.length ? fields.map(f => f.name) : words.map(w => `${w.page} ${w.text}`));
  return { doc, pages, fields, words, inputs, printed, spots: [...fields, ...printed.spots], model };
}

/** `values` with `change`: null takes a field's own value back. */
const over = (values: SheetValues, change: Record<string, SheetValue | null>) => {
  const out = { ...values };
  for (const [k, v] of Object.entries(change)) if (v === null) delete out[k]; else out[k] = v;
  return out;
};

/**
 * A PDF sheet (library file `asset`, at `url`) and what's written in it (`valuesUrl`, GET and PATCH). `listen` is told how to fetch what's written again, when
 * someone else wrote; it returns how to stop.
 */
export function useSheetPdf(url: string, asset: number, valuesUrl: string, listen?: (reload: () => void) => () => void) {
  const [data, setData] = useState<SheetRead | null>(null), [error, setError] = useState<Error | null>(null);
  useEffect(() => {
    let gone = false, got: SheetRead | null = null;
    setData(null); setError(null);
    read(url, asset).then(d => { got = d; if (gone) void d.doc.loadingTask.destroy(); else setData(d); }, err => { if (!gone) setError(err); });
    return () => { gone = true; if (got) void got.doc.loadingTask.destroy(); };
  }, [url, asset]);

  const [typed, setTyped] = useState<SheetValues | null>(null);
  const pending = useRef<Record<string, SheetValue | null>>({}), timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const listening = useRef(listen);
  listening.current = listen;
  useEffect(() => {
    let gone = false;
    const load = () => api.get<{ values: SheetValues }>(valuesUrl).then(r => { if (!gone) setTyped(over(r.values, pending.current)); },
                                                                         err => { console.warn("What's written in the sheet:", err); if (!gone) setTyped(t => t ?? {}); });
    void load();
    const stop = listening.current?.(() => void load());
    return () => { gone = true; stop?.(); };
  }, [valuesUrl]);
  /** Sends what's waiting; done when the server has it. */
  const flush = useCallback(async () => {
    clearTimeout(timer.current);
    const values = pending.current;
    if (!Object.keys(values).length) return;
    pending.current = {};
    try { setTyped(over((await api.patch<{ values: SheetValues }>(valuesUrl, { values })).values, pending.current)); }
    catch (err) { toast((err as Error).message, "err"); throw err; }
  }, [valuesUrl]);
  useEffect(() => () => void flush().catch(() => {}), [flush]);
  const now = useMemo(() => (data && typed ? valuesNow(data.inputs, typed) : {}), [data, typed]);
  const write = (name: string, value: SheetValue) => {
    if (!data || !typed) return;
    const own = (n: string) => data.inputs.find(i => i.name === n)!.value;
    const change: Record<string, SheetValue | null> = {};
    for (const [n, v] of Object.entries({ [name]: value, ...recalculated(data.inputs, valuesNow(data.inputs, over(typed, { [name]: value }))) }))
      change[n] = v === own(n) ? null : v;
    pending.current = { ...pending.current, ...change };
    setTyped(over(typed, change));
    clearTimeout(timer.current);
    timer.current = setTimeout(() => void flush().catch(() => {}), 600);
  };

  // pdf.js draws it, out of writing
  const [version, setVersion] = useState(0);
  const stored = useRef(new Set<string>());
  useEffect(() => {
    if (!data || !typed) return;
    const storage = data.doc.annotationStorage, set = new Set<string>();
    for (const i of data.inputs) {
      if (!(i.name in typed)) continue;
      const v = typed[i.name]!;
      storage.setValue(i.id, { value: i.type === "radio" ? v === i.on : i.type === "check" ? v === true : String(v) });
      set.add(i.id);
    }
    for (const id of stored.current) if (!set.has(id)) storage.remove(id);
    stored.current = set;
    setVersion(n => n + 1);
  }, [data, typed]);

  /** The PDF with what's written in it. */
  const save = useMemo(() => (data ? async () => { await flush(); return data.doc.saveDocument(); } : null), [data, flush]);
  const fields = useMemo(() => (data ? withTyped(data.fields, typed ?? {}) : []), [data, typed]);
  return { data, error, typed, now, fields, version, write, flush, save };
}
export type SheetPdf = ReturnType<typeof useSheetPdf>;

type Props = {
  sheet: SheetPdf;
  url: string;
  title: string;
  zoom: number;
  setZoom: (z: number) => void;
  /** fields to write in over the pages */
  editing: boolean;
  /** more classes for the frame */
  className?: string;
  /** what goes over page `i` */
  layer?: (i: number, page: PDFPageProxy) => ReactNode;
};

export function PdfPages({ sheet: { data, error, typed, now, version, write, flush }, url, title, zoom, setZoom, editing, className, layer }: Props) {
  const frame = useRef<HTMLDivElement>(null);
  useWheelZoom(frame, zoom, setZoom);
  const [width, setWidth] = useState(0);
  useEffect(() => {
    const el = frame.current;
    if (!el) return;
    const o = new (viewOf(el).ResizeObserver)(() => setWidth(el.clientWidth));
    o.observe(el);
    return () => o.disconnect();
  }, [!!data]);

  // a PDF that can't be read: the browser's own viewer may
  if (error) return <FilePage url={url} type="pdf" title={title} zoom={zoom} setZoom={setZoom} />;
  if (!data || !typed) return <p className="sw-empty">{tr("sheets.openingSheet")}</p>;
  const pagePx = Math.round((width * zoom) / 100);
  return (
    <div ref={frame} className={["sw-frame pdf-sheet", editing && "writing", className].filter(Boolean).join(" ")} role="document" aria-label={title}>
      {width > 0 && data.pages.map((page, i) => (
        <Page key={i} page={page} width={pagePx} forms={editing} version={version}>
          {editing && data.inputs.filter(f => f.page === i).map(f =>
            <Input key={f.id} page={page} px={pagePx} input={f} value={now[f.name] ?? f.value} write={v => write(f.name, v)} done={() => void flush().catch(() => {})} />)}
          {layer?.(i, page)}
        </Page>
      ))}
    </div>
  );
}

/** The window it's shown in: it may be out of the page. */
const viewOf = (e: Element) => e.ownerDocument.defaultView as Window & typeof globalThis;

// ------------------------------------------------------------------ a page
function Page({ page, width, forms, version, children }: { page: PDFPageProxy; width: number; forms: boolean; version: number; children: ReactNode }) {
  const box = useRef<HTMLDivElement>(null), canvas = useRef<HTMLCanvasElement>(null);
  const [near, setNear] = useState(false);
  const size = useMemo(() => page.getViewport({ scale: 1 }), [page]);
  useEffect(() => {
    const o = new (viewOf(box.current!).IntersectionObserver)(([e]) => { if (e!.isIntersecting) setNear(true); }, { rootMargin: "400px" });
    o.observe(box.current!);
    return () => o.disconnect();
  }, []);
  useEffect(() => {
    if (!near) return;
    // drawn apart, and shown when it's done: nothing flickers while it's zoomed
    const next = document.createElement("canvas");
    let cancel = () => {};
    const t = setTimeout(() => {
      drawPage(page, next, Math.min(4000, Math.round(width * Math.max(2, viewOf(box.current ?? document.body).devicePixelRatio))), task => { cancel = () => task.cancel(); }, forms).then(() => {
        const c = canvas.current;
        if (!c) return;
        Object.assign(c, { width: next.width, height: next.height });
        c.getContext("2d")!.drawImage(next, 0, 0);
      }, () => { /* a newer size */ });
    }, 120);
    return () => { clearTimeout(t); cancel(); };
  }, [near, page, width, forms, forms ? 0 : version]);
  return (
    <div ref={box} className="pdf-page" style={{ width, aspectRatio: `${size.width} / ${size.height}` }}>
      <canvas ref={canvas} />
      {children}
    </div>
  );
}

/** Where a rectangle of the page is, in parts of it; and its size in points. */
export function placed(page: PDFPageProxy, rect: Rect) {
  const v = page.getViewport({ scale: 1 }), [a, b] = v.convertToViewportPoint(rect[0], rect[1]) as number[], [c, d] = v.convertToViewportPoint(rect[2], rect[3]) as number[];
  const pc = (n: number, of: number) => `${(n / of) * 100}%`;
  return {
    style: { left: pc(Math.min(a!, c!), v.width), top: pc(Math.min(b!, d!), v.height), width: pc(Math.abs(c! - a!), v.width), height: pc(Math.abs(d! - b!), v.height) },
    w: Math.abs(c! - a!), h: Math.abs(d! - b!), pageWidth: v.width,
  };
}

// ------------------------------------------------------------------ a field to write in
type InputProps = { page: PDFPageProxy; px: number; input: SheetInput; value: SheetValue; write: (v: SheetValue) => void; done: () => void };

function Input({ page, px, input: f, value, write, done }: InputProps) {
  const { style, w, h, pageWidth } = placed(page, f.rect), scale = px / pageWidth;
  const size = (f.size || (f.multiline ? Math.min(10, h * 0.7) : Math.min(h * 0.7, 14))) * scale;
  const look: React.CSSProperties = { ...style, fontSize: `${size}px`, color: f.color, textAlign: f.align };
  const locked = !!f.readOnly || !!f.formula;
  if (f.type === "check" || f.type === "radio") {
    const on = f.type === "check" ? value === true : value === f.on;
    return <input type={f.type === "check" ? "checkbox" : "radio"} className="pdf-input pdf-tick" style={style} aria-label={f.type === "radio" ? `${f.name}: ${f.on}` : f.name}
                  checked={on} disabled={locked} onChange={e => write(f.type === "check" ? e.target.checked : f.on!)} onBlur={done} />;
  }
  if (f.type === "choice")
    return (
      <select className="pdf-input" style={look} aria-label={f.name} value={String(value)} disabled={locked} onChange={e => write(e.target.value)} onBlur={done}>
        {!f.options?.some(o => o.value === String(value)) && <option value={String(value)}>{String(value)}</option>}
        {f.options?.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
      </select>
    );
  if (f.comb && f.maxLen) {
    const cell = (w * scale) / f.maxLen;
    Object.assign(look, { fontFamily: "monospace", letterSpacing: `calc(${cell}px - 0.6em)`, paddingLeft: `calc(${cell / 2}px - 0.3em)`, textAlign: "left" });
  }
  const common = { className: "pdf-input", style: look, "aria-label": f.name, value: String(value), readOnly: locked, maxLength: f.maxLen, onBlur: done };
  return f.multiline
    ? <textarea {...common} onChange={e => write(e.target.value)} />
    : <input type="text" {...common} onChange={e => write(e.target.value)} onKeyDown={e => { if (e.key === "Enter") e.currentTarget.blur(); }} />;
}
