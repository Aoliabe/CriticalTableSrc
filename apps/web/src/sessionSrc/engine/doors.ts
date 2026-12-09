// doors.ts — the doors in a scene's walls: a mark at each one's middle, and their pictures along them. A click opens or closes
// it: anyone who runs the table, anywhere; a player, with a token of theirs beside it (they're shown the doors they see, and
// those beside them). A right-click, for those who run the table: lock it, give it a body (a token whose hit points break
// it), or take it away.
import { DOOR_REACH, crosses, doorMiddle, isCovered, roundCell, runsTable, seesHidden, sightStoppedBy, type AssetMeta, type DoorLook, type Point, type Wall } from "@criticaltable/shared";
import { repairSource } from "../files/availability";
import { ensureAsset } from "../files/transfer";
import doorIcon from "../../../assets/doorIcon.png";
import { toast } from "../../shared/notice";
import { socket } from "../network/sockets";
import { addToken, doorAction } from "../store/actions";
import { eraseWalls } from "../store/wallHistory";
import { mayEdit, table } from "../store/tableStore";
import { onView, zoom } from "./camera";
import { cellOf, centerOf } from "./cells";
import { t as tr } from "../../i18n/i18n";

const SVG = "http://www.w3.org/2000/svg";
const MARK_PX = 22;
let overlay: SVGSVGElement, menu: HTMLDivElement | null = null;

const fail = (err: unknown) => toast((err as Error).message || tr("scene.couldNotSave"), "err");
const runs = () => runsTable(table.getState().role);

/** Can this person see some of the door: within one of their eyes' reach, no wall between, not under fog. Those who run the table see all. */
function seen(w: Wall) {
  const s = table.getState();
  if (seesHidden(s.role) && !s.fogPreview) return true;
  const points = [0.2, 0.5, 0.8].map(k => ({ x: w.a.x + (w.b.x - w.a.x) * k, y: w.a.y + (w.b.y - w.a.y) * k })).filter(p => !isCovered(s.fog, p));
  if (!points.length || !s.eyes) return points.length > 0;
  const walls = sightStoppedBy(s.walls).filter(x => x.id !== w.id), { x: cw, y: ch } = roundCell(s.grid);
  return s.eyes.some(e => {
    const t = s.tokens[e.id];
    if (!t) return false;
    const c = centerOf(s.grid, t, t);
    return points.some(p => Math.hypot((p.x - c.x) / cw, (p.y - c.y) / ch) <= e.cells && !crosses(c, p, walls));
  });
}

/** Is a token of mine near enough to use it (as the server reckons it)? */
function beside(w: Wall) {
  const s = table.getState(), { w: cw, h: ch } = cellOf(s.grid), at = doorMiddle(w);
  return Object.values(s.tokens).some(t => mayEdit(t)
    && Math.hypot((t.x + (t.size * cw) / 2 - at.x) / cw, (t.y + (t.size * ch) / 2 - at.y) / ch) <= DOOR_REACH + t.size / 2);
}

function paint() {
  const s = table.getState(), master = runs();
  overlay.replaceChildren();
  for (const w of s.walls) {
    if (!w.door || !(seen(w) || (!master && beside(w)))) continue;
    const at = doorMiddle(w), d = w.door, g = document.createElementNS(SVG, "g");
    g.classList.add("door-mark");
    if (d.open) g.classList.add("open");
    if (d.locked) g.classList.add("locked");
    if (d.broken) g.classList.add("broken");
    g.setAttribute("transform", `translate(${at.x} ${at.y}) scale(${1 / zoom()})`);
    const ring = document.createElementNS(SVG, "circle"), img = document.createElementNS(SVG, "image"), title = document.createElementNS(SVG, "title");
    ring.setAttribute("r", String(MARK_PX / 2));
    Object.entries({ href: doorIcon, x: -MARK_PX * 0.35, y: -MARK_PX * 0.35, width: MARK_PX * 0.7, height: MARK_PX * 0.7 }).forEach(([k, v]) => img.setAttribute(k, String(v)));
    title.textContent = tr(d.broken ? "mapDoor.broken" : d.locked ? "mapDoor.locked" : d.open ? "mapDoor.close" : "mapDoor.open");
    g.append(title, ring, img);
    g.addEventListener("mousedown", e => { e.stopPropagation(); if (e.button === 0) e.preventDefault(); });
    g.addEventListener("click", e => { e.stopPropagation(); toggle(w.id); });
    g.addEventListener("contextmenu", e => { e.preventDefault(); e.stopPropagation(); if (runs()) openMenu(w.id, e.clientX, e.clientY); });
    overlay.append(g);
  }
}

