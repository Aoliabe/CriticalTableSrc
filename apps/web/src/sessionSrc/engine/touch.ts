// touch.ts — fingers on the table: one does what the mouse does with its left button, two move and zoom it. Tokens are dragged on
// their own (tokens/drag.ts).
import type { Point } from "@criticaltable/shared";
import { pinchView } from "./camera";

const STILL = 8;                 // px: less than this is a tap
const WAIT_MS = 120;             // a second finger may be on its way

type One = { el: Element; at: Touch; down: boolean; timer: number };
let one: One | null = null;
let two: [Point, Point] | null = null;

const point = (t: Touch): Point => ({ x: t.clientX, y: t.clientY });
function mouse(type: string, el: EventTarget, t: Touch) {
  el.dispatchEvent(new MouseEvent(type, { bubbles: true, cancelable: true, view: window, clientX: t.clientX, clientY: t.clientY, button: 0, buttons: type === "mouseup" ? 0 : 1 }));
}
function press(o: One) {
  clearTimeout(o.timer);
  if (o.down) return;
  o.down = true;
  mouse("mousedown", o.el, o.at);
}
/** What one finger was doing isn't done. */
function drop() {
  if (!one) return;
  clearTimeout(one.timer);
  if (one.down) {
    document.dispatchEvent(new Event("table:forget"));
    mouse("mouseup", document, one.at);
  }
  one = null;
}

export function setupTouch() {
  const viewport = document.getElementById("viewport")!;
  const onTable = (e: TouchEvent) => Array.from(e.touches).filter(t => viewport.contains(t.target as Node));

  viewport.addEventListener("touchstart", e => {
    e.preventDefault();                                        // no mouse of the browser's own, and no scrolling
    const all = onTable(e), t = all[0];
    if (all.length === 1 && t) {
      const el = t.target as Element;
      if (!el.closest(".token")) {
        (document.activeElement as HTMLElement | null)?.blur();
        const o: One = { el, at: t, down: false, timer: 0 };
        o.timer = window.setTimeout(() => press(o), WAIT_MS);
        one = o;
      }
    } else if (all.length === 2) {
      drop();
      for (const f of all) (f.target as Element).closest(".token")?.dispatchEvent(new PointerEvent("pointercancel"));
      two = [point(all[0]!), point(all[1]!)];
    }
  }, { passive: false });

  viewport.addEventListener("touchmove", e => {
    e.preventDefault();
    const all = onTable(e);
    if (two && all.length >= 2) {
      const now: [Point, Point] = [point(all[0]!), point(all[1]!)];
      pinchView(two, now);
      two = now;
      return;
    }
    const t = one && all.find(x => x.identifier === one!.at.identifier);
    if (!one || !t || (!one.down && Math.hypot(t.clientX - one.at.clientX, t.clientY - one.at.clientY) < STILL)) return;
    press(one);
    one.at = t;
    mouse("mousemove", one.el, t);
  }, { passive: false });

  const end = (e: TouchEvent) => {
    e.preventDefault();
    if (onTable(e).length < 2) two = null;
    const t = one && Array.from(e.changedTouches).find(x => x.identifier === one!.at.identifier);
    if (!one || !t) return;
    if (e.type === "touchcancel") return drop();
    press(one);
    mouse("mouseup", one.el, t);
    one = null;
  };
  viewport.addEventListener("touchend", end, { passive: false });
  viewport.addEventListener("touchcancel", end, { passive: false });
}
