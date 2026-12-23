// tools.ts — the tools of the Adventure panel, with the mouse: the ruler, pings, areas, the pencil, moving and the eraser. The left button
// uses them; the others, and the wheel, move and zoom the table as always. Alt: not on the grid. Ctrl+Z takes back what one drew
// last, Escape stops. Without a tool, holding the left button on the empty table is a ping, and what one may move is clicked to select
// it, dragged, resized by an area's handle, and deleted with Delete.
import { LIMITS, canDraw, canErase, isArea, runsTable, type AreaKind, type Drawing, type NewDrawing, type Point, type Token } from "@criticaltable/shared";
import { toast } from "../../../shared/notice";
import { socket } from "../../network/sockets";
import { addDrawing, moveDrawing, removeDrawing, undoDrawing } from "../../store/actions";
import { closeCard, myColor, pickTool, table } from "../../store/tableStore";
import { onView, tablePoint, zoom } from "../camera";
import { between, cellCenter, cellOf, centerOf } from "../cells";
import { farIn } from "../ruler/measure";
import { MINE, clearRuler, drawRuler } from "../ruler/drawRuler";
import { onSelect, select } from "../tokens/selection";
import { drawingAt, drawingOver, drawn, handleOf, placed, selectDrawing, selectedDrawing, setupDrawings, showHandle, svg } from "./drawings";
import { setupPings, showPing } from "./pings";
import { areaEnd, areaStart, thin } from "./shapes";

const HOLD_MS = 550;               // the left button, on the empty table: a ping
const STILL = 5;                   // pixels: moving more isn't holding
const SHARE_MS = 80;
const TOTAL_MS = 2500;             // a ruler stays this long
const FORGET_MS = 6000;            // someone else's, if its end never arrives
const LEAST = 0.3;                 // cells: less than this isn't an area

const get = table.getState;
const tool = () => get().tool;
const grid = () => get().grid;
const secret = () => runsTable(get().role) && get().toolSecret;
const fail = (err: unknown) => toast((err as Error).message, "err");

let overlay: SVGSVGElement;
/** What's being done with the left button down. */
type Doing =
  | { tool: "ruler"; corners: Point[] }
  | { tool: "area"; from: Point; to: Point | null; token: Token | null; by?: Point }
  | { tool: "move"; drawing: Drawing; points: Point[]; from: Point; by: Point; moved: boolean }
  | { tool: "resize"; drawing: Drawing & { kind: AreaKind }; from: Point; at: Point; points: Point[]; moved: boolean }
  | { tool: "draw"; points: Point[] }
  | { tool: "erase" };
let doing: Doing | null = null;
let last: { x: number; y: number; alt: boolean } = { x: 0, y: 0, alt: false };
const here = () => tablePoint(last.x, last.y);

// ------------------------------------------------------------------ the ruler
let fading = 0, waiting = 0, sent = 0, shared = false;

function share(points: Point[]) {
  clearTimeout(waiting);
  const send = () => { sent = performance.now(); shared = points.length > 0; socket.emit("tool:ruler", { points, color: myColor(), secret: secret() }); };
  const wait = points.length ? SHARE_MS - (performance.now() - sent) : 0;
  if (wait <= 0) send(); else waiting = window.setTimeout(send, wait);
}
function measureTo(corners: Point[]) {
  clearTimeout(fading);
  const end = cellCenter(grid(), here()), before = corners[corners.length - 1]!, path = end.x === before.x && end.y === before.y && corners.length > 1 ? corners : [...corners, end];
  drawRuler(MINE, path, 0);
  share(path);
}
function dropRuler() {
  clearTimeout(fading);
  clearRuler(MINE);
  if (shared) share([]);
}
function addCorner() {
  if (doing?.tool !== "ruler") return;
  const c = cellCenter(grid(), here()), before = doing.corners[doing.corners.length - 1]!;
  if (c.x !== before.x || c.y !== before.y) doing.corners.push(c);
  measureTo(doing.corners);
}