// ------------------------------------------------------------------ their pictures
// Laid along the wall, as long as it, under the fog and the black beyond sight (which hide them as they hide the maps).
// Open with no picture of its own: nothing (smashed, a secret wall slid away, a gate raised).
type Look = { media: HTMLImageElement | HTMLVideoElement; key: string; size: { w: number; h: number } | null };
const looks = new Map<string, Look>(), urls = new Map<string, Promise<string>>();
let pictures: HTMLDivElement;

const urlOf = (asset: AssetMeta) => {
  let u = urls.get(asset.assetId);
  if (!u) {
    u = ensureAsset(asset).then(f => { void repairSource(asset, asset.by === table.getState().myKey); return URL.createObjectURL(f); });
    u.catch(() => urls.delete(asset.assetId));
    urls.set(asset.assetId, u);
  }
  return u;
};

function lookOf(w: Wall): DoorLook | null {
  const d = w.door;
  return (d?.open ? d.openLook : d?.closedLook) ?? null;
}

function place(w: Wall, l: Look) {
  const len = Math.hypot(w.b.x - w.a.x, w.b.y - w.a.y), turn = Math.atan2(w.b.y - w.a.y, w.b.x - w.a.x) * 180 / Math.PI;
  const h = l.size && l.size.w ? (len * l.size.h) / l.size.w : 0;
  l.media.hidden = !l.size;
  Object.assign(l.media.style, { left: `${w.a.x}px`, top: `${w.a.y - h / 2}px`, width: `${len}px`, height: `${h}px`, transformOrigin: `0 ${h / 2}px`, transform: `rotate(${turn}deg)` });
}

function paintPictures() {
  const keep = new Set<string>();
  for (const w of table.getState().walls) {
    const want = lookOf(w);
    if (!want) continue;
    keep.add(w.id);
    const key = `${want.type}:${want.asset.assetId}`;
    let l = looks.get(w.id);
    if (l && l.key !== key) { l.media.remove(); l = undefined; }
    if (!l) {
      const media = document.createElement(want.type === "video" ? "video" : "img");
      if (media instanceof HTMLVideoElement) Object.assign(media, { autoplay: true, loop: true, muted: true, playsInline: true });
      else { media.alt = ""; media.draggable = false; }
      media.className = "door-picture";
      const made: Look = l = { media, key, size: null };
      looks.set(w.id, made);
      pictures.append(media);
      media.addEventListener(media instanceof HTMLVideoElement ? "loadedmetadata" : "load", () => {
        made.size = media instanceof HTMLVideoElement ? { w: media.videoWidth, h: media.videoHeight } : { w: media.naturalWidth, h: media.naturalHeight };
        paintPictures();
      }, { once: true });
      urlOf(want.asset).then(u => { media.src = u; }).catch(err => console.error("A door's picture:", err));
    }
    place(w, l);
  }
  for (const [id, l] of looks) if (!keep.has(id)) { l.media.remove(); looks.delete(id); }
}

const doorOf = (id: string) => table.getState().walls.find(w => w.id === id && w.door);

function toggle(id: string) {
  const w = doorOf(id);
  if (!w?.door) return;
  if (w.door.broken) return toast(tr("mapDoor.broken"), "info");
  if (w.door.locked && !runs()) return toast(tr("mapDoor.locked"), "info");
  doorAction(id, { open: !w.door.open }).catch(fail);
}

