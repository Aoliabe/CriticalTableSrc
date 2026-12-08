// Modal.tsx — a dialog over the page. Escape, or a click beside it, closes it.
import { useEffect, useLayoutEffect, useRef, type ReactNode } from "react";
import { createPortal } from "react-dom";

/** `overlay`: a class for what's around the dialog. */
type Props = { label: string; onClose: () => void; id?: string; className?: string; overlay?: string; children: ReactNode };

export function Modal({ label, onClose, id, className = "modal-content", overlay, children }: Props) {
  const box = useRef<HTMLDivElement>(null);
  // a dialog opened from another one goes over it, whatever either's own layer (some pages raise theirs)
  useLayoutEffect(() => {
    const me = box.current!, under = [...document.querySelectorAll<HTMLElement>(".modal-open")].filter(m => m !== me);
    const top = Math.max(0, ...under.map(m => Number(getComputedStyle(m).zIndex) || 0));
    if ((Number(getComputedStyle(me).zIndex) || 0) <= top) me.style.zIndex = String(top + 1);
  }, []);
  useEffect(() => {
    // the newest dialog closes first
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape" && [...document.querySelectorAll(".modal-open")].pop() === box.current) onClose(); };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  });
  return createPortal(
    <div ref={box} id={id} className={overlay ? `modal modal-open ${overlay}` : "modal modal-open"} role="dialog" aria-label={label}
         onMouseDown={e => { if (e.target === e.currentTarget) onClose(); }}>
      <div className={className}>{children}</div>
    </div>, document.body);
}
