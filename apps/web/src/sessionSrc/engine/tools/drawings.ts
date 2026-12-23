// drawings.ts — shows what's drawn on the map: what those who run the table drew lies under the fog, what players drew over it.
import { aimsOf, awaits, isArea, runsTable, type AreaKind, type Drawing, type Point } from "@criticaltable/shared";
import { mayEdit, table } from "../../store/tableStore";
import { enterArea, insideArea } from "../../store/actions";
import { onView, zoom } from "../camera";
import { cellOf, centerOf } from "../cells";
import { effectLook } from "../../../shared/effectLook";
import { handPath, shapeOf } from "./shapes";

const SVG = "http://www.w3.org/2000/svg";
const HANDLE = 8;                  // pixels: half of what an area is resized by, at any zoom
const REACH = 22;                  // half of what a finger takes hold of it by
const EASY = 16;                   // table pixels: a thin line is this wide for the eraser

export function svg<K extends keyof SVGElementTagNameMap>(tag: K, attributes: Record<string, string | number> = {}, ...children: Node[]): SVGElementTagNameMap[K] {
  const e = document.createElementNS(SVG, tag);
  for (const [k, v] of Object.entries(attributes)) e.setAttribute(k, String(v));
  e.append(...children);
  return e;
}

let under: SVGSVGElement, over: SVGSVGElement, handles: SVGSVGElement;

type Shown = Pick<Drawing, "kind" | "points" | "angle" | "color" | "width" | "token" | "effects">;

/** Its points on the table; null when the token it follows isn't there (for this person). */
export function placed({ points, token }: Pick<Drawing, "points" | "token">): Point[] | null {
  if (!token) return points;
  const { grid, tokens } = table.getState(), t = tokens[token];
  if (!t) return null;
  const c = centerOf(grid, t, t);
  return points.map(p => ({ x: c.x + p.x, y: c.y + p.y }));
}

type ShownArea = Shown & { kind: AreaKind };
const areaShape = (d: ShownArea, points: Point[]) => {
  const { grid, tokens } = table.getState();
  return shapeOf(grid, { kind: d.kind, points, angle: d.angle, more: d.token ? tokens[d.token]!.size / 2 : 0 });
};
/** Where an area is resized from: its far end. */
export function handleOf(d: Shown): Point | null {
  const points = isArea(d.kind) ? placed(d) : null;
  return points && areaShape(d as ShownArea, points).at;
}

/** How it looks; also while it's being drawn. */
export function drawn(d: Shown): SVGElement[] {
  const { grid } = table.getState(), points = placed(d);
  if (!points) return [];
  if (d.kind === "free") {
    const path = handPath(points), width = d.width ?? 4;
    return [svg("path", { d: path, class: "by-hand", stroke: d.color, "stroke-width": width }), svg("path", { d: path, class: "easy", "stroke-width": Math.max(width, EASY) })];
  }
  const s = areaShape({ ...d, kind: d.kind }, points), size = Math.max(12, Math.min(40, cellOf(grid).h * 0.26));
  const label = svg("text", { x: s.at.x, y: s.at.y, "font-size": size, dy: "0.35em", dx: "0.4em" });
  label.textContent = s.label;
  return [
    svg("path", { d: s.outline, class: s.cells ? "area-outline" : "area-outline full", stroke: d.color, fill: d.color }),
    ...(s.cells ? [svg("path", { d: s.cells, class: "area-cells", fill: d.color, stroke: d.color })] : []), label,
    ...held(d.effects ?? [], points[0]!, size),
  ];
}

/** The effects a kept area holds, as a token shows them: a ring with its symbol, picture or first letter, in a row over where it starts. */
function held(names: string[], at: Point, size: number): SVGElement[] {
  const r = size * 0.8, gap = r * 2.3, left = at.x - ((names.length - 1) * gap) / 2;
  return names.map((name, i) => {
    const look = effectLook(name, table.getState().system.effects), x = left + i * gap, y = at.y - r * 1.6, title = svg("title");
    title.textContent = name;
    const inside = look.icon
      ? svg("image", { href: look.icon, x: x - r * 0.8, y: y - r * 0.8, width: r * 1.6, height: r * 1.6 })
      : Object.assign(svg("text", { x, y, "font-size": r * 1.2, dy: "0.35em", "text-anchor": "middle", style: `fill: ${look.color}` }), { textContent: look.letter });
    return svg("g", { class: "area-effect" }, title, svg("circle", { cx: x, cy: y, r, stroke: look.color }), inside);
  });
}

function show() {
  if (selected && !table.getState().drawings.some(d => d.id === selected)) selected = null;
  const of = (which: boolean) => table.getState().drawings.filter(d => !!d.under === which).map(d => {
    const title = svg("title");
    title.textContent = d.who;
    return svg("g", { "data-drawing": d.id, class: ["drawing", d.secret && "secret", d.id === selected && "selected"].filter(Boolean).join(" ") }, title, ...drawn(d));
  });
  under.replaceChildren(...of(true));
  over.replaceChildren(...of(false));
  showHandle();
}

