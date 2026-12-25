// sceneTools.ts — what those who run the table do to a scene with the mouse: move and resize its maps (the Maps tab) and objects (the Objects tab), draw and
// erase walls (the Perception tab), and draw where players come in and go out. The left button acts; the others, and the wheel, move and
// zoom the table as always. Escape stops. Moved maps and the line tool's walls catch the grid; Alt lets them go anywhere.
import { cleanGrid, distanceToWall, followPicture, isObject, roundCell, runsTable, simplifyStroke, type MapLight, type Picture, type Point, type Wall } from "@criticaltable/shared";
import { toast } from "../../shared/notice";
import { changePicture, setEntrance, setExits, setLights } from "../store/actions";
import { cutWalls, drawWalls, eraseWalls, redoWalls, undoWalls } from "../store/wallHistory";
import { pickArea, pickLight, pickPicture, pickWallTool, table } from "../store/tableStore";
import { onView, tablePoint, zoom } from "./camera";
import { cellOf, onGrid } from "./cells";
import { fogRect, wallPoint } from "./fog/snap";
import { boxOf } from "./map";
import { t as tr } from "../../i18n/i18n";

const SVG = "http://www.w3.org/2000/svg";
const NEAR_PX = 8;                 // a click this near a wall, or a corner, is on it
const SMALLEST = 16;               // table pixels on a map's shorter side
const CLICK_PX = 4;                // moved less than this: a click

let overlay: SVGSVGElement, wallLines: SVGGElement, frame: SVGRectElement, corners: SVGRectElement[] = [];
let preview: SVGPathElement, dot: SVGCircleElement, wayRect: SVGRectElement, lightMarks: SVGGElement;
/** a light being dragged: where it was */
let lightDrag: MapLight | null = null;
let last: Point | null = null;
/** where the line tool's next wall begins */
let chain: Point | null = null;
let stroke: Point[] | null = null;
/** where the entrance or the exit being drawn began */
let areaFrom: Point | null = null;
/** the eraser's (or the remove tool's) drag, while it lasts: what it erases is one step to undo */
let erasing: object | null = null;
/** Alt held, at the last press or move: nothing catches the grid */
let alt = false;
type Box = { x: number; y: number; w: number; h: number };
/** `at`: the map and its walls when the drag began, so the walls follow it from where they were */
let drag: { id: string; from: Point; box: Box; corner: number | null; at: { pictures: Picture[]; walls: Wall[] } } | null = null;
let pressed: { x: number; y: number } | null = null;

const fail = (err: unknown) => toast((err as Error).message || tr("scene.couldNotSave"), "err");
const runs = () => runsTable(table.getState().role);
const inTab = (tab: "scenes" | "maps" | "objects" | "perception") => { const s = table.getState(); return runs() && s.side === "scene" && s.sceneTab === tab; };
const showsWalls = () => inTab("perception") || !!table.getState().wallTool;
const picked = (): (Picture & Box) | null => {
  const { pictures, picked: id } = table.getState(), p = pictures.find(x => x.id === id), b = p && boxOf(p);
  return p && b && inPicturesTab(p) ? { ...p, w: b.w, h: b.h } : null;
};
/** Maps are worked on in the Maps tab, objects in the Objects tab: elsewhere clicks go through them. */
const inPicturesTab = (p: Picture) => inTab(isObject(p) ? "objects" : "maps");
const boxCorners = (b: Box): Point[] => [{ x: b.x, y: b.y }, { x: b.x + b.w, y: b.y }, { x: b.x + b.w, y: b.y + b.h }, { x: b.x, y: b.y + b.h }];
const wallAt = (p: Point) => { const s = table.getState(); return wallPoint(s.grid, p, alt ? null : s.wallSnap); };
const eraserRadius = () => { const { w, h } = cellOf(table.getState().grid); return Math.min(w, h) / 2; };

