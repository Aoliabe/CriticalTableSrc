// map.ts — the maps of the scene, under everything: pictures laid on the table, each moved, turned, mirrored and resized.
// Shared peer-to-peer: only their hashes go through the server. The last in the list lies on top. Objects are pictures too:
// those "below" lie over the maps, those "above" over the tokens (#objects), see-through around them (seeThrough.ts).
import { DEFAULT_GRID, LIGHT_LIMITS, LIMITS, canManageMaps, cleanGrid, extentOf, isBackdrop, isObject, runsTable, type Background, type MapSummary, type ObjectLayer, type Picture, type Point } from "@criticaltable/shared";
import { toast } from "../../shared/notice";
import { keepAvailable, repairSource } from "../files/availability";
import { mediaUrl } from "../files/mediaUrls";
import { ensureAsset, registerLocalAsset } from "../files/transfer";
import { addPicture, addWalls, changeGrid, changePicture, createMap, removePicture, sendGrid, setLights } from "../store/actions";
import { mayEdit, openGrid, openSceneTab, table } from "../store/tableStore";
import { isPicture } from "../../shared/filetype";
import { onView, resetView } from "./camera";
import { circleOf, fades, maskOf } from "./seeThrough";
import { UvttError, isUvtt, readUvtt as readUvttFile, type UvttLight, type UvttWall } from "./uvtt";
import { t } from "../../i18n/i18n";

type Kind = Background["type"];
type Size = { w: number; h: number };

const UVTT_WORDS = { notValid: "table.notValidUvtt", noImage: "table.uvttNoImage", damaged: "table.uvttDamaged" } as const;
/** readUvtt, its refusal in the page's language. */
function readUvtt(name: string, text: string) {
  try { return readUvttFile(name, text); }
  catch (err) { throw err instanceof UvttError ? new Error(t(UVTT_WORDS[err.why])) : err; }
}
const kindOf = (file: Blob): Kind => (file.type.startsWith("video/") ? "video" : "image");

/** Waits until a picture or video can be shown; throws when it can't. */
function ready(el: HTMLImageElement | HTMLVideoElement, url: string): Promise<void> {
  return new Promise((ok, no) => {
    el.addEventListener(el instanceof HTMLVideoElement ? "loadedmetadata" : "load", () => ok(), { once: true });
    el.addEventListener("error", () => no(new Error(t("table.fileCanTBeMap"))), { once: true });
    el.src = url;
  });
}
const sizeOf = (el: HTMLImageElement | HTMLVideoElement): Size =>
  (el instanceof HTMLVideoElement ? { w: el.videoWidth, h: el.videoHeight } : { w: el.naturalWidth, h: el.naturalHeight });

// ------------------------------------------------------------------ sizes
/** How big each file is, by its asset. */
const naturals = new Map<string, Size>();
const sideways = (p: Pick<Picture, "turn">) => p.turn === 90 || p.turn === 270;
/** The box a picture fills on the table, as it's turned. */
export function boxOf(p: Picture): Size | null {
  if (p.w && p.h) return { w: p.w, h: p.h };
  const n = naturals.get(p.asset.assetId);
  return n ? (sideways(p) ? { w: n.h, h: n.w } : n) : null;
}

// ------------------------------------------------------------------ showing them
type Shown = { box: HTMLDivElement; media: HTMLImageElement | HTMLVideoElement; assetId: string; url: string | null };
const shown = new Map<string, Shown>();
const asked = new Set<string>();                 // pictures this browser already sized for everyone
const layer = () => document.getElementById("pictures")!;
/** Objects over the tokens: on the table, above the tokens, under the fog's and the tools' overlays. */
function aboveLayer(): HTMLElement {
  let el = document.getElementById("objects");
  if (!el) {
    el = document.createElement("div");
    el.id = "objects";
    document.getElementById("tabletop")!.append(el);
  }
  return el;
}

