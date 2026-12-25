// tokens.ts — keeps the tokens on the table as the store says.
import type { Point } from "@criticaltable/shared";
import { closeCard, closeQuick, table, type ScreenPoint } from "../../store/tableStore";
import { lookAt, tablePoint } from "../camera";
import { centerOf, cornerFor } from "../cells";
import { forgetRuler, hideRuler, setupRulers } from "../ruler/rulers";
import { wireToken } from "./drag";
import { forgetWalk, setupKeys } from "./keys";
import { drawNode, markNodes, nodeOf, removeNode } from "./nodes";
import { onSelect, select, selectedToken } from "./selection";

/** Where to put a new token: the given point of the window, or the middle of what you're looking at. */
export const placeAt = (size: number, at: ScreenPoint = { clientX: innerWidth / 2, clientY: innerHeight / 2 }): Point =>
  cornerFor(table.getState().grid, size, tablePoint(at.clientX, at.clientY));

/** Goes to a token, and selects it. */
export function lookAtToken(id: string) {
  const { tokens, grid } = table.getState(), t = tokens[id];
  if (!t) return;
  lookAt(centerOf(grid, t, t));
  select(id);
}

export function setupTokens() {
  const drawAll = () => { for (const t of Object.values(table.getState().tokens)) drawNode(t, wireToken); };
  const remove = (id: string) => {
    if (selectedToken() === id) select(null);
    removeNode(id);
    forgetRuler(id);
  };
  table.subscribe((s, before) => {
    if (s.tokens !== before.tokens) for (const id of Object.keys(before.tokens)) if (!s.tokens[id]) remove(id);
    // resources (some only for a kind of token, which its owner's role tells) and effects' symbols show on every token; the role decides
    // who may drag what; the grid, how big a cell is
    if ((s.members !== before.members && s.resources.some(r => r.for)) || s.resources !== before.resources || s.system.effects !== before.system.effects || s.role !== before.role || s.grid !== before.grid) drawAll();
    else if (s.tokens !== before.tokens)
      for (const t of Object.values(s.tokens)) if (t !== before.tokens[t.id]) drawNode(t, wireToken);
    if (s.fight !== before.fight || s.pointed !== before.pointed || s.targets !== before.targets || s.tokens !== before.tokens) markNodes();
    if (s.details && s.details !== before.details) select(s.details);
  });
  drawAll();

  onSelect((now, before) => {
    forgetWalk();
    hideRuler();
    if (before) nodeOf(before)?.classList.remove("selected");
    if (now) nodeOf(now)?.classList.add("selected");
  });
  // click on empty table: deselect / close the card
  document.getElementById("viewport")!.addEventListener("mousedown", () => { select(null); closeCard(); closeQuick(); });
  setupKeys();
  setupRulers();
}
