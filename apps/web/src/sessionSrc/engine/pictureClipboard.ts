// pictureClipboard.ts — Ctrl+C / Ctrl+V on the picked map or object, while its Scene tab is open: the copy lands centred on the
// mouse when it is over the table (else one square off the original), with its size, turn, mirror, layer and see-through.
// Delete (or Backspace) removes the picked one; Duplicate in the tab copies it one square off.
import type { Picture, Point } from "@criticaltable/shared";
import { addPicture, removePicture } from "../store/actions";
import { table } from "../store/tableStore";
import { tablePoint } from "./camera";
import { cellOf } from "./cells";
import { boxOf } from "./map";

let copied: Picture | null = null;
let mouse: Point | null = null;                 // the last pointer spot over the table, in the window

const typing = () => {
  const a = document.activeElement as HTMLElement | null;
  return !!a && (a.isContentEditable || /^(TEXTAREA|SELECT|INPUT)$/.test(a.tagName));
};

/** Where the copy goes: centred on the mouse, or one square off. */
export function pasteAt(p: Pick<Picture, "x" | "y">, size: { w: number; h: number }, at: Point | null, square: { w: number; h: number }): Point {
  return at ? { x: Math.round(at.x - size.w / 2), y: Math.round(at.y - size.h / 2) } : { x: p.x + square.w, y: p.y + square.h };
}

/** A copy of it, one square off. */
export function duplicate(p: Picture) {
  const size = boxOf(p) ?? { w: p.w, h: p.h };
  const { id: _id, x: _x, y: _y, ...rest } = p;
  return addPicture({ ...rest, ...pasteAt(p, size, null, cellOf(table.getState().grid)) });
}

function onKey(e: KeyboardEvent) {
  if (typing() || document.querySelector(".modal-open")) return;
  if ((e.key === "Delete" || e.key === "Backspace") && !e.ctrlKey && !e.metaKey && !e.altKey) {
    const s = table.getState(), p = s.pictures.find(x => x.id === s.picked);
    if (!p) return;
    e.preventDefault();
    void removePicture(p.id).catch(() => undefined);
    return;
  }
  if (!(e.ctrlKey || e.metaKey) || e.altKey) return;
  const key = e.key.toLowerCase(), s = table.getState();
  if (key === "c") {
    const p = s.pictures.find(x => x.id === s.picked);
    if (!p || window.getSelection()?.toString()) return;
    copied = p;
    e.preventDefault();
  } else if (key === "v" && copied) {
    e.preventDefault();
    const p = copied, size = boxOf(p) ?? { w: p.w, h: p.h };
    const at = pasteAt(p, size, mouse && tablePoint(mouse.x, mouse.y), cellOf(s.grid));
    const { id: _id, x: _x, y: _y, ...rest } = p;
    void addPicture({ ...rest, ...at }).catch(() => undefined);
  }
}

function onMove(e: PointerEvent) {
  mouse = (e.target as Element | null)?.closest?.("#viewport") ? { x: e.clientX, y: e.clientY } : null;
}

/** While a Scene tab with pictures is open; returns how to stop. */
export function listenPictureClipboard(): () => void {
  document.addEventListener("keydown", onKey);
  document.addEventListener("pointermove", onMove, true);
  return () => { document.removeEventListener("keydown", onKey); document.removeEventListener("pointermove", onMove, true); };
}
