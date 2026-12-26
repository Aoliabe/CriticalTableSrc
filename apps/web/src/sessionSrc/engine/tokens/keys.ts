// keys.ts — the arrow keys move the selected token one cell; the ruler adds up the steps until you deselect it. T marks the token
// under the mouse (or the selected one) as a target, for an attack from anywhere; Esc unmarks them all.
import type { Point } from "@criticaltable/shared";
import { isLight, mayEdit, setTargets, table, toggleTarget } from "../../store/tableStore";
import { centerOf, snap, step, walk } from "../cells";
import { hideRuler, showRuler } from "../ruler/rulers";
import { moveToken } from "./move";
import { selectedToken } from "./selection";

const ARROWS: Record<string, [number, number]> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };

/** The path walked since the token was selected. */
let walked: { id: string; points: Point[] } | null = null;
export const forgetWalk = () => { walked = null; };

const typing = () => {
  const a = document.activeElement as HTMLElement | null;
  return !!a && (a.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName));
};

export function setupKeys() {
  document.addEventListener("keydown", e => {
    const { aiming, targets, tokens } = table.getState();
    if (typing() || e.ctrlKey || e.metaKey || e.altKey || isLight() || document.querySelector(".modal-open")) return;
    if (e.key === "Escape" && !aiming && targets.length) return setTargets([]);
    if (e.key.toLowerCase() !== "t" || e.repeat) return;
    const id = document.querySelector<HTMLElement>(".token:hover")?.dataset.id ?? selectedToken();
    if (id && tokens[id]) toggleTarget(id);
  });
  document.addEventListener("keydown", e => {
    const way = ARROWS[e.key], id = selectedToken();
    if (!way || !id || typing()) return;
    const { tokens, grid } = table.getState(), t = tokens[id];
    if (!t || !mayEdit(t)) return;
    e.preventDefault();
    const from = snap(grid, t, t), to = step(grid, t, from, ...way);
    const before = walked?.id === id ? walked.points : [centerOf(grid, t, from)];
    const points = walk(before, centerOf(grid, t, to));
    walked = { id, points };
    moveToken(id, to);
    if (points.length > 1) showRuler(t, points); else hideRuler();
  });
}