/** The backdrop: behind the whole table, as big as the screen, drifting a little as the table moves (not on phones nor with reduced motion). */
function backLayer(): HTMLElement {
  let el = document.getElementById("backdrop");
  if (!el) {
    el = document.createElement("div");
    el.id = "backdrop";
    document.getElementById("viewport")!.prepend(el);
    const still = matchMedia("(prefers-reduced-motion: reduce), (pointer: coarse)");
    onView(v => {
      if (still.matches) { el!.style.transform = ""; return; }
      const most = 0.03, dx = Math.max(-most, Math.min(most, v.x * 0.0001)), dy = Math.max(-most, Math.min(most, v.y * 0.0001));
      el!.style.transform = `translate(${dx * 100}%, ${dy * 100}%) scale(${1 + most * 2})`;
    });
  }
  return el;
}

function drop(id: string) {
  const s = shown.get(id);
  if (!s) return;
  s.box.remove();
  if (s.url) URL.revokeObjectURL(s.url);
  shown.delete(id);
}

/** Where and how the picture lies; its file fills the box, turned and mirrored inside it. */
function place(p: Picture, s: Shown) {
  const b = boxOf(p), { box, media } = s;
  box.classList.toggle("backdrop-picture", isBackdrop(p));
  box.classList.toggle("hidden-picture", p.hidden);
  if (isBackdrop(p)) { box.hidden = false; box.removeAttribute("style"); media.removeAttribute("style"); return; }   // CSS fills the screen
  box.hidden = !b;
  if (!b) return;
  Object.assign(box.style, { left: `${p.x}px`, top: `${p.y}px`, width: `${b.w}px`, height: `${b.h}px` });
  const inner = sideways(p) ? { w: b.h, h: b.w } : b;
  Object.assign(media.style, {
    width: `${inner.w}px`, height: `${inner.h}px`, left: `${(b.w - inner.w) / 2}px`, top: `${(b.h - inner.h) / 2}px`,
    transform: `scale(${p.flipX ? -1 : 1}, ${p.flipY ? -1 : 1}) rotate(${p.turn}deg)`,
  });
  box.classList.toggle("hidden-picture", p.hidden);
  box.classList.toggle("object-picture", isObject(p));
}

/** Its file, fetched (from the peers, the cloud or this browser) and put in its box. */
async function load(p: Picture, s: Shown) {
  try {
    const file = await ensureAsset(p.asset);
    if (shown.get(p.id) !== s || s.assetId !== p.asset.assetId) return;
    const url = URL.createObjectURL(file);
    await ready(s.media, url);
    if (shown.get(p.id) !== s) { URL.revokeObjectURL(url); return; }
    if (s.url) URL.revokeObjectURL(s.url);
    s.url = url;
    naturals.set(p.asset.assetId, sizeOf(s.media));
    void repairSource(p.asset, p.asset.by === table.getState().myKey);
    render();
  } catch (err) {
    console.error("Could not get the map:", err);
    toast(t("table.couldNotLoadMap"), "err");
  }
}

function render() {
  const { pictures, role } = table.getState(), here = new Set(pictures.map(p => p.id));
  for (const id of [...shown.keys()]) if (!here.has(id)) drop(id);
  const root = layer(), above = aboveLayer();
  // the maps first, then the objects under the tokens; those over them in their own layer (each in the list's order)
  const order = [...pictures.filter(p => !isObject(p)), ...pictures.filter(p => p.layer === "below"), ...pictures.filter(p => p.layer === "above")];
  for (const p of order) {
    let s = shown.get(p.id);
    if (s && s.assetId !== p.asset.assetId) { drop(p.id); s = undefined; }
    if (!s) {
      const box = document.createElement("div"), media = document.createElement(p.type === "video" ? "video" : "img");
      box.className = "picture";
      box.dataset.id = p.id;
      if (media instanceof HTMLVideoElement) Object.assign(media, { autoplay: true, loop: true, muted: true, playsInline: true });
      else { media.alt = ""; media.draggable = false; }
      box.append(media);
      s = { box, media, assetId: p.asset.assetId, url: null };
      shown.set(p.id, s);
      void load(p, s);
    }
    place(p, s);
    (isBackdrop(p) ? backLayer() : p.layer === "above" ? above : root).append(s.box);       // in the list's order: the last on top
    // made before maps had a size: the first who can, sizes it for everyone
    const b = boxOf(p);
    if (b && (!p.w || !p.h) && canManageMaps(role) && !asked.has(p.id)) { asked.add(p.id); void changePicture(p.id, b).catch(() => {}); }
  }
  shade();
  document.body.classList.toggle("has-background", pictures.length > 0);   // shows the fit controls, hides the placeholder
  const map = extentOf(pictures, boxOf), now = table.getState().map;
  if (map.x !== now.x || map.y !== now.y || map.w !== now.w || map.h !== now.h) table.setState({ map });
}

