// fogTools.ts — drawing the fog with the mouse: rectangle, polygon, brush and eraser. The left button draws; the others, and the
// wheel, move and zoom the table as always. Alt: not on the grid. Shift: the other way around. Ctrl+Z undoes, Escape stops.
import { canManageFog, type FogOp, type Point } from "@criticaltable/shared";
import { toast } from "../../../shared/notice";
import { drawOnFog, undoFog } from "../../store/actions";
import { pickFogTool, setFogSize, table, type FogTool } from "../../store/tableStore";
import { onView, tablePoint, zoom } from "../camera";
import { cellOf } from "../cells";
import { fogCells, fogCorner, fogRect } from "./snap";
import { t as tr } from "../../../i18n/i18n";

const SVG = "http://www.w3.org/2000/svg";
const SEND_MS = 90;                // strokes go out in pieces
const CLOSE_PX = 12;               // a click this near the first corner closes a polygon

let overlay: SVGSVGElement, shape: SVGPathElement, dot: SVGCircleElement;
let first: SVGCircleElement;        // the polygon's first corner, once a click there closes it
let last: Point | null = null;      // where the mouse is on the table
let corners: Point[] = [];          // of the polygon being drawn
let drag: { from: Point; alt: boolean } | null = null;
let stroke: { group: string; cover: boolean; waiting: Point[]; timer: number } | null = null;
let keys = { alt: false, shift: false };

const tool = () => table.getState().fogTool;
const fail = (err: unknown) => toast((err as Error).message || tr("table.couldNotDrawFog"), "err");
const draw = (op: FogOp) => { drawOnFog(op).catch(fail); };
const newGroup = () => Math.random().toString(36).slice(2);

/** Whether it adds fog: by its tool, or (shapes) as chosen; Shift turns it around. */
function covers(t: FogTool) {
  const { fogCover } = table.getState(), base = t === "brush" ? true : t === "eraser" ? false : fogCover;
  return base !== keys.shift;
}
/** In table pixels. */
function radius() {
  const { fogSize, grid: g } = table.getState(), { w, h } = cellOf(g);
  return (fogSize * Math.min(w, h)) / 2;
}
const grid = () => table.getState().grid;

// ------------------------------------------------------------------ what it would do
function preview() {
  const t = tool();
  shape.setAttribute("d", "");
  dot.style.display = first.style.display = "none";
  if (!t) return;
  overlay.classList.toggle("covers", covers(t));
  overlay.style.setProperty("--line", `${2 / zoom()}px`);
  if ((t === "brush" || t === "eraser") && last) {
    dot.style.display = "";
    dot.setAttribute("cx", String(last.x));
    dot.setAttribute("cy", String(last.y));
    dot.setAttribute("r", String(radius()));
  }
  if (t === "rect" && last && (drag || !keys.alt)) {
    const from = drag?.from ?? last, cells = fogCells(grid(), from, last, keys.alt);           // alone: the cell it would begin with
    if (cells) shape.setAttribute("d", cells.map(p => `M${p.map(q => `${q.x} ${q.y}`).join("L")}Z`).join(""));
    else { const { a, b } = fogRect(grid(), from, last, keys.alt); shape.setAttribute("d", `M${a.x} ${a.y}H${b.x}V${b.y}H${a.x}Z`); }
  }
  if (t === "poly" && corners.length >= 3) {
    first.style.display = "";
    first.setAttribute("cx", String(corners[0]!.x));
    first.setAttribute("cy", String(corners[0]!.y));
    first.setAttribute("r", String(8 / zoom()));
  }
  if (t === "poly" && last) {
    const at = fogCorner(grid(), last, keys.alt), all = [...corners, at];
    if (corners.length) shape.setAttribute("d", `M${all.map(p => `${p.x} ${p.y}`).join("L")}${corners.length > 1 ? "Z" : ""}`);
    dot.style.display = "";
    dot.setAttribute("cx", String(at.x));
    dot.setAttribute("cy", String(at.y));
    dot.setAttribute("r", String(5 / zoom()));
  }
}

// ------------------------------------------------------------------ the tools
function closePolygon() {
  if (corners.length >= 3) draw({ kind: "poly", cover: covers("poly"), points: corners });
  corners = [];
  preview();
}

function addCorner(p: Point) {
  const at = fogCorner(grid(), p, keys.alt), start = corners[0];
  if (start && corners.length >= 3 && Math.hypot(at.x - start.x, at.y - start.y) * zoom() < CLOSE_PX) return closePolygon();
  const before = corners[corners.length - 1];
  if (before && before.x === at.x && before.y === at.y) return;                 // a double click
  corners.push(at);
  preview();
}