// ------------------------------------------------------------------ what's on the overlay
function paint() {
  const s = table.getState(), line = 2 / zoom();
  overlay.style.setProperty("--line", `${line}px`);
  overlay.style.setProperty("--wall", s.wallColor);
  // walls
  wallLines.replaceChildren();
  if (showsWalls()) for (const w of s.walls) {
    const l = document.createElementNS(SVG, "line");
    if (w.blocks) l.classList.add(w.blocks);
    if (w.door) l.classList.add("door", ...(w.door.open ? ["open"] : []));
    Object.entries({ x1: w.a.x, y1: w.a.y, x2: w.b.x, y2: w.b.y }).forEach(([k, v]) => l.setAttribute(k, String(v)));
    wallLines.append(l);
  }
  // lights: their middle, and how far they reach
  lightMarks.replaceChildren();
  if (showsWalls() || s.lightPick) {
    const one = roundCell(s.grid), per = cleanGrid(s.grid).perCell;
    for (const l of s.lights) {
      const reach = document.createElementNS(SVG, "ellipse"), mid = document.createElementNS(SVG, "circle");
      reach.classList.add("light-reach", l.level);
      Object.entries({ cx: l.x, cy: l.y, rx: (l.range / per) * one.x, ry: (l.range / per) * one.y }).forEach(([k, v]) => reach.setAttribute(k, String(v)));
      mid.classList.add("light-mid", l.level, ...(l.all ? ["all"] : []));
      Object.entries({ cx: l.x, cy: l.y, r: 7 / zoom() }).forEach(([k, v]) => mid.setAttribute(k, String(v)));
      lightMarks.append(...(l.all ? [] : [reach]), mid);
    }
  }
  // the map being changed
  const p = picked();
  frame.style.display = p ? "" : "none";
  corners.forEach(c => (c.style.display = p ? "" : "none"));
  if (p) {
    Object.entries({ x: p.x, y: p.y, width: p.w, height: p.h }).forEach(([k, v]) => frame.setAttribute(k, String(v)));
    const size = 10 / zoom();
    boxCorners(p).forEach((c, i) => {
      Object.entries({ x: c.x - size / 2, y: c.y - size / 2, width: size, height: size }).forEach(([k, v]) => corners[i]!.setAttribute(k, String(v)));
    });
    overlay.classList.toggle("moving", s.moving);
  }
  // where players come in or go out, while it's drawn (engine/passages.ts has those that are there)
  wayRect.style.display = areaFrom && last && s.areaPick ? "" : "none";
  if (areaFrom && last && s.areaPick) {
    const a = drawnArea(areaFrom, last);
    wayRect.setAttribute("class", s.areaPick === "entrance" ? "way-in" : "way-out");
    Object.entries({ x: a.x, y: a.y, width: a.w, height: a.h }).forEach(([k, v]) => wayRect.setAttribute(k, String(v)));
  }
  // what a tool would do
  preview.setAttribute("d", "");
  dot.style.display = "none";
  const tool = s.wallTool;
  if ((tool === "line" || tool === "door") && last) {
    const to = wallAt(last);
    if (chain) preview.setAttribute("d", `M${chain.x} ${chain.y}L${to.x} ${to.y}`);
    showDot(to, 5 / zoom());
  }
  if (tool === "brush" && stroke && stroke.length > 1) preview.setAttribute("d", `M${stroke.map(q => `${q.x} ${q.y}`).join("L")}`);
  if ((tool === "eraser" || tool === "remove") && last) showDot(last, eraserRadius());
  if (((s.areaPick && !areaFrom) || s.lightPick) && last) showDot(last, 6 / zoom());
}
/** Whole cells, as the fog's rectangle; as it is, with Alt. */
function drawnArea(from: Point, to: Point): Box {
  const { a, b } = fogRect(cleanGrid(table.getState().grid), from, to, alt);
  return { x: Math.round(a.x), y: Math.round(a.y), w: Math.round(b.x - a.x), h: Math.round(b.y - a.y) };
}
/** The light whose middle is under that point, in the Perception tab. */
function lightAt(p: Point): MapLight | undefined {
  if (!showsWalls()) return undefined;
  const near = NEAR_PX * 1.5 / zoom();
  return [...table.getState().lights].reverse().find(l => Math.hypot(l.x - p.x, l.y - p.y) <= near);
}
function showDot(p: Point, r: number) {
  dot.style.display = "";
  dot.setAttribute("cx", String(p.x));
  dot.setAttribute("cy", String(p.y));
  dot.setAttribute("r", String(r));
}

// ------------------------------------------------------------------ the mouse
/** The walls under a circle. */
const wallsNear = (p: Point, r: number) => table.getState().walls.filter(w => distanceToWall(p, w) <= r).map(w => w.id);