/** Each object over the tokens fades around those this person may see under it: all, for those who run the table; their own characters, for players. */
function shade() {
  const { pictures, tokens, grid, role } = table.getState(), runs = runsTable(role);
  const circles = Object.values(tokens).filter(t => runs || (t.character && !t.hidden && !t.fogged && mayEdit(t))).map(t => circleOf(grid, t));
  for (const p of pictures) {
    const s = shown.get(p.id), b = s && boxOf(p);
    if (!s || p.layer !== "above") continue;
    const mask = fades(p) && b ? maskOf({ x: p.x, y: p.y, ...b }, circles) : "";
    if (s.box.style.maskImage === mask) continue;
    s.box.style.maskImage = mask;
    s.box.style.setProperty("-webkit-mask-image", mask);
  }
}

// ------------------------------------------------------------------ putting one on the table
/**
 * Puts a file on the table, as one more map of the scene: told to the others (no bytes). `lib`: it's from the user's own
 * library, so the table can fetch it from there; otherwise a copy is saved to their cloud in the background.
 */
export async function shareMap(file: File, lib?: number, layer?: ObjectLayer) {
  const asset = await registerLocalAsset(file);
  if (lib) asset.lib = lib;
  const first = !table.getState().pictures.length;
  await addPicture({ type: kindOf(file), asset, ...(layer ? { layer } : {}) });
  void keepAvailable(file, asset);
  if (layer) openSceneTab("objects");
  else if (first) openGrid();                    // to line it up
  else openSceneTab("maps");                     // to put it where it goes
  return asset;
}

/**
 * A .uvtt file's walls and doors, put on its picture once that's on the table and its size known (scaled as the picture is).
 * Gives up quietly after a while: the map is there, without them.
 */
async function putUvttWalls(assetId: string, uvtt: { walls: UvttWall[]; lights: UvttLight[]; size: Point | null; pixelsPerCell: number }, leaving?: string | null) {
  if (!uvtt.walls.length && !uvtt.lights.length) return;
  let p: Picture | undefined, box: Size | null = null;
  for (let i = 0; i < 100 && !box; i++) {
    const s = table.getState();
    p = leaving === undefined || s.mapId !== leaving ? s.pictures.find(q => q.asset.assetId === assetId) : undefined;
    box = p ? boxOf(p) : null;
    if (!box) await new Promise(r => setTimeout(r, 100));
  }
  if (!p || !box) return;
  const across = uvtt.size ? uvtt.size.x * uvtt.pixelsPerCell : box.w, k = across > 0 ? box.w / across : 1;
  const at = (q: Point) => ({ x: Math.round(p!.x + q.x * k), y: Math.round(p!.y + q.y * k) });
  const room = Math.max(0, LIMITS.walls - table.getState().walls.length);
  const walls = uvtt.walls.slice(0, room).map(w => ({
    id: crypto.randomUUID(), a: at(w.a), b: at(w.b), ...(w.door && { door: w.door.open ? { open: true as const } : {} }),
  }));
  for (let i = 0; i < walls.length; i += 300) await addWalls(walls.slice(i, i + 300));
  const doors = walls.filter(w => w.door).length;
  if (walls.length) toast(t("table.uvttWalls", { walls: walls.length - doors, doors }), "ok");
  // its lights: a cell of the file is one of the grid it brings, so their reach is in the grid's unit
  const s = table.getState(), per = cleanGrid(s.grid).perCell, lightRoom = Math.max(0, LIGHT_LIMITS.lights - s.lights.length);
  const lights = uvtt.lights.slice(0, lightRoom).map(l => ({ id: crypto.randomUUID().slice(0, 12), ...at(l.at), range: Math.min(LIGHT_LIMITS.range, Math.round(l.cells * per * 10) / 10), level: l.level, ...(l.color ? { color: l.color } : {}) }));
  if (lights.length) { await setLights([...s.lights, ...lights]); toast(t("table.uvttLights", { n: lights.length }), "ok"); }
}

