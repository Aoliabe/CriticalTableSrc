// sheetSwipe.ts — phones: the side panels are bottom sheets (session.css "FINGERS AND PHONES"); dragging one down by its
// head closes it, as its × would.
const PANELS = ".session-drawer, .adventure-panel, .notes-panel, .master-panel, .scene-panel, .chat-panel";
/** Whether the side panels are bottom sheets now, covering most of the table (as session.css has it). */
export const phone = () => matchMedia("(max-width: 640px), (max-height: 480px)").matches;

export function setupSheetSwipe() {
  let from: { y: number; panel: HTMLElement; id: number } | null = null;
  document.addEventListener("pointerdown", e => {
    if (!phone() || e.pointerType === "mouse") return;
    const head = (e.target as HTMLElement).closest?.(".drawer-head");
    const panel = head?.closest<HTMLElement>(PANELS);
    if (!panel || (e.target as HTMLElement).closest("button, input, select, textarea")) return;
    from = { y: e.clientY, panel, id: e.pointerId };
  });
  document.addEventListener("pointermove", e => {
    if (from?.id !== e.pointerId) return;
    const down = Math.max(0, e.clientY - from.y);
    from.panel.style.transform = down ? `translateY(${down}px)` : "";
  });
  const end = (e: PointerEvent) => {
    if (from?.id !== e.pointerId) return;
    const { panel, y } = from;
    from = null;
    panel.style.transform = "";
    if (e.type === "pointerup" && e.clientY - y > 80) panel.querySelector<HTMLButtonElement>(".drawer-head .drawer-close")?.click();
  };
  document.addEventListener("pointerup", end);
  document.addEventListener("pointercancel", end);
}
