import { useEffect, useRef, useState, type ReactNode } from "react";

type Props = { id: string; title: string; icon?: string; children: ReactNode; /** unfolds and comes into view, once */ wake?: boolean; onAwake?: () => void };

/**
 * A collapsible section (click its title to fold/unfold). Each person's choice is remembered in their
 * own browser; if storage isn't available it simply starts open.
 */
export function Section({ id, title, icon, children, wake, onAwake }: Props) {
  const key = `ct-section-${id}`;
  const [open, setOpen] = useState(() => {
    try { return localStorage.getItem(key) !== "closed"; } catch { return true; }
  });
  const box = useRef<HTMLDetailsElement>(null);
  useEffect(() => {
    if (!wake) return;
    setOpen(true);
    box.current!.scrollIntoView({ block: "start" });
    onAwake?.();
  }, [wake]);
  return (
    <details ref={box} className="drawer-section" open={open} onToggle={e => {
      const now = e.currentTarget.open;
      setOpen(now);
      try { localStorage.setItem(key, now ? "open" : "closed"); } catch { /* private mode etc. */ }
    }}>
      <summary className="drawer-section-head">{icon && <img className="drawer-section-icon" src={icon} alt="" />}{title}</summary>
      <div className="drawer-section-body">{children}</div>
    </details>
  );
}