/** The remove tool: whole walls, wherever it passes. */
function removeAt(p: Point) {
  const ids = wallsNear(p, eraserRadius());
  if (ids.length) eraseWalls(ids, erasing ?? undefined).catch(fail);
}
/** What's left of a wall outside a circle: none, one or two pieces. */
function outside(w: Wall, p: Point, r: number): [Point, Point][] {
  const d = { x: w.b.x - w.a.x, y: w.b.y - w.a.y }, f = { x: w.a.x - p.x, y: w.a.y - p.y };
  const A = d.x * d.x + d.y * d.y, B = 2 * (f.x * d.x + f.y * d.y), C = f.x * f.x + f.y * f.y - r * r, disc = B * B - 4 * A * C;
  if (!A || disc <= 0) return [[w.a, w.b]];
  const t1 = (-B - Math.sqrt(disc)) / (2 * A), t2 = (-B + Math.sqrt(disc)) / (2 * A), at = (t: number) => round({ x: w.a.x + d.x * t, y: w.a.y + d.y * t });
  const out: [Point, Point][] = [];
  if (t1 > 0) out.push([w.a, at(Math.min(1, t1))]);
  if (t2 < 1) out.push([at(Math.max(0, t2)), w.b]);
  return out.filter(([a, b]) => Math.hypot(b.x - a.x, b.y - a.y) >= 2);
}
/** The eraser: only the walls' parts under it (a door goes whole). A little inside the circle, so a piece's rounded end isn't cut again. */
function eraseAt(p: Point) {
  const r = eraserRadius(), hit = table.getState().walls.filter(w => distanceToWall(p, w) <= r - 1.5);
  if (!hit.length) return;
  const made = hit.filter(w => !w.door).flatMap(({ id: _, picture: __, ...w }) => outside({ id: "", ...w }, p, r).map(([a, b]) => ({ ...w, a, b })));
  cutWalls(hit, made, erasing ?? undefined).catch(fail);
}

function down(e: MouseEvent) {
  if (!runs()) return;
  if ((e.target as Element | null)?.closest?.(".passage-head")) { pressed = null; return; }      // an exit's drop-down
  pressed = e.button === 0 ? { x: e.clientX, y: e.clientY } : null;
  const s = table.getState(), p = tablePoint(e.clientX, e.clientY);
  last = p;
  alt = e.altKey;
  const take = () => { e.preventDefault(); e.stopImmediatePropagation(); (document.activeElement as HTMLElement | null)?.blur(); };
  if (e.button === 2 && (s.wallTool === "line" || s.wallTool === "door") && chain) { take(); chain = null; return paint(); }
  if (e.button !== 0) return;
  if ((e.target as Element | null)?.closest?.(".door-mark") && !s.wallTool && !s.areaPick) return;   // doors.ts has it

  if (s.lightPick) {
    take();
    pickLight(false);
    const range = Math.round(cleanGrid(s.grid).perCell * 4 * 10) / 10;                     // four cells, to begin with
    setLights([...s.lights, { id: crypto.randomUUID().slice(0, 12), x: Math.round(p.x), y: Math.round(p.y), range, level: "normal" }]).catch(fail);
    return;
  }
  if (!s.wallTool) {
    const l = lightAt(p);
    if (l) { take(); lightDrag = l; return; }
  }
  if (s.areaPick) { take(); areaFrom = p; return paint(); }
  if (s.wallTool === "line") {
    take();
    const at = wallAt(p);
    if (chain && (chain.x !== at.x || chain.y !== at.y)) drawWalls([{ a: chain, b: at, ...blocks() }]).catch(fail);
    chain = at;
    return paint();
  }
  if (s.wallTool === "door") {                                             // one door: from one click to the next
    take();
    const at = wallAt(p);
    if (!chain) chain = at;
    else if (chain.x !== at.x || chain.y !== at.y) { drawWalls([{ a: chain, b: at, door: {} }]).catch(fail); chain = null; }
    return paint();
  }
  if (s.wallTool === "brush") { take(); stroke = [p]; return paint(); }                    // curves: it doesn't catch the grid
  if (s.wallTool === "eraser") { take(); erasing = {}; eraseAt(p); return paint(); }
  if (s.wallTool === "remove") { take(); erasing = {}; removeAt(p); return paint(); }
  const pic = picked();
  if (pic) {
    const near = NEAR_PX / zoom(), corner = boxCorners(pic).findIndex(c => Math.abs(c.x - p.x) <= near && Math.abs(c.y - p.y) <= near);
    const inside = p.x >= pic.x && p.x <= pic.x + pic.w && p.y >= pic.y && p.y <= pic.y + pic.h;
    if (corner >= 0 || (s.moving && inside)) {
      take();
      drag = { id: pic.id, from: p, box: { x: pic.x, y: pic.y, w: pic.w, h: pic.h }, corner: corner >= 0 ? corner : null, at: { pictures: s.pictures, walls: s.walls } };
    }
  }
}