// ------------------------------------------------------------------ which one is selected (only on this screen)
let selected: string | null = null;
export const selectedDrawing = () => selected;
export function selectDrawing(id: string | null) {
  selected = id;
  document.querySelectorAll<SVGElement>(".drawings .drawing").forEach(g => g.classList.toggle("selected", g.dataset.drawing === id));
  showHandle();
}
const sizeHandle = () => { for (const c of handles.children) c.setAttribute("r", String((c.classList.contains("area-reach") ? REACH : HANDLE) / zoom())); };
/** The handle of the selected area; `as`: how it is for now, while it's dragged. */
export function showHandle(as?: Shown) {
  const d = as ?? table.getState().drawings.find(x => x.id === selected), at = d && handleOf(d);
  if (!at) return handles.replaceChildren();
  // the same circles for as long as it's there: a finger's moves stop coming once what it touched is gone
  if (!handles.firstChild) handles.append(svg("circle", { class: "area-reach" }), svg("circle", { class: "area-handle" }));
  for (const c of handles.children) { c.setAttribute("cx", String(at.x)); c.setAttribute("cy", String(at.y)); }
  sizeHandle();
}

/** The topmost one at a point of the table, of those that `may`: inside an area, or on a line. */
export function drawingOver(p: Point, may: (d: Drawing) => boolean): Drawing | null {
  const at = new DOMPoint(p.x, p.y);
  for (const g of [...document.querySelectorAll<SVGElement>("#drawUnder > g, #drawOver > g")].reverse()) {
    const d = table.getState().drawings.find(x => x.id === g.dataset.drawing), path = g.querySelector<SVGPathElement>(".area-outline, .easy");
    if (d && path && may(d) && (isArea(d.kind) ? path.isPointInFill(at) : path.isPointInStroke(at))) return d;
  }
  return null;
}

/** The tokens whose middle is inside an area. */
export function tokensIn(id: string): string[] {
  const path = document.querySelector<SVGPathElement>(`[data-drawing="${CSS.escape(id)}"] .area-outline`), { tokens, grid } = table.getState();
  if (!path) return [];
  return Object.values(tokens).filter(t => { const c = centerOf(grid, t, t); return path.isPointInFill(new DOMPoint(c.x, c.y)); }).map(t => t.id);
}

/** The drawing at a point of the window (only while erasing: otherwise the mouse goes through them). */
export const drawingAt = (x: number, y: number): string | null =>
  document.elementFromPoint(x, y)?.closest<SVGElement>("[data-drawing]")?.dataset.drawing ?? null;

export function setupDrawings() {
  under = svg("svg", { id: "drawUnder", class: "drawings" });
  over = svg("svg", { id: "drawOver", class: "drawings" });
  document.getElementById("gridCanvas")!.after(under, over);
  handles = svg("svg", { id: "drawHandles", class: "drawings" });
  document.getElementById("tabletop")!.append(handles);
  onView(sizeHandle);
  table.subscribe((s, before) => {
    if (s.drawings !== before.drawings || s.grid !== before.grid || s.system.effects !== before.system.effects) return show();
    if (s.tokens === before.tokens) return;
    // only what follows a token that moved
    for (const d of s.drawings) {
      if (!d.token || s.tokens[d.token] === before.tokens[d.token]) continue;
      const g = document.querySelector<SVGGElement>(`.drawings [data-drawing="${d.id}"]`);
      if (g) g.replaceChildren(g.firstElementChild!, ...drawn(d));
      if (d.id === selected) showHandle();
    }
  });
  // a kept area's roll waits for tokens out of it: once one is in, its owner (or the token's) tells the server, which reaches it
  const told = new Set<string>();
  table.subscribe((s, before) => {
    if (s.drawings === before.drawings && s.tokens === before.tokens) return;
    for (const d of s.drawings) {
      const aims = aimsOf(d);
      if (!aims.length) continue;
      // (told once for each roll waiting for it)
      const keyOf = (id: string) => `${d.id}:${id}:${aims.filter(a => awaits(a, id)).map(a => a.msg)}`;
      const inside = (aims.some(a => a.but) ? Object.keys(s.tokens).filter(id => aims.some(a => awaits(a, id))) : [...new Set(aims.flatMap(a => a.wait))]).filter(id => s.tokens[id] && !told.has(keyOf(id)) && (d.owner === s.myKey || mayEdit(s.tokens[id]!)));
      if (!inside.length) continue;
      const now = new Set(tokensIn(d.id));
      for (const id of inside.filter(x => now.has(x))) {
        const key = keyOf(id);
        told.add(key);
        enterArea(d.id, id).catch(() => told.delete(key));
      }
    }
  });
  // a kept area whose effects work only inside it: its owner's (or a master's) browser tells the server who is in it now
  const sent = new Map<string, string>();
  table.subscribe((s, before) => {
    if (s.drawings === before.drawings && s.tokens === before.tokens) return;
    for (const d of s.drawings) {
      if (!d.inside || (d.owner !== s.myKey && !runsTable(s.role))) continue;
      const now = tokensIn(d.id).sort(), key = now.join(",");
      if (key === [...d.inside].sort().join(",") || sent.get(d.id) === key) continue;
      sent.set(d.id, key);
      insideArea(d.id, now).catch(() => sent.delete(d.id));
    }
  });
  show();
}
