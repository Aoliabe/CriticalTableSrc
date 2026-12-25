// resources.service.ts — which resources tokens track in a session (HP, Mana, Ammo…).
// Everyone at the table reads the list; owner, admin and master edit it.
import { LIMITS, canEditResources, someKinds, type Identity, type Resource } from "@criticaltable/shared";
import { nameLine } from "../../core/clean";
import { forbidden, invalid } from "../../core/errors";
import type { Live } from "../../core/live";
import type { Access } from "../sessions/access";
import type { ResourceEntry, ResourceRepository } from "./resources.repository";

const COLOR = /^#[0-9a-f]{6}$/i;
const DEFAULT_COLOR = "#e53935";

const cleanEntry = (r: any): ResourceEntry => ({
  id: Number.isInteger(r?.id) ? r.id : null,
  name: nameLine(r?.name, LIMITS.resourceName),
  color: COLOR.test(r?.color) ? r.color : DEFAULT_COLOR,
  kind: r?.kind === "value" ? "value" : "bar",
  target: r?.target === true,
  pinned: r?.pinned === true,
  sheet: typeof r?.sheet === "boolean" ? r.sheet : r?.kind !== "value",      // said nothing: bars go into the sheet, values don't
  for: someKinds(r?.for),
});

export type ResourceNeeds = {
  repo: ResourceRepository; access: Access; live: Live;
  /** the list was saved */
  saved(sessionId: string): Promise<void>;
};

export function createResourceService({ repo, access, live, saved }: ResourceNeeds) {
  /** The session's resources, creating the default "HP" the first time. */
  async function listOf(sessionId: string): Promise<Resource[]> {
    const list = await repo.list(sessionId);
    if (list.length) return list;
    await repo.addDefault(sessionId);
    return repo.list(sessionId);
  }

  return {
    async list(sessionId: string, who: Identity): Promise<Resource[]> {
      await access.belongs(sessionId, who);
      return listOf(sessionId);
    },

    async save(sessionId: string, who: Identity, raw: unknown) {
      if (!canEditResources(await access.roleOf(sessionId, who)))
        throw forbidden("Only the owner, an admin or the master can change resources");
      if (!Array.isArray(raw) || raw.length < 1 || raw.length > LIMITS.resources)
        throw invalid(`Keep between 1 and ${LIMITS.resources} resources`);
      const list = raw.map(cleanEntry);
      if (list.some(r => !r.name)) throw invalid("Every resource needs a name");
      if (new Set(list.map(r => r.name.toLowerCase())).size !== list.length) throw invalid("Two resources have the same name");
      await repo.replace(sessionId, list);
      live.toTable(sessionId).emit("resources:data", { session_id: sessionId, resources: await listOf(sessionId) });
      await saved(sessionId);
    },
  };
}
export type ResourceService = ReturnType<typeof createResourceService>;
