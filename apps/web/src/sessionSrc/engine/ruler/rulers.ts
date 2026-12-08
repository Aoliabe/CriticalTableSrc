// rulers.ts — your ruler, shown to everyone while you move a token, and the other people's.
import type { Point, Token } from "@criticaltable/shared";
import { socket } from "../../network/sockets";
import { table } from "../../store/tableStore";
import { cellOf } from "../cells";
import { MINE, clearRuler, drawRuler } from "./drawRuler";

const SHARE_MS = 80;            // at most ~12 updates a second
const FORGET_MS = 6000;         // someone's ruler, if its "done" never arrives

/** Past the token, so the label doesn't cover it. */
const clearance = (t: Pick<Token, "size"> | undefined) => (t ? (t.size * cellOf(table.getState().grid).w) / 2 : 0);

// ------------------------------------------------------------------ mine
let fading: number | undefined;

/** Shows my ruler here and to the table; with `fadeMs`, it goes away again after that long. */
export function showRuler(t: Token, points: Point[], fadeMs = 0) {
  clearTimeout(fading);
  drawRuler(MINE, points, clearance(t));
  share(t.id, points);
  if (fadeMs) fading = window.setTimeout(hideRuler, fadeMs);
}

/** Hides my ruler, here and for everyone else. */
export function hideRuler() {
  clearTimeout(fading);
  clearTimeout(waiting);
  clearRuler(MINE);
  if (shared) socket.emit("token:measure", { id: shared, points: [] });
  shared = null;
}

// the last position is always sent
let shared: string | null = null;
let lastSent = 0;
let waiting: number | undefined;
function share(id: string, points: Point[]) {
  if (shared && shared !== id) socket.emit("token:measure", { id: shared, points: [] });
  shared = id;
  clearTimeout(waiting);
  const send = () => { lastSent = performance.now(); socket.emit("token:measure", { id, points }); };
  const wait = SHARE_MS - (performance.now() - lastSent);
  if (wait <= 0) send(); else waiting = window.setTimeout(send, wait);
}

// ------------------------------------------------------------------ other people's: in their own color, with their name
const keyOf = (id: string) => `t:${id}`;
const forgetting = new Map<string, number>();

export function forgetRuler(id: string) {
  clearTimeout(forgetting.get(id));
  forgetting.delete(id);
  clearRuler(keyOf(id));
}

export function setupRulers() {
  socket.on("token:measured", ({ id, points, who }) => {
    forgetRuler(id);
    if (points.length < 2) return;
    drawRuler(keyOf(id), points, clearance(table.getState().tokens[id]), who);
    forgetting.set(id, window.setTimeout(() => forgetRuler(id), FORGET_MS));
  });
}
