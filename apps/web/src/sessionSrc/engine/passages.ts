// passages.ts — where players come into the scene (green) and where they go out of it (red), over the table, for those who
// run it. Each exit has, at its top right, the scene it leads to and, once chosen, a button to send the players there.
import { runsTable, type Area, type Exit } from "@criticaltable/shared";
import { toast } from "../../shared/notice";
import { setExits } from "../store/actions";
import { askToShow, table } from "../store/tableStore";
import { onView, zoom } from "./camera";
import { t as tr } from "../../i18n/i18n";

let layer: HTMLDivElement;
const fail = (err: unknown) => toast((err as Error).message || tr("scene.couldNotSave"), "err");

/** Where an exit leads. */
export function leadTo(id: string, to: string | null) {
  setExits(table.getState().exits.map(e => (e.id === id ? { ...e, to } : e))).catch(fail);
}

function box(a: Area, kind: "way-in" | "way-out") {
  const el = document.createElement("div");
  el.className = `passage ${kind}`;
  Object.assign(el.style, { left: `${a.x}px`, top: `${a.y}px`, width: `${a.w}px`, height: `${a.h}px` });
  return el;
}

/** An exit's drop-down and button, always as big on the screen however near the table is. */
function head(e: Exit) {
  const s = table.getState(), el = document.createElement("div"), pick = document.createElement("select");
  el.className = "passage-head";
  for (const type of ["mousedown", "pointerdown", "dblclick"]) el.addEventListener(type, ev => ev.stopPropagation());      // not the table's
  pick.className = "select-dropdown";
  pick.title = tr("scene.leadsTo");
  pick.setAttribute("aria-label", tr("scene.leadsTo"));
  pick.append(new Option(tr("scene.chooseScene"), ""), ...s.maps.filter(m => m.id !== s.mapId).map(m => new Option(m.name, m.id)));
  pick.value = e.to ?? "";
  pick.addEventListener("change", () => { pick.blur(); leadTo(e.id, pick.value || null); });
  el.append(pick);
  if (e.to && s.mapId === s.activeMap) {
    const go = document.createElement("button");
    go.type = "button";
    go.className = "gold-button btn-compact";
    go.textContent = tr("scene.sendPlayers");
    go.addEventListener("click", () => askToShow(e.to));
    el.append(go);
  }
  return el;
}

function paint() {
  const s = table.getState();
  layer.replaceChildren();
  if (!runsTable(s.role) || s.fogPreview) return;                  // or seen as the players do
  if (s.entrance) layer.append(box(s.entrance, "way-in"));
  for (const e of s.exits) {
    const el = box(e, "way-out");
    el.append(head(e));
    layer.append(el);
  }
}

export function setupPassages() {
  layer = document.createElement("div");
  layer.id = "passages";
  document.getElementById("tabletop")!.append(layer);
  const sized = () => layer.style.setProperty("--px", String(1 / zoom()));
  onView(sized);
  table.subscribe((s, before) => {
    if (s.entrance !== before.entrance || s.exits !== before.exits || s.maps !== before.maps || s.mapId !== before.mapId || s.activeMap !== before.activeMap || s.role !== before.role || s.fogPreview !== before.fogPreview) paint();
  });
  sized();
  paint();
}
