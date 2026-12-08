// drawRuler.ts — a path drawn on the table, with its total next to the last point. One ruler per key.
import type { Point } from "@criticaltable/shared";
import { table } from "../../store/tableStore";
import { zoom } from "../camera";
import { tokenLayer } from "../tokens/layer";
import { measure } from "./measure";

/** The key of your own ruler; other people's go by their token. */
export const MINE = "me";

const SVG = "http://www.w3.org/2000/svg";
type Ruler = { svg: SVGSVGElement; line: SVGPolylineElement; dots: SVGGElement; label: HTMLDivElement };
const rulers = new Map<string, Ruler>();

function rulerFor(key: string): Ruler {
  let r = rulers.get(key);
  if (r) return r;
  const svg = document.createElementNS(SVG, "svg");
  svg.classList.add("ruler");
  const line = document.createElementNS(SVG, "polyline");
  const dots = document.createElementNS(SVG, "g");
  svg.append(line, dots);
  const label = document.createElement("div");
  label.className = "ruler-label";
  label.setAttribute("role", "status");
  tokenLayer().append(svg, label);
  svg.classList.toggle("ruler-other", key !== MINE);
  label.classList.toggle("ruler-other", key !== MINE);
  r = { svg, line, dots, label };
  rulers.set(key, r);
  return r;
}

function el(tag: "strong" | "span", text: string) {
  const e = document.createElement(tag);
  e.textContent = text;
  return e;
}

/**
 * Draws a path. `clearance` (table pixels) pushes the label past the token so it doesn't cover it; `who` labels other
 * people's, in their color. Lines and label keep their size at any zoom.
 */
export function drawRuler(key: string, points: Point[], clearance: number, who = "", color = "") {
  if (points.length < 2) return clearRuler(key);
  const { svg, line, dots, label } = rulerFor(key);
  const scale = 1 / zoom(), m = measure(table.getState().grid, points);
  svg.style.display = label.style.display = "";
  for (const e of [svg, label]) { e.classList.toggle("tinted", !!color); e.style.setProperty("--ruler", color); }
  line.setAttribute("points", points.map(p => `${p.x},${p.y}`).join(" "));
  line.style.strokeWidth = `${3 * scale}px`;
  dots.replaceChildren(...points.slice(0, -1).map((p, i) => {
    const c = document.createElementNS(SVG, "circle");
    c.setAttribute("cx", String(p.x));
    c.setAttribute("cy", String(p.y));
    c.setAttribute("r", String((i === 0 ? 6 : 5) * scale));
    c.classList.add(i === 0 ? "ruler-start" : "ruler-turn");
    return c;
  }));

  label.replaceChildren(el("strong", m.text), el("span", who ? `${m.detail} · ${who}` : m.detail));
  const end = points[points.length - 1]!;
  const beside = (left: number, origin: string, shift: string) => {
    label.style.left = `${left}px`;
    label.style.transformOrigin = origin;
    label.style.transform = `translate(${shift}, -50%) scale(${scale})`;
  };
  label.style.top = `${end.y}px`;
  beside(end.x + clearance, "0 50%", "8px");
  // no room on the right of the screen: put it on the token's left side instead
  if (label.getBoundingClientRect().right > innerWidth - 8) beside(end.x - clearance, "100% 50%", "calc(-100% - 8px)");
}

export function clearRuler(key: string) {
  const r = rulers.get(key);
  if (r) r.svg.style.display = r.label.style.display = "none";
}
