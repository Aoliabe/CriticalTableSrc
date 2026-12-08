// pings.ts — someone points at a place: rings there, for a moment; or at the edge of the window, when it's out of sight.
import type { Pinged, Point } from "@criticaltable/shared";
import { socket } from "../../network/sockets";
import { table } from "../../store/tableStore";
import { lookAt, onView, screenPoint, zoom } from "../camera";
import { cellOutline } from "../cells";
import { tokenLayer } from "../tokens/layer";
import { t } from "../../../i18n/i18n";

const STAYS_MS = 3000;
const SPOT_MS = 4500;               // the master's lit cell
const EDGE = 34;                   // pixels from the edge
const SVG = "http://www.w3.org/2000/svg";

/** The master's ping: its cell lit, like a block, for a while. */
function lightCell(at: Point, color: string) {
  const svg = document.createElementNS(SVG, "svg"), cell = document.createElementNS(SVG, "polygon");
  svg.classList.add("ping-spot");
  svg.style.setProperty("--ping", color);
  cell.setAttribute("points", cellOutline(table.getState().grid, at).map(p => `${p.x},${p.y}`).join(" "));
  svg.append(cell);
  tokenLayer().append(svg);
  setTimeout(() => svg.remove(), SPOT_MS);
}

/** Someone's ping (`mine`: one's own, whose camera stays where it is). */
export function showPing({ at, who, color, look }: Pinged, mine = false) {
  if (look) { lightCell(at, color); if (!mine) lookAt(at); }
  const e = document.createElement("div");
  e.className = "ping";
  e.style.cssText = `left:${at.x}px;top:${at.y}px;transform:scale(${1 / zoom()})`;
  e.style.setProperty("--ping", color);
  e.append(...["", "", "ping-dot"].map(c => Object.assign(document.createElement("i"), { className: c })), Object.assign(document.createElement("span"), { textContent: who }));
  tokenLayer().append(e);

  const edge = document.createElement("button");
  edge.type = "button";
  edge.className = "ping-edge";
  edge.style.setProperty("--ping", color);
  edge.setAttribute("aria-label", who ? t("table.lookWherePoints", { who }) : t("table.lookThere"));
  edge.append(document.createElement("i"));
  edge.addEventListener("click", () => lookAt(at));
  document.body.append(edge);
  const place = () => {
    const p = screenPoint(at), x = Math.min(innerWidth - EDGE, Math.max(EDGE, p.x)), y = Math.min(innerHeight - EDGE, Math.max(EDGE, p.y));
    edge.hidden = p.x >= 0 && p.y >= 0 && p.x <= innerWidth && p.y <= innerHeight;
    edge.style.left = `${x}px`;
    edge.style.top = `${y}px`;
    edge.style.transform = `translate(-50%, -50%) rotate(${Math.atan2(p.y - y, p.x - x)}rad)`;
    e.style.transform = `scale(${1 / zoom()})`;
  };
  place();
  const stop = onView(place);
  setTimeout(() => { stop(); e.remove(); edge.remove(); }, STAYS_MS);
}

export function setupPings() {
  socket.on("tool:pinged", p => showPing(p));
}
