// camera.ts — moving and zooming the table: drag it, turn the wheel, or use the buttons below the map.
import { seesHidden, type Point } from "@criticaltable/shared";
import { isLight, table } from "../store/tableStore";
import { START, centered, fit, pinch, recenter, toTable, wheel, type View } from "./view";

let view: View = START;
const watchers = new Set<(v: View) => void>();

function setView(next: View) {
  view = next;
  document.getElementById("tabletop")!.style.transform = `translate(${view.x}px, ${view.y}px) scale(${view.scale})`;
  for (const w of watchers) w(view);
}

/** Tells `watch` whenever the table is moved or zoomed; returns how to stop. */
export function onView(watch: (v: View) => void): () => void {
  watchers.add(watch);
  return () => { watchers.delete(watch); };
}

const viewport = () => document.getElementById("viewport")!;
/** A point of the window, inside the viewport. */
function inside(clientX: number, clientY: number): Point {
  const r = viewport().getBoundingClientRect();
  return { x: clientX - r.left, y: clientY - r.top };
}

/** Where a point of the table is in the window. */
export function screenPoint(p: Point): Point {
  const r = viewport().getBoundingClientRect();
  return { x: p.x * view.scale + view.x + r.left, y: p.y * view.scale + view.y + r.top };
}
/** Where a point of the window is on the table. */
export const tablePoint = (clientX: number, clientY: number): Point => toTable(view, inside(clientX, clientY));
export const zoom = () => view.scale;
export const resetView = () => setView(START);
/** Moves a point of the table to the middle of the window. */
export const lookAt = (p: Point) => setView(centered(view, p, { w: viewport().clientWidth, h: viewport().clientHeight }));

/** Two fingers of the window, from where they were to where they are. */
export function pinchView(from: [Point, Point], to: [Point, Point]) {
  const at = (p: Point) => inside(p.x, p.y);
  setView(pinch(view, [at(from[0]), at(from[1])], [at(to[0]), at(to[1])]));
}

export function setupCamera() {
  const el = viewport();
  el.addEventListener("wheel", e => {
    e.preventDefault();
    setView(wheel(view, inside(e.clientX, e.clientY), e.deltaY));
  }, { passive: false });

  // drag the empty table (tokens keep their own mouse to themselves)
  el.addEventListener("mousedown", e => {
    const from = view, x0 = e.clientX, y0 = e.clientY;
    const move = (ev: MouseEvent) => setView({ ...view, x: from.x + ev.clientX - x0, y: from.y + ev.clientY - y0 });
    const up = () => {
      document.removeEventListener("mousemove", move);
      document.removeEventListener("mouseup", up);
    };
    document.addEventListener("mousemove", move);
    document.addEventListener("mouseup", up);
  });

  const button = (id: string, to: () => View) => document.getElementById(id)!.addEventListener("click", () => setView(to()));
  const fitTo = (side: "w" | "h") => () => {
    const { map } = table.getState();
    return map.w ? fit(map, { w: el.clientWidth, h: el.clientHeight }, side) : view;
  };
  button("fitWidthBtn", fitTo("w"));
  button("fitHeightBtn", fitTo("h"));
  button("recenterBtn", () => recenter(view));
  // masters: see the map as the players do (fog and sight), the same switch as in Perception
  const asPlayers = document.getElementById("seeAsPlayersBtn")!;
  asPlayers.addEventListener("click", () => table.setState(s => ({ fogPreview: !s.fogPreview })));
  const showAsPlayers = () => {
    const { role, fogPreview } = table.getState();
    asPlayers.hidden = !seesHidden(role) || isLight();     // a light table has no fog or sight
    asPlayers.setAttribute("aria-pressed", String(fogPreview));
    asPlayers.classList.toggle("active", fogPreview);
  };
  table.subscribe((s, before) => { if (s.role !== before.role || s.fogPreview !== before.fogPreview || s.mode !== before.mode) showAsPlayers(); });
  showAsPlayers();
}