// ------------------------------------------------------------------ areas, and the pencil
function being(): NewDrawing | null {
  const { areaKind, coneAngle, drawWidth } = get(), more = secret() ? { secret: true } : {};
  if (doing?.tool === "area" && doing.to)
    return { kind: areaKind, points: doing.token ? offsets([doing.from, doing.to], doing.from) : [doing.from, doing.to], ...(doing.token ? { token: doing.token.id } : {}), color: myColor(), ...(areaKind === "cone" ? { angle: coneAngle } : {}), ...more };
  if (doing?.tool === "draw" && doing.points.length > 1) return { kind: "free", points: thin(doing.points, 2 / zoom(), LIMITS.drawingPoints), color: myColor(), width: drawWidth, ...more };
  return null;
}
const offsets = (points: Point[], c: Point) => points.map(p => ({ x: p.x - c.x, y: p.y - c.y }));
function preview() {
  const held = doing?.tool === "move" ? { ...doing.drawing, ...still(doing) } : doing?.tool === "resize" ? { ...doing.drawing, points: doing.points } : null, d = held ?? being();
  if (held) showHandle(held);
  overlay.replaceChildren(...(d ? drawn(d) : []));
  overlay.classList.toggle("on-token", !!(doing?.tool === "move" && landsOn(doing)));
}

// ------------------------------------------------------------------ on a token
/** The one at a point of the table, if areas follow. */
function tokenAt(p: Point): Token | null {
  const { tokens, grid: g, areaFollows } = get(), { w, h } = cellOf(g);
  return areaFollows ? Object.values(tokens).filter(t => p.x >= t.x && p.y >= t.y && p.x <= t.x + t.size * w && p.y <= t.y + t.size * h).pop() ?? null : null;
}
const middleOf = (t: Token) => centerOf(grid(), t, t);

// ------------------------------------------------------------------ moving
type Moving = Extract<Doing, { tool: "move" }>;
const shifted = ({ points, by }: Moving) => points.map(p => ({ x: p.x + by.x, y: p.y + by.y }));
const landsOn = (m: Moving) => (isArea(m.drawing.kind) ? tokenAt(here()) : null);
/** Where it's now; what follows a token still does, as far from it as it's taken. */
function still(m: Moving): Pick<Drawing, "points" | "token"> {
  const t = m.drawing.token ? get().tokens[m.drawing.token] : undefined;
  return t ? { points: offsets(shifted(m), middleOf(t)), token: t.id } : { points: shifted(m), token: undefined };
}
function drag(m: Moving) {
  const p = here(), [a] = m.points, to = { x: a!.x + p.x - m.from.x, y: a!.y + p.y - m.from.y };
  const at = isArea(m.drawing.kind) ? areaStart(grid(), to, last.alt) : to;
  m.moved ||= Math.hypot(p.x - m.from.x, p.y - m.from.y) * zoom() > STILL;
  m.by = m.moved ? { x: at.x - a!.x, y: at.y - a!.y } : { x: 0, y: 0 };
}
/** Takes hold of one: it's selected, and goes with the mouse. */
function grab(d: Drawing): boolean {
  const points = placed(d);
  if (!points) return false;
  selectDrawing(d.id);
  doing = { tool: "move", drawing: d, points, from: here(), by: { x: 0, y: 0 }, moved: false };
  return true;
}
function drop(m: Moving) {
  if (!m.moved) return;
  const t = landsOn(m), now = t ? { points: offsets(m.points, m.points[0]!), token: t.id } : still(m);
  leave(m.drawing, now.points, now.token ?? null);
}

