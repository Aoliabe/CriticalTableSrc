// drag.ts — moving a token with the mouse or a finger: it snaps to the grid (Alt: it doesn't), and a ruler measures the way. Space, or the
// right button, marks a turn.
import type { Point, Token } from "@criticaltable/shared";
import { socket } from "../../network/sockets";
import { mayEdit, openCard, openQuick, closeCard, closeQuick, patchToken, table, toggleTarget } from "../../store/tableStore";
import { tablePoint } from "../camera";
import { centerOf, snap } from "../cells";
import { hideRuler, showRuler } from "../ruler/rulers";
import { forgetWalk } from "./keys";
import { moveToken } from "./move";
import { select } from "./selection";
import { editResource } from "./resEdit";

const CLICK = 3;                 // table pixels: less than this is a click
const TAP = 8;                   // and of the window, with a finger
const SEND_MS = 60;              // at most this often while it moves
const SHOW_TOTAL_MS = 2500;
const QUICK_MS = 260;             // a click waits this long: a double click opens the card instead
let quickTimer = 0;

export function wireToken(el: HTMLElement, id: string) {
  el.addEventListener("mousedown", e => e.stopPropagation());        // keep the table from moving when you grab a token
  el.addEventListener("dblclick", e => { e.stopPropagation(); clearTimeout(quickTimer); openCard(id); });
  el.addEventListener("keydown", e => {
    if (e.key === "Enter") openCard(id);
    if (e.key === "Escape") { closeCard(); closeQuick(); }
  });
  el.addEventListener("pointerdown", e => {
    if (e.button !== 0 || !e.isPrimary) return;
    e.stopPropagation();
    const t = table.getState().tokens[id];
    if (!t) return;
    if (table.getState().aiming) { e.preventDefault(); toggleTarget(id); return; }          // picking targets for a roll
    const res = (e.target as HTMLElement).closest<HTMLElement>("[data-res]");
    if (res && mayEdit(t) && !t.blur) {                                  // a click on a bar or chip: type "-5" / "+5" over it
      e.preventDefault();
      clearTimeout(quickTimer);
      select(id);
      editResource(el, id, res);
      return;
    }
    select(id);
    if (mayEdit(t)) drag(el, t, e);
    else if (e.pointerType === "touch") tap(el, t.id, e);
  });
}

const near = (a: PointerEvent, b: PointerEvent) => Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY) < TAP;
/** A finger has no double click: a tap opens the card. */
function tap(el: HTMLElement, id: string, down: PointerEvent) {
  const up = (e: PointerEvent) => {
    el.removeEventListener("pointerup", up);
    el.removeEventListener("pointercancel", up);
    if (e.type === "pointerup" && near(e, down)) openCard(id);
  };
  el.addEventListener("pointerup", up);
  el.addEventListener("pointercancel", up);
}

function drag(el: HTMLElement, t: Token, down: PointerEvent) {
  el.setPointerCapture(down.pointerId);
  forgetWalk();
  const grid = () => table.getState().grid;
  const from = tablePoint(down.clientX, down.clientY);
  let at: Point = { x: t.x, y: t.y };                                // where it is now
  let moved = false, lastSent = 0;

  // the measured path: where it started, every turn you marked, and where it is now
  const turns: Point[] = [centerOf(grid(), t, at)];
  const here = () => centerOf(grid(), t, snap(grid(), t, at));
  const addTurn = () => {
    const c = here(), last = turns[turns.length - 1]!;
    if (c.x !== last.x || c.y !== last.y) turns.push(c);
    showRuler(t, [...turns, here()]);
  };

  const move = (e: PointerEvent) => {
    // a second button pressed during the drag arrives as a pointermove with button 2
    if (e.button === 2) { if (moved) addTurn(); return; }
    const p = tablePoint(e.clientX, e.clientY), dx = p.x - from.x, dy = p.y - from.y;
    if (!moved && (Math.hypot(dx, dy) < CLICK || (e.pointerType === "touch" && near(e, down)))) return;
    moved = true;
    el.classList.add("dragging");
    at = { x: t.x + dx, y: t.y + dy };
    patchToken(t.id, at);
    showRuler(t, [...turns, here()]);
    const now = performance.now();
    if (now - lastSent > SEND_MS) { lastSent = now; socket.emit("token:update", { id: t.id, patch: at }); }
  };

  // right-click while dragging marks a turn: keep the browser menu away until the drag ends
  const noMenu = (e: Event) => e.preventDefault();
  const onKey = (e: KeyboardEvent) => { if (e.key === " " && moved) { e.preventDefault(); addTurn(); } };

  const up = (e: PointerEvent) => {
    el.removeEventListener("pointermove", move);
    el.removeEventListener("pointerup", up);
    el.removeEventListener("pointercancel", up);
    el.classList.remove("dragging");
    document.removeEventListener("keydown", onKey);
    // the right button's menu event comes after its release: drop the blocker a moment later
    setTimeout(() => document.removeEventListener("contextmenu", noMenu), 300);
    if (!moved) {
      if (e.type !== "pointerup") return;
      if (e.pointerType === "touch") openCard(t.id);
      else if (!t.blur) { clearTimeout(quickTimer); quickTimer = window.setTimeout(() => openQuick(t.id), QUICK_MS); }      // "+x" / "-x" on its resources
      return;
    }
    if (e.type === "pointercancel") { moveToken(t.id, { x: t.x, y: t.y }); return hideRuler(); }      // back where it was
    const end = e.altKey ? at : snap(grid(), t, at);                    // hold Alt to place freely
    moveToken(t.id, end);
    showRuler(t, [...turns, centerOf(grid(), t, end)], SHOW_TOTAL_MS);      // leave the total up for a moment
  };

  el.addEventListener("pointermove", move);
  el.addEventListener("pointerup", up);
  el.addEventListener("pointercancel", up);
  document.addEventListener("keydown", onKey);
  document.addEventListener("contextmenu", noMenu);
}