/** Where the map would be now, as the mouse has gone. */
function dragged(p: Point, free: boolean): Box {
  const { box: b, from, corner } = drag!;
  if (corner === null) {                                                     // moved: its corner on the grid's, unless Alt
    const to = { x: b.x + p.x - from.x, y: b.y + p.y - from.y };
    return { ...b, ...(alt ? { x: Math.round(to.x), y: Math.round(to.y) } : onGrid(table.getState().grid, to)) };
  }
  const anchor = boxCorners(b)[(corner + 2) % 4]!;
  let w = Math.max(SMALLEST, Math.abs(p.x - anchor.x)), h = Math.max(SMALLEST, Math.abs(p.y - anchor.y));
  if (!free) { const k = Math.max(w / b.w, h / b.h); w = b.w * k; h = b.h * k; }           // as wide as tall as it was
  w = Math.round(w); h = Math.round(h);
  return { x: p.x < anchor.x ? anchor.x - w : anchor.x, y: p.y < anchor.y ? anchor.y - h : anchor.y, w, h };
}
function showDragged(b: Box) {
  const { id, at } = drag!, before = at.pictures.find(q => q.id === id);
  if (!before) return;
  const after = { ...before, ...b };
  table.setState({ pictures: at.pictures.map(q => (q === before ? after : q)), walls: followPicture(at.walls, at.pictures, before, after) });
}

function move(e: MouseEvent) {
  if (!runs()) return;
  const s = table.getState();
  if (!drag && !s.wallTool && !s.areaPick && !s.lightPick && !lightDrag) return;
  last = tablePoint(e.clientX, e.clientY);
  if (lightDrag) { const id = lightDrag.id, at = last; table.setState(x => ({ lights: x.lights.map(l => (l.id === id ? { ...l, x: Math.round(at.x), y: Math.round(at.y) } : l)) })); return; }
  alt = e.altKey;
  if (drag) return showDragged(dragged(last, e.shiftKey));
  if (stroke) stroke.push(last);
  if (erasing) (s.wallTool === "remove" ? removeAt : eraseAt)(last);
  paint();
}

function up(e: MouseEvent) {
  if (e.button !== 0) return;
  const click = pressed && Math.hypot(e.clientX - pressed.x, e.clientY - pressed.y) < CLICK_PX;
  pressed = null;
  alt = e.altKey;
  if (areaFrom) {
    const a = drawnArea(areaFrom, tablePoint(e.clientX, e.clientY)), s = table.getState(), what = s.areaPick;
    areaFrom = null;
    if (!what || a.w < 8 || a.h < 8) return paint();                                     // a slip: still drawing
    pickArea(null);
    (what === "entrance" ? setEntrance(a) : setExits([...s.exits, { id: crypto.randomUUID(), ...a, to: null }])).catch(fail);
    return;
  }
  if (lightDrag) {
    const was = lightDrag, now = table.getState().lights;
    lightDrag = null;
    if (!click) setLights(now).catch(fail);
    else table.setState({ lights: now.map(l => (l.id === was.id ? was : l)) });
    return;
  }
  if (drag) {
    const b = dragged(tablePoint(e.clientX, e.clientY), e.shiftKey), id = drag.id;
    drag = null;
    changePicture(id, b).catch(fail);
    return;
  }
  if (stroke) {
    const { w, h } = cellOf(table.getState().grid), points = simplifyStroke(stroke, Math.min(w, h) / 8);
    stroke = null;
    drawWalls(points.slice(1).map((b, i) => ({ a: round(points[i]!), b: round(b), ...blocks() }))).catch(fail);
    return paint();
  }
  erasing = null;
  // a click on a map, in the Maps tab, picks it; on an object, in the Objects tab (those over the tokens first)
  if (click && (inTab("maps") || inTab("objects")) && !table.getState().wallTool && (e.target as Element | null)?.closest?.("#viewport")) {
    const all = table.getState().pictures, mine = inTab("objects") ? [...all.filter(q => q.layer === "below"), ...all.filter(q => q.layer === "above")] : all.filter(q => !isObject(q));
    const p = tablePoint(e.clientX, e.clientY), on = [...mine].reverse().find(q => {
      const b = boxOf(q);
      return b && p.x >= q.x && p.x <= q.x + b.w && p.y >= q.y && p.y <= q.y + b.h;
    });
    if (on) pickPicture(on.id);
  }
}
const round = (p: Point) => ({ x: Math.round(p.x), y: Math.round(p.y) });
/** What new walls stop, as picked in the Perception tab (nothing said: both). */
const blocks = () => { const b = table.getState().wallBlocks; return b === "all" ? {} : { blocks: b }; };

