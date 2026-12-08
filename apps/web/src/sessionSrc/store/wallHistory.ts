// wallHistory.ts — Ctrl+Z / Ctrl+Y for walls: what this person drew and erased on each map, undone and done again.
// Only one's own steps: walls someone else changed since are left as they are.
import type { Wall } from "@criticaltable/shared";
import { addWalls, removeWalls } from "./actions";
import { table } from "./tableStore";

type Step = { kind: "add" | "remove"; walls: Wall[] };
type Stacks = { undo: Step[]; redo: Step[] };
const MOST = 50;
const byMap = new Map<string, Stacks>();
/** the eraser's last drag: what one drag erases is one step */
let lastGroup: object | null = null;

const stacks = (): Stacks | null => {
  const id = table.getState().mapId;
  if (!id) return null;
  let s = byMap.get(id);
  if (!s) byMap.set(id, (s = { undo: [], redo: [] }));
  return s;
};

function note(step: Step, group?: object) {
  const s = stacks();
  if (!s || !step.walls.length) return;
  const top = s.undo[s.undo.length - 1];
  if (group && group === lastGroup && top?.kind === step.kind) top.walls.push(...step.walls);
  else s.undo.push(step);
  lastGroup = group ?? null;
  if (s.undo.length > MOST) s.undo.shift();
  s.redo = [];
}

const put = (walls: Wall[]) => addWalls(walls.map(({ picture: _, ...w }) => w));
const take = (walls: Wall[]) => removeWalls(walls.map(w => w.id));

/** New walls, given ids here so they can be undone. */
export function drawWalls(walls: Omit<Wall, "id">[]) {
  const made = walls.map(w => ({ ...w, id: crypto.randomUUID() }));
  note({ kind: "add", walls: made });
  return put(made);
}
/** `group`: the same for every call of one eraser drag. */
export function eraseWalls(ids: string[], group?: object) {
  const gone = table.getState().walls.filter(w => ids.includes(w.id));
  note({ kind: "remove", walls: gone }, group);
  return removeWalls(ids);
}

export async function undoWalls(): Promise<boolean> {
  const s = stacks(), step = s?.undo.pop();
  if (!s || !step) return false;
  lastGroup = null;
  s.redo.push(step);
  await (step.kind === "add" ? take(step.walls) : put(step.walls));
  return true;
}
export async function redoWalls(): Promise<boolean> {
  const s = stacks(), step = s?.redo.pop();
  if (!s || !step) return false;
  lastGroup = null;
  s.undo.push(step);
  await (step.kind === "add" ? put(step.walls) : take(step.walls));
  return true;
}
