// HoursGrid.tsx — when someone can play: a week of hours in the viewer's time. Editable: drag to paint or erase.
// `label` and `cell` show something else by the hour (the admin page's active hours).
import { useRef } from "react";
import { useT } from "../../i18n/i18n";
import { dayNames, utcIndex } from "./hours";

type Props = {
  hours: string; onChange?: (hours: string) => void;
  label?: string;
  /** An hour's own class and what to add to its tooltip. */
  cell?: (i: number) => { className: string; title: string };
};

export function HoursGrid({ hours, onChange, label, cell }: Props) {
  const t = useT();
  const paint = useRef<"0" | "1" | null>(null), now = useRef(hours);
  now.current = hours;
  const set = (el: Element | null) => {
    const i = Number((el as HTMLElement | null)?.dataset?.i ?? NaN);
    if (!onChange || paint.current === null || Number.isNaN(i) || now.current[i] === paint.current) return;
    now.current = now.current.slice(0, i) + paint.current + now.current.slice(i + 1);
    onChange(now.current);
  };
  const days = dayNames();
  return (
    <div className={onChange ? "hours-grid editable" : "hours-grid"} role="group" aria-label={label ?? t("card.hours")}
         onPointerDown={e => {
           const i = Number((e.target as HTMLElement).dataset.i ?? NaN);
           if (!onChange || Number.isNaN(i)) return;
           e.preventDefault();
           (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
           paint.current = hours[i] === "1" ? "0" : "1";
           set(e.target as Element);
         }}
         onPointerMove={e => set(document.elementFromPoint(e.clientX, e.clientY))}
         onPointerUp={() => { paint.current = null; }} onPointerCancel={() => { paint.current = null; }}>
      <span />
      {Array.from({ length: 24 }, (_, h) => <span key={h} className="hours-head">{h % 3 ? "" : h}</span>)}
      {days.map((name, d) => (
        <div key={d} className="hours-row" style={{ display: "contents" }}>
          <span className="hours-day">{name}</span>
          {Array.from({ length: 24 }, (_, h) => {
            const i = utcIndex(d, h), own = cell?.(i);
            return <span key={h} data-i={i} className={own ? `hour ${own.className}` : hours[i] === "1" ? "hour on" : "hour"}
                         title={`${name} ${h}:00${own ? `: ${own.title}` : ""}`} />;
          })}
        </div>
      ))}
    </div>
  );
}
