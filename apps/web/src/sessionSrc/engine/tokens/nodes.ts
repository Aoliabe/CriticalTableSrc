// nodes.ts — a token as it's drawn on the table: its picture, effects, bars, chips and name.
import { DEFAULT_CROP, effectText, holdsResource, type Condition, type Effect, type Grid, type Resource, type Token } from "@criticaltable/shared";
import { CONDITION_COLORS, conditionName } from "../../../shared/conditionLook";
import { effectLook } from "../../../shared/effectLook";
import { applyCrop, createMedia } from "../../../shared/tokenEditor";
import { repairSource } from "../../files/availability";
import { kindOf, mediaUrl } from "../../files/mediaUrls";
import { mayEdit, ownResources, table } from "../../store/tableStore";
import { cellOf, R3 } from "../cells";
import { tokenLayer } from "./layer";
import { selectedToken } from "./selection";
import { t as tr } from "../../../i18n/i18n";
import deadIcon from "../../../../assets/deadIcon.png";
import faintedIcon from "../../../../assets/faintedIcon.png";

const nodes = new Map<string, HTMLElement>();

export const nodeOf = (id: string) => nodes.get(id);
/** Where a token is on the screen. */
export const screenBox = (id: string) => nodes.get(id)?.getBoundingClientRect();

export function removeNode(id: string) {
  nodes.get(id)?.remove();
  nodes.delete(id);
}

function div(className: string, ...children: (Node | string)[]) {
  const e = document.createElement("div");
  e.className = className;
  e.append(...children);
  return e;
}

/** Draws a token as it is now. `created` gets the element of a new one. */
export function drawNode(t: Token, created: (el: HTMLElement, id: string) => void) {
  let el = nodes.get(t.id);
  if (!el) {
    el = div("token", div("token-face", div("token-loading")), div("token-effects"), div("token-under", div("token-bars"), div("token-label")));
    el.dataset.id = t.id;
    el.tabIndex = 0;
    tokenLayer().append(el);
    nodes.set(t.id, el);
    created(el, t.id);
  }
  const { grid } = table.getState();
  place(el, t, grid);
  describe(el, t, ownResources(t));
  el.classList.toggle("token-locked", !mayEdit(t));
  el.classList.toggle("unseen", !!t.hidden);
  el.classList.toggle("own-border", !!t.ownBorder);
  el.classList.toggle("fogged", !!t.fogged);
  showDown(el, t.down ?? null);
  el.classList.toggle("selected", selectedToken() === t.id);
  if (el.dataset.asset !== t.asset.assetId) void showPicture(el, t);       // new token, or its image was changed
  else frame(el, t);
}

/** Whose turn it is, who's pointed at, and the targets of a roll. */
export function markNodes() {
  const { fight, pointed, targets } = table.getState();
  for (const [id, el] of nodes) {
    el.classList.toggle("targeted", targets.includes(id));
    el.classList.toggle("acting", id === fight.turn);
    el.classList.toggle("pointed", id === pointed);
  }
}

/**
 * How wide a token's picture is in one cell. On squares and hexagons it fills the cell to its sides;
 * on diamonds it's between their width and height, a little bigger than the cell, and stands on a shadow.
 */
export function faceOf(g: Grid): number {
  const { w, h } = cellOf(g);
  if (g.type === "isometric") return (w + h) / 2;
  if (g.type !== "hex") return Math.min(w, h);
  const rx = w / 2, s = (R3 / 2) * (h / 2);           // flat-top: from the middle to the top side, and to the slanted ones
  return 2 * Math.min(s, (rx * s) / Math.hypot(rx / 2, s));
}

function place(el: HTMLElement, t: Token, g: Grid) {
  const { w, h } = cellOf(g), face = t.size * faceOf(g), iso = g.type === "isometric";
  el.style.left = `${t.x}px`;
  el.style.top = `${t.y}px`;
  el.style.width = `${t.size * w}px`;
  el.style.height = `${t.size * h}px`;
  el.style.setProperty("--cell", `${Math.min(w, h)}px`);
  el.style.setProperty("--face", `${face}px`);
  // its shadow on the diamond, as flat as the diamond, and how far it goes below the picture
  el.style.setProperty("--shadow", iso ? `${(face * 0.9 * h) / w}px` : "0px");
  el.style.setProperty("--drop", iso ? `${Math.max(4, face * 0.14)}px` : "0px");
  el.classList.toggle("iso", iso);
}

// ------------------------------------------------------------------ the picture
/** Fainted or dead (System -> Damage): its icon over the picture. */
function showDown(el: HTMLElement, down: Token["down"]) {
  el.classList.toggle("token-dead", down === "dead");
  el.classList.toggle("token-fainted", down === "faint");
  let icon = el.querySelector<HTMLImageElement>(".token-down");
  if (!down) { icon?.remove(); return; }
  if (!icon) { icon = document.createElement("img"); icon.className = "token-down"; icon.alt = ""; icon.draggable = false; el.append(icon); }
  icon.src = down === "dead" ? deadIcon : faintedIcon;
  icon.title = tr(down === "dead" ? "gm.isDown.dead" : "gm.isDown.faint");
}

