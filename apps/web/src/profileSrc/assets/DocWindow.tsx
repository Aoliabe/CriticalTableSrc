// DocWindow.tsx — Profile → Assets → Preview of a PDF, .json or .txt: a window over the page, dragged by its title bar and
// resized from its corner. A PDF shows in the browser's own viewer inside it; text shows as it is (JSON set out tidily).
import { useEffect, useRef, useState, type PointerEvent } from "react";
import { useT } from "../../i18n/i18n";
import { libPreview } from "../../shared/libCache";

type Props = { assetId: number; title: string; pdf: boolean; onClose: () => void };

export function DocWindow({ assetId, title, pdf, onClose }: Props) {
  const t = useT();
  const box = useRef<HTMLDivElement>(null);
  const [text, setText] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    if (pdf) return;
    let live = true;
    fetch(libPreview(assetId), { cache: "no-store" })
      .then(r => { if (!r.ok) throw new Error(); return r.text(); })
      .then(s => { if (!live) return; try { setText(JSON.stringify(JSON.parse(s), null, 2)); } catch { setText(s); } })
      .catch(() => { if (live) setFailed(true); });
    return () => { live = false; };
  }, [assetId, pdf]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose]);

  const drag = (e: PointerEvent<HTMLDivElement>) => {
    if ((e.target as HTMLElement).closest("button")) return;
    const el = box.current!, r = el.getBoundingClientRect(), dx = e.clientX - r.left, dy = e.clientY - r.top;
    const move = (m: globalThis.PointerEvent) => {
      el.style.left = `${Math.min(Math.max(m.clientX - dx, 8 - r.width + 120), innerWidth - 120)}px`;
      el.style.top = `${Math.min(Math.max(m.clientY - dy, 8), innerHeight - 40)}px`;
    };
    const up = () => { removeEventListener("pointermove", move); removeEventListener("pointerup", up); };
    addEventListener("pointermove", move);
    addEventListener("pointerup", up);
  };

  return (
    <div ref={box} className="doc-window" role="dialog" aria-label={title}>
      <div className="doc-window-head" onPointerDown={drag}>
        <strong>{title}</strong>
        <a className="grey-button btn-compact" href={libPreview(assetId)} target="_blank" rel="noopener">{t("assets.openTab")}</a>
        <button type="button" className="drawer-close" title={t("common.close")} aria-label={t("common.close")} onClick={onClose}>×</button>
      </div>
      <div className="doc-window-body">
        {pdf ? <iframe src={libPreview(assetId)} title={title} />
          : failed ? <p>{t("assets.previewFailed")}</p>
          : <pre>{text ?? "…"}</pre>}
      </div>
    </div>
  );
}
