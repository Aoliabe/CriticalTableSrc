// FloatWindow.tsx — a small window that floats over the table: drag it by the title bar, resize from the corner, minimize it to
// a chip at the bottom (click it to bring the window back, × to close), or take it out to a window of the browser's own. It
// remembers where it was and how big, per key.
import { useEffect, useLayoutEffect, useRef, useState, type PointerEvent, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { toast } from "../../../shared/notice";
import { popOut } from "./popOut";
import { t } from "../../../i18n/i18n";

type Geo = { x: number; y: number; w: number; h: number };

const load = (key: string): Geo | null => {
  try { const g = JSON.parse(localStorage.getItem(`fw:${key}`) || "null"); return g && typeof g.x === "number" ? g : null; }
  catch { return null; }
};
const save = (key: string, g: Geo) => { try { localStorage.setItem(`fw:${key}`, JSON.stringify(g)); } catch { /* fine */ } };

/** Enough of it stays inside the window to grab it. */
function clamp(g: Geo, min = 200): Geo {
  const w = Math.min(Math.max(g.w, 280), innerWidth - 16);
  const h = Math.min(Math.max(g.h, min), innerHeight - 16);
  return { w, h, x: Math.min(Math.max(g.x, 8 - w + 120), innerWidth - 120), y: Math.min(Math.max(g.y, 8), innerHeight - 40) };
}

const start = (size?: Size): Geo => (size ? { w: size.w, h: size.h, x: Math.round((innerWidth - size.w) / 2), y: 56 }
  : { w: 560, h: Math.round(innerHeight * 0.8), x: innerWidth - 640, y: 56 });

type Size = { w: number; h: number; /** the least height */ min: number };
type Props = {
  storageKey: string;
  title: string;
  /** buttons in the title bar, left of minimize / close */
  tools?: ReactNode;
  /** above the Session panel (150), below dialogs (200+) */
  zIndex: number;
  /** grows when it's asked for again: brings it back */
  opened: number;
  /** a video's window: begins this big, in the middle, and can't be taken out of the page */
  size?: Size;
  onMinimized?: (minimized: boolean) => void;
  onFront: () => void;
  onClose: () => void;
  children: ReactNode;
};

export function FloatWindow({ storageKey, title, tools, zIndex, opened, size, onMinimized, onFront, onClose, children }: Props) {
  const fit = (g: Geo) => clamp(g, size?.min);
  const [geo, setGeo] = useState(() => fit(load(storageKey) ?? start(size)));
  const [minimized, setMinimized] = useState(false);
  const restore = () => { setMinimized(false); setGeo(fit); onFront(); };
  /** The browser's window it's in, when it's out of the page. */
  const [out, setOut] = useState<Window | null>(null);
  useLayoutEffect(() => { setMinimized(false); out?.focus(); }, [opened]);
  useLayoutEffect(() => onMinimized?.(minimized), [minimized]);
  useEffect(() => {
    if (!out) return;
    const back = () => setOut(null), leave = () => out.close();
    out.addEventListener("pagehide", back);
    window.addEventListener("pagehide", leave);
    return () => {
      out.removeEventListener("pagehide", back);
      window.removeEventListener("pagehide", leave);
      out.close();
    };
  }, [out]);
  useEffect(() => { if (out) out.document.title = title; }, [out, title]);
  const takeOut = () => {
    const win = popOut(title, geo);
    if (win) setOut(win);
    else toast(t("sheets.browserBlockedWindowAllow"), "err");
  };
  useEffect(() => {
    const onResize = () => setGeo(fit);
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, []);

  const latest = useRef(geo);
  latest.current = geo;
  /** While the pointer is down, `to` says where it goes; iframes don't eat the pointer meanwhile. */
  const dragging = (to: (from: Geo, dx: number, dy: number) => Geo) => (e: PointerEvent<HTMLElement>) => {
    if (e.button !== 0 || (e.target as HTMLElement).closest("button, input, select, a")) return;
    e.preventDefault();
    const handle = e.currentTarget, from = geo, x0 = e.clientX, y0 = e.clientY;
    handle.setPointerCapture(e.pointerId);
    document.body.classList.add("fw-moving");
    const move = (ev: globalThis.PointerEvent) => { latest.current = fit(to(from, ev.clientX - x0, ev.clientY - y0)); setGeo(latest.current); };
    const up = () => {
      handle.removeEventListener("pointermove", move);
      handle.removeEventListener("pointerup", up);
      handle.removeEventListener("pointercancel", up);
      document.body.classList.remove("fw-moving");
      save(storageKey, latest.current);
    };
    handle.addEventListener("pointermove", move);
    handle.addEventListener("pointerup", up);
    handle.addEventListener("pointercancel", up);
  };

  if (out) return createPortal(
    <section className="fw" role="dialog" aria-label={title}>
      <header className="fw-head">
        <strong className="fw-title">{title}</strong>
        <span className="fw-tools">{tools}</span>
        <button type="button" className="fw-btn fw-out" title={t("sheets.backTable")} aria-label={t("sheets.backTable")} onClick={() => setOut(null)}>⇲</button>
      </header>
      <div className="fw-body">{children}</div>
    </section>, out.document.body);

  return (
    <>
      <section className="fw" role="dialog" aria-label={title} hidden={minimized} onPointerDownCapture={onFront}
               style={{ left: geo.x, top: geo.y, width: geo.w, height: geo.h, zIndex }}>
        <header className="fw-head" onPointerDown={dragging((g, dx, dy) => ({ ...g, x: g.x + dx, y: g.y + dy }))}
                onDoubleClick={e => { if (!(e.target as HTMLElement).closest("button")) setMinimized(true); }}>
          <strong className="fw-title">{title}</strong>
          <span className="fw-tools">{tools}</span>
          {!size && <button type="button" className="fw-btn fw-out" title={t("sheets.windowOwn")} aria-label={t("sheets.windowOwn")} onClick={takeOut}>⇱</button>}
          <button type="button" className="fw-btn fw-min" title={t("sheets.minimize")} aria-label={t("sheets.minimize")} onClick={() => setMinimized(true)}>–</button>
          <button type="button" className="fw-btn fw-close" title={t("common.close")} aria-label={t("common.close")} onClick={onClose}>×</button>
        </header>
        <div className="fw-body">{children}</div>
        <div className="fw-grip" title={t("sheets.dragResize")} aria-hidden="true" onPointerDown={dragging((g, dx, dy) => ({ ...g, w: g.w + dx, h: g.h + dy }))} />
      </section>
      {minimized && createPortal(
        <div className="fw-chip">
          <button type="button" title={t("sheets.bringBack")} onClick={restore}>{title}</button>
          <button type="button" className="fw-btn" title={t("common.close")} aria-label={t("common.close")} onClick={onClose}>×</button>
        </div>, dock())}
    </>
  );
}

/** Where the chips of minimized windows sit. */
function dock() {
  let d = document.querySelector(".fw-dock");
  if (!d) {
    d = document.createElement("div");
    d.className = "fw-dock";
    document.body.append(d);
  }
  return d;
}
