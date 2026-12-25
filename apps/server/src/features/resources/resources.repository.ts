// resources.repository.ts — which resources the tokens of a session track.
import { someKinds, type Resource } from "@criticaltable/shared";
import type { Db } from "../../core/db";

/** A resource to save; no id when it's new. */
export type ResourceEntry = Omit<Resource, "id"> & { id: number | null };

/** "monster" or "pc,npc"; null: every kind. */
const kindsOut = (r: ResourceEntry) => r.for?.join(",") ?? null;
const kindsIn = (text: string | null) => { const kinds = someKinds(text?.split(",")); return kinds ? { for: kinds } : {}; };

const read = async (db: Db, sessionId: string): Promise<Resource[]> =>
  (await db.rows(
    "SELECT resource_id, name, color, kind, targetable, pinned, to_sheet, for_kinds FROM session_resource_types WHERE session_id = ? ORDER BY sort_order, resource_id",
    [sessionId])).map(r => ({ id: r.resource_id, name: r.name, color: r.color, kind: r.kind === "value" ? "value" : "bar", target: !!r.targetable, pinned: !!r.pinned, sheet: !!r.to_sheet, ...kindsIn(r.for_kinds) }));

export const createResourceRepository = (db: Db) => ({
  list: (sessionId: string) => read(db, sessionId),

  async addDefault(sessionId: string) {
    await db.run("INSERT INTO session_resource_types (session_id, name, color, sort_order, targetable, pinned, to_sheet) VALUES (?, 'HP', '#e53935', 0, 1, 1, 1)", [sessionId]);
  },

  /** A light table's first resource: pinned, no rolls on targets, no sheet ("HP", or "PV" in Portuguese). */
  async addLight(sessionId: string, name: string) {
    await db.run("INSERT INTO session_resource_types (session_id, name, color, sort_order, targetable, pinned, to_sheet) VALUES (?, ?, '#e53935', 0, 0, 1, 0)", [sessionId, name]);
  },

  /** The session's resources become exactly `list`, in that order. */
  async replace(sessionId: string, list: ResourceEntry[]) {
    await db.transaction(async tx => {
      const current = new Set((await read(tx, sessionId)).map(r => r.id));
      const kept = new Set(list.map(r => r.id));
      const drop = [...current].filter(id => !kept.has(id));
      if (drop.length)
        await tx.run("DELETE FROM session_resource_types WHERE session_id = ? AND resource_id IN (?)", [sessionId, drop]);
      for (const [i, r] of list.entries()) {
        if (r.id !== null && current.has(r.id))
          await tx.run(
            "UPDATE session_resource_types SET name = ?, color = ?, kind = ?, targetable = ?, pinned = ?, to_sheet = ?, for_kinds = ?, sort_order = ? WHERE resource_id = ? AND session_id = ?",
            [r.name, r.color, r.kind, r.target ? 1 : 0, r.pinned ? 1 : 0, r.sheet ? 1 : 0, kindsOut(r), i, r.id, sessionId]);
        else
          await tx.run(
            "INSERT INTO session_resource_types (session_id, name, color, kind, targetable, pinned, to_sheet, for_kinds, sort_order) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
            [sessionId, r.name, r.color, r.kind, r.target ? 1 : 0, r.pinned ? 1 : 0, r.sheet ? 1 : 0, kindsOut(r), i]);
      }
    });
  },
});
export type ResourceRepository = ReturnType<typeof createResourceRepository>;