/** A token named for the door, at its middle, whose resources (hit points, damage reduction) the master fills in. */
async function giveBody(w: Wall) {
  const s = table.getState(), { w: cw, h: ch } = cellOf(s.grid), at = doorMiddle(w);
  const blob = await (await fetch(doorIcon)).blob(), file = new File([blob], "mapDoor.png", { type: blob.type || "image/png" });
  const x = Math.round(at.x - cw / 2), y = Math.round(at.y - ch / 2), name = w.door?.name || tr("mapDoor.name");
  const made = new Promise<string>((resolve, reject) => {
    const timer = window.setTimeout(() => { socket.off("token:added", heard); reject(new Error(tr("scene.couldNotSave"))); }, 10_000);
    function heard(t: { id: string; name: string; x: number; y: number }) {
      if (t.name !== name || t.x !== x || t.y !== y) return;
      window.clearTimeout(timer);
      socket.off("token:added", heard);
      resolve(t.id);
    }
    socket.on("token:added", heard);
  });
  await addToken(file, undefined, { name, x, y, size: 1, kind: "npc" });
  await doorAction(w.id, { token: await made });
  toast(tr("mapDoor.bodyMade"), "info");
}

function closeMenu() { menu?.remove(); menu = null; }
function openMenu(id: string, cx: number, cy: number) {
  closeMenu();
  const w = doorOf(id), d = w?.door;
  if (!w || !d) return;
  menu = document.createElement("div");
  menu.className = "door-menu";
  menu.style.left = `${cx}px`;
  menu.style.top = `${cy}px`;
  const item = (label: string, act: () => unknown) => {
    const b = document.createElement("button");
    b.type = "button";
    b.textContent = label;
    b.addEventListener("click", () => { closeMenu(); Promise.resolve().then(act).catch(fail); });
    menu!.append(b);
  };
  if (!d.broken) item(tr(d.open ? "mapDoor.close" : "mapDoor.open"), () => doorAction(id, { open: !d.open }));
  item(tr(d.locked ? "mapDoor.unlock" : "mapDoor.lock"), () => doorAction(id, { locked: !d.locked }));
  if (d.broken) item(tr("mapDoor.repair"), () => doorAction(id, { broken: false }));
  else if (!d.token || !table.getState().tokens[d.token]) item(tr("mapDoor.giveBody"), () => giveBody(w));
  item(tr("mapDoor.remove"), () => eraseWalls([id]));
  document.body.append(menu);
}

/** A door's body out of hit points (any resource with a most, down to 0 or less): it breaks. Only one who runs the table tells. */
const breaking = new Set<string>();
function checkBodies() {
  const s = table.getState();
  if (!runsTable(s.role)) return;
  for (const w of s.walls) {
    const body = w.door?.token && !w.door.broken ? s.tokens[w.door.token] : undefined;
    if (!body || breaking.has(w.id)) continue;
    if (Object.values(body.res).some(r => r.m !== null && r.m > 0 && r.v !== null && r.v <= 0)) {
      breaking.add(w.id);
      doorAction(w.id, { broken: true }).then(() => toast(tr("mapDoor.brokeNow"), "info")).catch(fail).finally(() => breaking.delete(w.id));
    }
  }
}

export function setupDoors() {
  overlay = document.createElementNS(SVG, "svg");
  overlay.id = "doorOverlay";
  pictures = document.createElement("div");
  pictures.id = "doorPictures";
  document.getElementById("tabletop")!.append(overlay, pictures);
  onView(paint);
  document.addEventListener("mousedown", e => { if (menu && !menu.contains(e.target as Node)) closeMenu(); }, true);
  document.addEventListener("keydown", e => { if (e.key === "Escape") closeMenu(); });
  table.subscribe((s, before) => {
    if (s.walls !== before.walls || s.tokens !== before.tokens || s.role !== before.role || s.grid !== before.grid || s.myKey !== before.myKey || s.side !== before.side
      || s.eyes !== before.eyes || s.fog !== before.fog || s.fogPreview !== before.fogPreview) paint();
    if (s.walls !== before.walls) paintPictures();
    if (s.walls !== before.walls || s.tokens !== before.tokens) checkBodies();
    if (s.mapId !== before.mapId) closeMenu();
  });
  paint();
  paintPictures();
}