/** Drops what isn't finished. */
function forget() {
  chain = stroke = areaFrom = null;
  erasing = null;
  if (drag) { const { id, box, at } = drag; drag = null; table.setState(s => ({ pictures: s.pictures.map(q => (q.id === id ? { ...q, ...box } : q)), walls: at.walls })); }
  paint();
}

const typing = () => {
  const a = document.activeElement as HTMLElement | null;
  return !!a && (a.isContentEditable || /^(TEXTAREA|SELECT|INPUT)$/.test(a.tagName));
};

function onKey(e: KeyboardEvent) {
  const s = table.getState();
  if (typing() || document.querySelector(".modal-open")) return;
  // Ctrl+Z / Ctrl+Y (or Ctrl+Shift+Z): one's own walls, while they're shown
  const key = e.key.toLowerCase();
  if ((e.ctrlKey || e.metaKey) && !e.altKey && (key === "z" || key === "y") && showsWalls() && !drag && !stroke) {
    e.preventDefault();
    e.stopImmediatePropagation();
    chain = null;
    const again = key === "y" || e.shiftKey;
    (again ? redoWalls() : undoWalls())
      .then(done => { if (!done) toast(tr(again ? "scene.nothingToRedo" : "scene.nothingToUndo"), "info"); })
      .catch(fail);
    return paint();
  }
  if (e.key !== "Escape") return;
  if (!s.wallTool && !s.areaPick && !s.lightPick && !drag && !lightDrag) return;
  e.preventDefault();
  e.stopImmediatePropagation();
  if (drag || chain || stroke || areaFrom) forget();
  else if (lightDrag) { const was = lightDrag; lightDrag = null; table.setState(x => ({ lights: x.lights.map(l => (l.id === was.id ? was : l)) })); }
  else if (s.areaPick) pickArea(null);
  else if (s.lightPick) pickLight(false);
  else pickWallTool(null);
}

export function setupSceneTools() {
  overlay = document.createElementNS(SVG, "svg");
  overlay.id = "sceneOverlay";
  wallLines = document.createElementNS(SVG, "g");
  wallLines.classList.add("walls");
  frame = document.createElementNS(SVG, "rect");
  frame.classList.add("frame");
  corners = [0, 1, 2, 3].map(() => { const r = document.createElementNS(SVG, "rect"); r.classList.add("corner"); return r; });
  preview = document.createElementNS(SVG, "path");
  preview.classList.add("preview");
  dot = document.createElementNS(SVG, "circle");
  wayRect = document.createElementNS(SVG, "rect");
  lightMarks = document.createElementNS(SVG, "g");
  lightMarks.classList.add("lights");
  overlay.append(wallLines, lightMarks, frame, ...corners, preview, dot, wayRect);
  document.getElementById("tabletop")!.append(overlay);

  const viewport = document.getElementById("viewport")!;
  viewport.addEventListener("mousedown", down, true);
  viewport.addEventListener("contextmenu", e => { if (table.getState().wallTool) e.preventDefault(); });
  viewport.addEventListener("mouseleave", () => { if (!drag && !stroke && !areaFrom) { last = null; paint(); } });
  document.addEventListener("mousemove", move);
  document.addEventListener("mouseup", up);
  document.addEventListener("table:forget", forget);
  document.addEventListener("keydown", onKey, true);
  onView(paint);

  table.subscribe((s, before) => {
    if ((s.wallTool || s.areaPick || s.lightPick) && !runsTable(s.role)) { pickWallTool(null); pickArea(null); pickLight(false); return; }
    if (!s.areaPick) areaFrom = null;
    if (s.mapId !== before.mapId) lightDrag = null;
    if (s.wallTool !== before.wallTool || s.mapId !== before.mapId) { chain = stroke = null; erasing = null; }
    if (s.mapId !== before.mapId && drag) drag = null;
    document.body.classList.toggle("wall-tool", !!s.wallTool || !!s.areaPick || s.lightPick);
    if (s.walls !== before.walls || s.wallColor !== before.wallColor || s.pictures !== before.pictures || s.picked !== before.picked || s.moving !== before.moving || s.side !== before.side
      || s.sceneTab !== before.sceneTab || s.wallTool !== before.wallTool || s.areaPick !== before.areaPick || s.lightPick !== before.lightPick || s.lights !== before.lights || s.grid !== before.grid
      || s.role !== before.role || s.map !== before.map) paint();
  });
  paint();
}