// ------------------------------------------------------------------ resizing
/** Where an area reaches, pulled to a point; null when that's too little. */
function reach(d: { kind: AreaKind; angle?: Drawing["angle"] }, token: Token | null | undefined, from: Point, p: Point): Point | null {
  const g = grid(), by = between(g, from, p), far = farIn(g, by.x, by.y);
  const inside = token && d.kind === "circle" ? token.size / 2 : 0, k = far > inside ? 1 - inside / far : 0;      // measured from its edge
  const to = { x: from.x + (p.x - from.x) * (k || 0.01), y: from.y + (p.y - from.y) * (k || 0.01) };
  return far < LEAST + inside ? null : areaEnd(g, d, from, to, last.alt);
}
type Resizing = Extract<Doing, { tool: "resize" }>;
function resize(m: Resizing) {
  const p = here(), d = m.drawing, t = d.token ? get().tokens[d.token] : undefined, start = placed(d)?.[0];
  m.moved ||= Math.hypot(p.x - m.from.x, p.y - m.from.y) * zoom() > STILL;
  const to = m.moved && start && reach(d, t, start, { x: m.at.x + p.x - m.from.x, y: m.at.y + p.y - m.from.y });
  if (to) m.points = t ? offsets([start, to], middleOf(t)) : [start, to];
}
/** Takes hold of the selected area's handle. */
function grabHandle(e: MouseEvent): boolean {
  if (e.button !== 0 || get().fogTool || !(e.target as Element).closest(".area-handle, .area-reach")) return false;
  const d = get().drawings.find(x => x.id === selectedDrawing()), at = d && mine(d) ? handleOf(d) : null;
  if (!d || !at || !isArea(d.kind)) return false;
  look(e);
  e.preventDefault();
  e.stopImmediatePropagation();
  (document.activeElement as HTMLElement | null)?.blur();
  doing = { tool: "resize", drawing: { ...d, kind: d.kind }, from: here(), at, points: d.points, moved: false };
  return true;
}
/** It stays as it was left until it's so on the map. */
function leave(d: Drawing, points: Point[], token: string | null) {
  const ghost = svg("g", {}, ...drawn({ ...d, points, token: token ?? undefined }));
  overlay.append(ghost);
  moveDrawing(d.id, points, token).catch(fail).finally(() => { ghost.remove(); if (!doing) showHandle(); });
}
/** Faint where it was, while it's on its way. */
const faint = (id: string | null) => document.querySelectorAll(".drawings .drawing").forEach(g => g.classList.toggle("leaving", (g as SVGElement).dataset.drawing === id));
/** It stays as it is until it's on the map. */
function put(d: NewDrawing) {
  const ghost = svg("g", {}, ...drawn(d));
  overlay.append(ghost);
  addDrawing(d).catch(fail).finally(() => ghost.remove());
}

// ------------------------------------------------------------------ the eraser
const gone = new Set<string>();
const mine = (d: Drawing) => canErase(get().role, get().myKey, d);
function eraseHere() {
  const id = drawingAt(last.x, last.y), d = get().drawings.find(x => x.id === id);
  if (d && mine(d)) erase(d);
}
function erase(d: Drawing) {
  if (gone.has(d.id)) return;
  gone.add(d.id);
  removeDrawing(d.id).catch(fail).finally(() => gone.delete(d.id));
}

// ------------------------------------------------------------------ pings
/** A ping; the master's (`look`, from the master ping tool or Shift) lights its cell and turns everyone's camera to it. */
function ping(at: Point, look: boolean) {
  const all = look && runsTable(get().role), spot = all ? cellCenter(grid(), at) : at;
  showPing({ at: spot, who: "", color: myColor(), ...(all ? { look: true } : {}) }, true);
  socket.emit("tool:ping", { at: spot, color: myColor(), ...(all ? { look: true } : {}) });
}
function holdToPing(e: MouseEvent) {
  if (e.button !== 0 || tool() || get().fogTool || !canDraw(get().role)) return;
  const stop = () => { clearTimeout(timer); document.removeEventListener("mousemove", move); document.removeEventListener("mouseup", stop); };
  const move = (m: MouseEvent) => { if (Math.hypot(m.clientX - e.clientX, m.clientY - e.clientY) > STILL) stop(); };
  const timer = setTimeout(() => { stop(); ping(tablePoint(e.clientX, e.clientY), e.shiftKey); }, HOLD_MS);
  document.addEventListener("mousemove", move);
  document.addEventListener("mouseup", stop);
}

