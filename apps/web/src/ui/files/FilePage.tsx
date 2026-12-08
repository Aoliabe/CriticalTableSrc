// FilePage.tsx — one file to look at: a picture with zoom (Ctrl + wheel too), a video, or a PDF with the browser's own viewer.
import { useEffect, useRef, useState, type RefObject } from "react";
import { t } from "../../i18n/i18n";

export type FileKind = "image" | "video" | "pdf";

/** How big a picture is shown, and its buttons for a title bar. */
export function useZoom() {
  const [zoom, set] = useState(100);
  const setZoom = (z: number) => set(Math.min(400, Math.max(25, Math.round(z))));
  const tools = (
    <>
      <Tool title={t("files.zoomOut")} onClick={() => setZoom(zoom - 20)}>−</Tool>
      <span className="fw-zoom">{zoom}%</span>
      <Tool title={t("files.zoomIn")} onClick={() => setZoom(zoom + 20)}>+</Tool>
      <Tool title={t("files.fitWidth")} onClick={() => setZoom(100)}>{t("files.fit")}</Tool>
    </>
  );
  return { zoom, setZoom, tools };
}

function Tool({ title, onClick, children }: { title: string; onClick: () => void; children: string }) {
  return <button type="button" className="fw-btn" title={title} aria-label={title} onClick={onClick}>{children}</button>;
}

type Props = { url: string; type: string; title: string; zoom: number; setZoom: (z: number) => void };

/** Ctrl + wheel. */
export function useWheelZoom(frame: RefObject<HTMLDivElement | null>, zoom: number, setZoom: (z: number) => void, on = true) {
  const latest = useRef({ zoom, setZoom });
  latest.current = { zoom, setZoom };
  useEffect(() => {
    const el = frame.current;
    if (!on || !el) return;
    const onWheel = (e: WheelEvent) => {
      if (!e.ctrlKey && !e.metaKey) return;
      e.preventDefault();
      latest.current.setZoom(latest.current.zoom * (e.deltaY < 0 ? 1.1 : 0.9));
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  });
}

export function FilePage({ url, type, title, zoom, setZoom }: Props) {
  const frame = useRef<HTMLDivElement>(null);
  useWheelZoom(frame, zoom, setZoom, type === "image");
  return (
    <div ref={frame} className="sw-frame">
      {type === "pdf"
        // no page thumbnails down the side: the page gets the room (Chrome / Edge / Firefox viewers)
        ? <iframe src={`${url}#navpanes=0&pagemode=none&view=FitH`} title={title} />
        : type === "video" ? <video src={url} controls autoPlay loop muted />
        : <img src={url} alt={title} style={{ width: `${zoom}%` }} />}
    </div>
  );
}
