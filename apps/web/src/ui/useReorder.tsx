// useReorder.tsx — a list whose rows are dragged into another order: by a grip, or by any empty part of the row. A line shows
// where it would land. With the keyboard, the arrows move the row whose grip is selected.
import { useState, type DragEvent, type KeyboardEvent, type PointerEvent } from "react";
import dragIcon from "../../assets/dragIcon.png";
import { t } from "../i18n/i18n";

/** These keep their own mouse. */
const OWN = "input, button, select, textarea, a";

/** `type`: what's dragged, so lists don't mix. `onMove`: `id` goes right before `before` (null: last). */
export function useReorder(type: string, ids: string[], onMove: (id: string, before: string | null) => void) {
  const [line, setLine] = useState<string | null>(null);       // before this one; "": after the last
  const beforeAt = (e: DragEvent, i: number) => {
    const r = e.currentTarget.getBoundingClientRect();
    return (e.clientY < r.top + r.height / 2 ? ids[i] : ids[i + 1]) ?? "";
  };
  const isMine = (e: DragEvent) => e.dataTransfer.types.includes(type);

  return {
    /** for the list: also the gaps between the rows take a drop, where the line is */
    last: line === "",
    list: {
      onDragOver: (e: DragEvent) => { if (isMine(e)) e.preventDefault(); },
      onDragLeave: (e: DragEvent) => { if (!e.currentTarget.contains(e.relatedTarget as Node)) setLine(null); },
      onDrop: (e: DragEvent) => {
        if (!isMine(e) || line === null) return;
        e.preventDefault();
        e.stopPropagation();
        const moved = e.dataTransfer.getData(type);
        setLine(null);
        if (moved !== line) onMove(moved, line || null);
      },
    },
    /** for a row */
    isHere: (id: string) => line === id,
    row: (id: string, i: number) => ({
      onPointerDown: (e: PointerEvent<HTMLElement>) => { e.currentTarget.draggable = !(e.target as Element).closest(OWN); },
      onDragStart: (e: DragEvent) => { e.dataTransfer.setData(type, id); e.dataTransfer.effectAllowed = "move"; },
      onDragOver: (e: DragEvent) => { if (isMine(e)) { e.preventDefault(); setLine(beforeAt(e, i)); } },
      onDragEnd: () => setLine(null),
    }),
    grip: (id: string, i: number, name: string) => (
      <span className="grip" role="button" tabIndex={0} title={t("common.dragReorder")} aria-label={t("common.move", { name })} onKeyDown={(e: KeyboardEvent) => {
        if (e.key !== "ArrowUp" && e.key !== "ArrowDown") return;
        e.preventDefault();
        if (e.key === "ArrowUp" ? i > 0 : i < ids.length - 1) onMove(id, e.key === "ArrowUp" ? ids[i - 1]! : ids[i + 2] ?? null);
      }}><img src={dragIcon} alt="" draggable={false} /></span>
    ),
  };
}