// ------------------------------------------------------------------ the mouse
const look = (e: MouseEvent) => { last = { x: e.clientX, y: e.clientY, alt: e.altKey }; };

function down(e: MouseEvent) {
  if (grabHandle(e)) return;
  const t = tool();
  if (!t) return grabHere(e);
  const stop = () => { e.preventDefault(); e.stopImmediatePropagation(); };
  look(e);
  if (e.button === 2 && doing?.tool === "ruler") { stop(); return addCorner(); }
  if (e.button !== 0) return;
  stop();                                                        // the table stays where it is
  (document.activeElement as HTMLElement | null)?.blur();
  if (t === "ping" || t === "spot") return ping(here(), t === "spot" || e.shiftKey);
  if (t === "ruler") { doing = { tool: t, corners: [cellCenter(grid(), here())] }; measureTo(doing.corners); }
  else if (t === "area") {
    // "follow me" on a roll: the area is the roller's, wherever it's started; then it grows as far as it's dragged
    const on = tokenAt(here()), { followToken, tokens } = get(), mine = followToken ? tokens[followToken] : undefined, token = mine ?? on;
    const from = token ? middleOf(token) : areaStart(grid(), here(), e.altKey);
    doing = { tool: t, from, to: null, token, ...(mine && mine !== on ? { by: { x: here().x - from.x, y: here().y - from.y } } : {}) };
  }
  else if (t === "move") {
    const d = drawingOver(here(), mine);
    if (d && grab(d)) faint(d.id); else selectDrawing(null);
  }
  else if (t === "draw") doing = { tool: t, points: [here()] };
  else { doing = { tool: t }; eraseHere(); }
}

/** Tokens, being above them, come first. */
const free = (e: MouseEvent) => !tool() && !get().fogTool && !(e.target as Element).closest(".token");
function grabHere(e: MouseEvent) {
  if (e.button !== 0 || !free(e)) return;
  look(e);
  const d = drawingOver(here(), mine);
  if (!d || !grab(d)) return selectDrawing(null);
  e.preventDefault();
  e.stopImmediatePropagation();                                  // the table stays where it is
  (document.activeElement as HTMLElement | null)?.blur();
  select(null);
  closeCard();
  holdToPing(e);
}

function move(e: MouseEvent) {
  if (!doing) return;
  look(e);
  if (doing.tool === "ruler") measureTo(doing.corners);
  else if (doing.tool === "erase") eraseHere();
  else if (doing.tool === "move") { drag(doing); if (doing.moved) { faint(doing.drawing.id); preview(); } }
  else if (doing.tool === "resize") { resize(doing); if (doing.moved) { faint(doing.drawing.id); preview(); } }
  else if (doing.tool === "draw") { doing.points.push(here()); preview(); }
  else {
    const { areaKind: kind, coneAngle: angle } = get();
    const p = here(), by = doing.by, inside = by && doing.token ? (doing.token.size * cellOf(grid()).w) / 2 : 0, far = by ? Math.hypot(p.x - doing.from.x - by.x, p.y - doing.from.y - by.y) : 0;
    // dragged from off the token: the way and length of the drag, from its edge
    const to = by && far ? { x: doing.from.x + (p.x - doing.from.x - by.x) * (1 + inside / far), y: doing.from.y + (p.y - doing.from.y - by.y) * (1 + inside / far) } : p;
    doing.to = reach({ kind, angle }, doing.token, doing.from, to);
    preview();
  }
}