function frame(el: HTMLElement, t: Token) {
  const media = el.querySelector<HTMLElement>(".token-media");
  if (media) applyCrop(media, t.crop ?? DEFAULT_CROP);
  // a video token under fog isn't seen: it rests, so many of them don't load the table
  if (media instanceof HTMLVideoElement) {
    if (t.fogged) media.pause();
    else if (media.paused) void media.play().catch(() => { /* muted: it plays; if not, it shows its first frame */ });
  }
}

async function showPicture(el: HTMLElement, { id, asset, owner }: Token) {
  el.dataset.asset = asset.assetId;
  const face = el.querySelector(".token-face")!;
  try {
    const url = await mediaUrl(asset);
    if (el.dataset.asset !== asset.assetId) return;         // changed again meanwhile
    const media = createMedia(url, kindOf(asset.mime));
    (media as HTMLImageElement).draggable = false;
    face.classList.remove("token-missing");
    face.replaceChildren(media);
    const { tokens, myKey } = table.getState();
    if (tokens[id]) frame(el, tokens[id]);
    void repairSource(asset, owner === myKey);               // my token with no cloud copy yet: save one
  } catch {
    if (el.dataset.asset === asset.assetId) face.classList.add("token-missing");
  }
}

// ------------------------------------------------------------------ name and resources
/** "HP 7/12 · Defense 15" */
const summary = (t: Token, resources: Resource[]) => t.blur ? (t.blur.condition ? conditionName(t.blur.condition) : "") : resources.flatMap(r => {
  const v = t.res?.[r.id];
  if (!holdsResource(r, v)) return [];
  return [`${r.name} ${v.v ?? "–"}${r.kind === "bar" && v.m !== null ? `/${v.m}` : ""}`];
}).join(" · ");

function describe(el: HTMLElement, t: Token, resources: Resource[]) {
  const name = t.name || tr("common.token"), values = summary(t, resources);
  const effects = t.effects ?? [], told = effects.map(effectText).join(", ");
  const down = t.down ? tr(t.down === "dead" ? "gm.isDown.dead" : "gm.isDown.faint") : "";
  el.title = [name, down, t.hidden && tr("common.hiddenFromPlayers"), t.fogged && tr("table.underFog"), values, told, t.notes].filter(Boolean).join("\n");
  el.setAttribute("aria-label", [name, down, t.hidden && tr("adventure.hidden"), values, told].filter(Boolean).join(", "));
  el.querySelector(".token-effects")!.replaceChildren(...effects.map(badge));
  el.querySelector(".token-label")!.textContent = t.name;
  el.querySelector(".token-bars")!.replaceChildren(...resources.flatMap(r => gauge(t, r) ?? []), ...(t.blur?.condition ? [conditionChip(t.blur.condition)] : []));
}

/** An effect: its symbol, picture or first letter, and how many turns are left. */
function badge(e: Effect): HTMLElement {
  const look = effectLook(e.name, table.getState().system.effects);
  const el = div("token-effect");
  el.style.borderColor = look.color;
  if (look.icon) {
    const img = document.createElement("img");
    img.src = look.icon;
    img.alt = "";
    el.append(img);
  } else {
    el.style.color = look.color;
    el.append(look.letter);
  }
  if (e.turns !== null) el.append(div("token-effect-turns", String(e.turns)));
  return el;
}

/** "Wounded", from green to red. */
function conditionChip(c: Condition): HTMLElement {
  const chip = div("token-chip", conditionName(c));
  chip.style.borderColor = CONDITION_COLORS[c];
  return chip;
}

/** A bar for a "bar" resource with a max; a small "Name 12" chip for a single value. */
function gauge(t: Token, r: Resource): HTMLElement | null {
  const v = t.res?.[r.id];
  if (!holdsResource(r, v) || v.v === null) return null;
  if (r.kind === "bar" && v.m && v.m > 0) {
    const fill = div("token-bar-fill");
    fill.style.width = `${Math.max(0, Math.min(1, v.v / v.m)) * 100}%`;
    fill.style.background = r.color;
    if (t.blur) return div("token-bar", fill);
    const text = document.createElement("span");
    text.className = "token-bar-text";
    text.textContent = `${v.v}/${v.m}`;
    const bar = div("token-bar", fill, text);
    bar.title = `${r.name} ${v.v}/${v.m}`;
    bar.dataset.res = String(r.id);                                  // a click on it: "-5" / "+5" right there (resEdit.ts)
    return bar;
  }
  const chip = div("token-chip", `${r.name} ${v.v}`);
  chip.style.borderColor = r.color;
  if (!t.blur) chip.dataset.res = String(r.id);
  return chip;
}
