// wallHistory.ts — Ctrl+Z / Ctrl+Y for walls: what this person drew and erased on each map, undone and done again.
// Only one's own steps: walls someone else changed since are left as they are.
import type { Wall } from "@criticaltable/shared";
import { addWalls, removeWalls } from "./actions";
import { table } from "./tableStore";

/** What one step took away and what it put in its place (the eraser cuts walls: both). */
type Step = { gone: Wall[]; made: Wall[] };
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
  if (!s || (!step.gone.length && !step.made.length)) return;
  const top = s.undo[s.undo.length - 1];
  if (group && group === lastGroup && top) {                  // the same drag: one step, a piece it made and took again left out
    const again = new Set(step.gone.map(w => w.id).filter(id => top.made.some(m => m.id === id)));
    top.made = [...top.made.filter(m => !again.has(m.id)), ...step.made];
    top.gone.push(...step.gone.filter(w => !again.has(w.id)));
  } else s.undo.push(step);
  lastGroup = group ?? null;
  if (s.undo.length > MOST) s.undo.shift();
  s.redo = [];
}

const put = (walls: Wall[]) => addWalls(walls.map(({ picture: _, ...w }) => w));
const take = (walls: Wall[]) => removeWalls(walls.map(w => w.id));

/** New walls, given ids here so they can be undone. */
export function drawWalls(walls: Omit<Wall, "id">[]) {
  const made = walls.map(w => ({ ...w, id: crypto.randomUUID() }));
  note({ gone: [], made });
  return put(made);
}
/** `group`: the same for every call of one eraser drag. */
export function eraseWalls(ids: string[], group?: object) {
  const gone = table.getState().walls.filter(w => ids.includes(w.id));
  note({ gone, made: [] }, group);
  return removeWalls(ids);
}
/** Walls cut: `gone` taken away, `made` (what's left of them) put instead. `group` as eraseWalls'. */
export async function cutWalls(gone: Wall[], made: Omit<Wall, "id">[], group?: object) {
  const pieces = made.map(w => ({ ...w, id: crypto.randomUUID() }));
  note({ gone, made: pieces }, group);
  table.setState(s => ({ walls: [...s.walls, ...pieces] }));          // here at once, so the same drag can cut them again
  await removeWalls(gone.map(w => w.id));
  if (pieces.length) await put(pieces);
}
const apply = async (take_: Wall[], put_: Wall[]) => { if (take_.length) await take(take_); if (put_.length) await put(put_); };

export async function undoWalls(): Promise<boolean> {
  const s = stacks(), step = s?.undo.pop();
  if (!s || !step) return false;
  lastGroup = null;
  s.redo.push(step);
  await apply(step.made, step.gone);
  return true;
}
export async function redoWalls(): Promise<boolean> {
  const s = stacks(), step = s?.redo.pop();
  if (!s || !step) return false;
  lastGroup = null;
  s.undo.push(step);
  await apply(step.gone, step.made);
  return true;
}