function up(e: MouseEvent) {
  if (!doing || e.button !== 0) return;
  look(e);
  const d = being(), was = doing;
  doing = null;
  if (was.tool === "move") { faint(null); drop(was); }
  if (was.tool === "resize") { faint(null); if (was.moved) leave(was.drawing, was.points, was.drawing.token ?? null); }
  if (was.tool === "ruler") { clearTimeout(fading); fading = window.setTimeout(dropRuler, TOTAL_MS); }
  preview();
  if (d) put(d);
}

/** Drops what isn't finished. */
function forget() {
  const was = doing;
  doing = null;
  if (was?.tool === "move" || was?.tool === "resize") { faint(null); showHandle(); }
  if (was?.tool === "ruler" || shared) dropRuler();
  preview();
}

function onKey(e: KeyboardEvent) {
  const chosen = selectedDrawing();
  if (!(tool() || chosen) || document.querySelector(".modal-open")) return;
  const a = document.activeElement as HTMLElement | null;
  if (a && (a.isContentEditable || /^(TEXTAREA|SELECT)$/.test(a.tagName) || (a.tagName === "INPUT" && !/^(range|color|checkbox)$/.test((a as HTMLInputElement).type)))) return;
  const done = () => { e.preventDefault(); e.stopImmediatePropagation(); };
  if (chosen && (e.key === "Delete" || e.key === "Backspace")) {
    const d = get().drawings.find(x => x.id === chosen);
    done();
    if (doing) forget();
    if (d && mine(d)) erase(d);
  }
  else if (!tool()) { if (e.key === "Escape") { if (doing) forget(); selectDrawing(null); } }
  else if (e.key === "Escape") { done(); if (doing) forget(); else pickTool(null); }
  else if (e.key === " " && doing?.tool === "ruler") { done(); addCorner(); }
  else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z" && tool() !== "ruler" && tool() !== "ping" && tool() !== "spot") {
    done();
    if (doing) forget(); else undoDrawing().catch(fail);
  }
}

// ------------------------------------------------------------------ other people's rulers
const forgetting = new Map<string, number>();
function dropOther(key: string) {
  clearTimeout(forgetting.get(key));
  forgetting.delete(key);
  clearRuler(`tool:${key}`);
}

export function setupTools() {
  setupDrawings();
  setupPings();
  overlay = svg("svg", { id: "toolOverlay", class: "drawings" });
  document.getElementById("tabletop")!.append(overlay);

  const viewport = document.getElementById("viewport")!;
  viewport.addEventListener("mousedown", down, true);
  viewport.addEventListener("mousedown", holdToPing);
  viewport.addEventListener("mousemove", e => { if (!e.buttons) viewport.classList.toggle("on-drawing", free(e) && !!drawingOver(tablePoint(e.clientX, e.clientY), mine)); });
  onSelect(now => { if (now) selectDrawing(null); });
  viewport.addEventListener("contextmenu", e => { if (tool()) e.preventDefault(); });
  document.addEventListener("mousemove", move);
  document.addEventListener("mouseup", up);
  document.addEventListener("table:forget", () => { if (doing) forget(); });
  document.addEventListener("keydown", onKey, true);
  onView(() => { if (doing) preview(); });

  socket.on("tool:ruled", ({ key, points, who, color }) => {
    dropOther(key);
    if (points.length < 2) return;
    drawRuler(`tool:${key}`, points, 0, who, color);
    forgetting.set(key, window.setTimeout(() => dropOther(key), FORGET_MS));
  });

  table.subscribe((s, before) => {
    if (s.tool && (!canDraw(s.role) || (s.tool === "spot" && !runsTable(s.role)))) return pickTool(null);
    if (s.tool === before.tool && s.mapId === before.mapId) return;
    forget();
    selectDrawing(null);
    viewport.classList.remove("on-drawing");
    if (s.mapId !== before.mapId) for (const key of [...forgetting.keys()]) dropOther(key);
    document.body.classList.toggle("table-tool", !!s.tool);
    document.body.classList.toggle("tool-move", s.tool === "move");
    document.body.classList.toggle("tool-erase", s.tool === "erase" || s.tool === "move");
  });
}