/** Sends what was painted since the last time; its first point is where that ended. */
function flush() {
  if (!stroke || !stroke.waiting.length) return;
  const points = stroke.waiting;
  stroke.waiting = points.slice(-1);
  draw({ kind: "stroke", cover: stroke.cover, group: stroke.group, points, r: radius() });
}
function paintTo(p: Point) {
  if (!stroke) return;
  stroke.waiting.push(p);
  if (stroke.timer) return;
  stroke.timer = window.setTimeout(() => { if (stroke) { stroke.timer = 0; if (stroke.waiting.length > 1) flush(); } }, SEND_MS);
}
function endStroke() {
  if (!stroke) return;
  clearTimeout(stroke.timer);
  if (stroke.waiting.length > 1) flush();
  stroke = null;
}

function down(e: MouseEvent) {
  const t = tool();
  if (!t || e.button !== 0) return;
  e.preventDefault();
  e.stopImmediatePropagation();                                                 // the table stays where it is
  (document.activeElement as HTMLElement | null)?.blur();
  look(e);
  const p = tablePoint(e.clientX, e.clientY);
  if (t === "poly") return addCorner(p);
  if (t === "rect") drag = { from: p, alt: e.altKey };
  else {
    stroke = { group: newGroup(), cover: covers(t), waiting: [p], timer: 0 };
    flush();                                                                    // a click alone leaves a dot
  }
  preview();
}

function look(e: MouseEvent) {
  keys = { alt: e.altKey, shift: e.shiftKey };
  last = tablePoint(e.clientX, e.clientY);
}
function move(e: MouseEvent) {
  if (!tool()) return;
  look(e);
  paintTo(last!);
  preview();
}
function up(e: MouseEvent) {
  const t = tool();
  if (!t || e.button !== 0) return;
  look(e);
  if (stroke) { paintTo(last!); endStroke(); }
  if (drag && t === "rect") {
    const { a, b } = fogRect(grid(), drag.from, last!, keys.alt), cells = fogCells(grid(), drag.from, last!, keys.alt), group = newGroup();
    drag = null;
    if (cells) cells.forEach(points => draw({ kind: "poly", cover: covers(t), group, points }));
    else if (b.x > a.x && b.y > a.y) draw({ kind: "rect", cover: covers(t), a, b });
  }
  preview();
}

/** Drops what isn't finished. */
function forget() {
  endStroke();
  corners = [];
  drag = null;
  preview();
}

const typing = () => {
  const a = document.activeElement as HTMLElement | null;
  return !!a && (a.isContentEditable || /^(TEXTAREA|SELECT)$/.test(a.tagName) || (a.tagName === "INPUT" && (a as HTMLInputElement).type !== "range"));
};

function onKey(e: KeyboardEvent) {
  const t = tool();
  if (!t) return;
  if (e.key === "Alt" || e.key === "Shift") { keys = { alt: e.altKey, shift: e.shiftKey }; if (e.key === "Alt") e.preventDefault(); return preview(); }
  if (typing() || document.querySelector(".modal-open")) return;
  const done = () => { e.preventDefault(); e.stopImmediatePropagation(); };
  if (e.key === "Escape") {
    done();
    if (corners.length || drag || stroke) forget(); else pickFogTool(null);
  } else if (e.key === "Enter" && t === "poly") { done(); closePolygon(); }
  else if (e.key === "Backspace" && t === "poly" && corners.length) { done(); corners.pop(); preview(); }
  else if (e.key === "[" || e.key === "]") { done(); setFogSize(table.getState().fogSize + (e.key === "]" ? 0.5 : -0.5)); preview(); }
  else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z") {
    done();
    if (corners.length) { corners.pop(); preview(); } else undoFog().catch(fail);
  }
}

export function setupFogTools() {
  overlay = document.createElementNS(SVG, "svg");
  overlay.id = "fogOverlay";
  shape = document.createElementNS(SVG, "path");
  dot = document.createElementNS(SVG, "circle");
  first = document.createElementNS(SVG, "circle");
  first.classList.add("first");
  overlay.append(shape, dot, first);
  document.getElementById("tabletop")!.append(overlay);

  const viewport = document.getElementById("viewport")!;
  viewport.addEventListener("mousedown", down, true);
  viewport.addEventListener("dblclick", e => { if (tool() === "poly") { e.stopPropagation(); closePolygon(); } }, true);
  viewport.addEventListener("mouseleave", () => { if (!drag && !stroke) { last = null; preview(); } });
  viewport.addEventListener("contextmenu", e => { if (tool()) e.preventDefault(); });
  document.addEventListener("mousemove", move);
  document.addEventListener("mouseup", up);
  document.addEventListener("table:forget", () => { if (!drag && !stroke) return; drag = null; endStroke(); preview(); });
  document.addEventListener("keydown", onKey, true);
  document.addEventListener("keyup", e => { if (tool() && (e.key === "Alt" || e.key === "Shift")) { keys = { alt: e.altKey, shift: e.shiftKey }; preview(); } });
  onView(preview);

  table.subscribe((s, before) => {
    if (s.fogTool && !canManageFog(s.role)) return pickFogTool(null);
    if (s.fogTool !== before.fogTool || s.mapId !== before.mapId) {
      forget();
      document.body.classList.toggle("fog-tool", !!s.fogTool);
    }
    if (s.fogSize !== before.fogSize || s.fogCover !== before.fogCover) preview();
  });
}