/** Several pictures at once, as maps or objects, while the scene has room (LIMITS.pictures); how many didn't fit. */
/** A light table has one map: the new picture takes the old one's place (objects stay). */
export async function replaceMap(file: File, lib?: number) {
  const old = table.getState().pictures.filter(p => !isObject(p)).map(p => p.id);
  const asset = await shareMap(file, lib);
  for (const id of old) await removePicture(id).catch(() => undefined);
  return asset;
}

export async function shareMaps(files: File[], layer?: ObjectLayer): Promise<number> {
  const pictures = files.filter(isPicture), room = Math.max(0, LIMITS.pictures - table.getState().pictures.length);
  for (const f of pictures.slice(0, room)) await shareMap(f, undefined, layer);
  return Math.max(0, pictures.length - room);
}

/** A map file that brings its grid. It says itself how it went. */
export async function importUvtt(file: File) {
  try {
    const uvtt = readUvtt(file.name, await file.text()), { image, pixelsPerCell: size } = uvtt;
    const asset = await shareMap(image);
    await putUvttWalls(asset.assetId, uvtt);
    if (!size) return;
    changeGrid({ type: "orthogonal", width: size, height: size, xOffset: 0, yOffset: 0, show: true });
    await sendGrid();
    toast(t("table.mapImportedWithPx", { size }), "ok");
  } catch (err) {
    toast((err as Error).message || t("table.couldNotImportMap"), "err");
  }
}

/** A new scene in the list, from a picture or a .uvtt file; whoever adds it goes there. */
export async function addMap(file: File, lib?: number) {
  const uvtt = isUvtt(file) ? readUvtt(file.name, await file.text()) : null;
  const picture = uvtt?.image ?? file;
  if (!isPicture(picture)) throw new Error(t("table.pickMapFile"));
  const asset = await registerLocalAsset(picture);
  if (lib) asset.lib = lib;
  const size = uvtt?.pixelsPerCell;
  const scene = table.getState().mapId;
  await createMap({
    name: file.name.replace(/\.[^.]+$/, "").replace(/[_-]+/g, " "), type: kindOf(picture), asset,
    ...(size ? { grid: { ...DEFAULT_GRID, width: size, height: size, show: true } } : {}),
  });
  void keepAvailable(picture, asset);
  if (uvtt) await putUvttWalls(asset.assetId, uvtt, scene);            // once it's gone there
}

/** The middle of a scene, as far as this browser can tell. */
export async function middleOf(m: MapSummary): Promise<Point> {
  const { mapId, map } = table.getState();
  if (m.id === mapId && map.w) return { x: map.x + map.w / 2, y: map.y + map.h / 2 };
  if (!m.background) return { x: 500, y: 350 };
  try {
    const url = await mediaUrl(m.background.asset), el = document.createElement(m.background.type === "video" ? "video" : "img");
    await ready(el, url);
    const n = sizeOf(el);
    return { x: n.w / 2, y: n.h / 2 };
  } catch { return { x: 500, y: 350 }; }
}

// ------------------------------------------------------------------ the scene one is at
export function setupMap() {
  table.subscribe((s, before) => {
    if (s.mapId !== before.mapId && before.mapId) {
      for (const id of [...shown.keys()]) drop(id);
      resetView();
    }
    if (s.pictures !== before.pictures || s.mapId !== before.mapId || s.role !== before.role) render();
    else if (s.tokens !== before.tokens || s.grid !== before.grid || s.myKey !== before.myKey) shade();
  });
  render();
}
