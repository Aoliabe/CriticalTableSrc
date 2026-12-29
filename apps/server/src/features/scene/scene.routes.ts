// scene.routes.ts — a file that's on a table, fetched from its owner's library (Google Drive, OneDrive or a link); and the table's
// system and standard sheet, chosen from the session's Manage window (away from the table).
import { Router } from "express";
import { LIMITS, TOKEN_KINDS, cleanSheetModel, cleanSheetModels, gameLists, matchResources, readSystemFile, seesHidden, systemOf, withGame, type SheetModels } from "@criticaltable/shared";
import { forbidden, invalid } from "../../core/errors";
import type { SendFile } from "../../core/files";
import { bodyOf, fileRoute, identify, paramOf, requireAuth, route } from "../../core/http";
import type { Access } from "../sessions/access";
import type { ResourceService } from "../resources/resources.service";
import type { MacroService } from "../macros/macros.service";
import type { SceneService } from "./scene.service";

type Needs = { scene: SceneService; sendFile: SendFile; access: Access; resources: ResourceService; macros: MacroService };

export function sceneRoutes({ scene, sendFile, access, resources, macros }: Needs) {
  const r = Router();
  r.get("/session-asset/:sessionId/:assetId", fileRoute(async (req, res) => {
    await sendFile(res, await scene.fileOf(paramOf(req, "sessionId"), identify(req), paramOf(req, "assetId")), { allowPdf: true });
  }, "Could not fetch the file"));

  /** The table's system name and standard sheet; only for those who run it. */
  r.get("/session-system/:sessionId", requireAuth, route(async (req, res) => {
    const sessionId = paramOf(req, "sessionId"), who = identify(req);
    if (!seesHidden(await access.belongs(sessionId, who))) throw forbidden("Not allowed");
    const { name, models } = await scene.system(sessionId);
    res.json({ name, sheet: models.pc?.title ?? null });
  }));

  /** The table's rules, as a character's sheet is filled in with away from it; for everyone who belongs to it. */
  r.get("/session-rules/:sessionId", requireAuth, route(async (req, res) => {
    const sessionId = paramOf(req, "sessionId"), who = identify(req);
    if (!(await access.roleOf(sessionId, who))) throw forbidden("You're not at this table");
    const { name, models, actions, targets, effects } = await scene.system(sessionId);
    res.json({ name, sheet: models.pc?.title ?? null, rules: withGame(actions, gameLists(targets, await resources.list(sessionId, who), effects)) });
  }, "Could not load the table's rules"));

  /**
   * `text`: a system file the table plays by from now on (as the System tab loads one: its rules, effects, converters and
   * resources take the table's place, its macros are added). `models`: the sheets that came in it, by kind of token, already in the
   * user's library; kinds without one keep theirs. `model` ({asset, title}): a JSON sheet every kind of token starts from.
   */
  r.post("/session-system/:sessionId", requireAuth, route(async (req, res) => {
    const sessionId = paramOf(req, "sessionId"), who = identify(req), { text, title, model, models: carried } = bodyOf(req);
    const role = await access.belongs(sessionId, who);
    if (!seesHidden(role)) throw forbidden("Only the owner, an admin or the master can do that");
    const seat = { sessionId, role, who, mapId: "" };
    const sheet = model === undefined ? null : cleanSheetModel({ ...model, type: "json" });
    if (model !== undefined && !sheet) throw invalid("That isn't a sheet");
    const file = typeof text === "string" ? readSystemFile(text, typeof title === "string" ? title : "") : null;
    if (text !== undefined && !file) throw invalid("That isn't a system file");
    if (!file && !sheet) throw invalid("Choose a system or a sheet");
    const now = await scene.system(sessionId);
    const models: SheetModels = sheet ? Object.fromEntries(TOKEN_KINDS.map(k => [k, sheet])) : file ? { ...now.models, ...cleanSheetModels(carried) } : now.models;
    if (file) {
      const base = { ...now, effects: [], holds: file.holds?.length ? [] : now.holds, converters: file.converters?.length ? [] : now.converters };
      await scene.choose(seat, { system: { ...systemOf(file, base), models }, effects: { set: file.effects.length ? file.effects : now.effects } });
      if (file.resources.length) {
        const list = await resources.list(sessionId, who);
        await resources.save(sessionId, who, matchResources(list, file.resources, file.given.resources).slice(0, LIMITS.resources));
      }
      if (file.macros?.length) await macros.fromSystem(sessionId, who, file.macros);
    } else await scene.choose(seat, { system: { ...now, models } });
    const after = await scene.system(sessionId);
    res.json({ name: after.name, sheet: after.models.pc?.title ?? null });
  }));
  return r;
}
