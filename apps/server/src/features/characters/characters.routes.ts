// characters.routes.ts
//   /characters…             the owner manages their characters (logged in), and writes in their PDF sheets
//   /bestiary, /session-bestiary/…  the monsters of a bestiary file
//   /character-sheets/…      a blank sheet copied into a character
//   /character-shadows/…     a file of theirs as a table's converter made it a sheet
//   /session-converters/…    the converters of a table they belong to
//   /session-character/…     someone at a table opens the sheet of a character linked to a token there
import { Router, type Response } from "express";
import { bodyOf, fileRoute, identify, paramOf, requireAuth, route, userOf } from "../../core/http";
import type { SendFile } from "../../core/files";
import { createPaces } from "../../core/pace";
import type { SheetFile } from "./characters.repository";
import type { CharacterService } from "./characters.service";
import type { Monsters } from "./monsters";

export function characterRoutes({ characters, monsters, sendFile }: { characters: CharacterService; monsters: Monsters; sendFile: SendFile }) {
  const r = Router(), asking = createPaces(60, 60_000), reloading = createPaces(10, 60_000);      // whole files are fetched and read
  /** A character's file; of a bestiary, only that monster's sheet. */
  const sendSheet = async (res: Response, file: SheetFile) => {
    if (!file.part) return sendFile(res, file, { allowPdf: true, allowJson: true });
    const sheet = await monsters.sheet(file, file.part, file.partId);
    res.setHeader("Cache-Control", "private, max-age=300");
    res.json(sheet);
  };

  r.get("/characters", requireAuth, route(async (_req, res) => {
    res.json({ characters: await characters.list(userOf(res)) });
  }, "Could not load your characters"));

  r.post("/characters", requireAuth, route(async (req, res) => {
    res.json({ character: await characters.create(userOf(res), bodyOf(req)) });
  }, "Could not create the character"));

  r.patch("/characters/:id", requireAuth, route(async (req, res) => {
    res.json({ character: await characters.update(userOf(res), req.params.id, bodyOf(req)) });
  }, "Could not save the character"));

  r.delete("/characters/:id", requireAuth, route(async (req, res) => {
    await characters.remove(userOf(res), req.params.id);
    res.json({ ok: true });
  }, "Could not delete the character"));

  r.post("/characters/:id/files", requireAuth, route(async (req, res) => {
    res.json({ character: await characters.attach(userOf(res), req.params.id, bodyOf(req).asset, bodyOf(req).session, bodyOf(req).part, bodyOf(req).partId) });
  }, "Could not attach the file"));

  r.get("/characters/:id/files/:asset", requireAuth, fileRoute(async (req, res) => {
    await sendSheet(res, await characters.ownFile(userOf(res), req.params.id, req.params.asset));
  }));

  // a blank sheet copied into the character, from its game
  r.post("/character-sheets/:id", requireAuth, route(async (req, res) => {
    res.json({ character: await characters.copySheet(userOf(res), req.params.id, bodyOf(req)) });
  }, "Could not add the sheet"));

  // bestiaries: one on the web, or one of a library a table uses (a master's, or on the shelf)
  r.get("/bestiary", requireAuth, route(async (req, res) => {
    (req.query.fresh === "1" ? reloading : asking)(userOf(res));
    res.json(await monsters.bestiary(characters.linkedBestiary(userOf(res), req.query.link), req.query.fresh === "1"));
  }, "Could not read the bestiary"));
  r.get("/session-bestiary/:sessionId", requireAuth, route(async (req, res) => {
    (req.query.fresh === "1" ? reloading : asking)(userOf(res));
    res.json(await monsters.bestiary(await characters.tableBestiary(userOf(res), req.params.sessionId, req.query.asset), req.query.fresh === "1"));
  }, "Could not read the bestiary"));

  r.get("/bestiary-states", requireAuth, route(async (req, res) => {
    res.json({ states: await characters.bestiaryStates(userOf(res), req.query.assets, req.query.session) });
  }, "Could not read the bestiary"));

  r.delete("/characters/:id/files/:asset", requireAuth, route(async (req, res) => {
    res.json({ character: await characters.detach(userOf(res), req.params.id, req.params.asset) });
  }, "Could not remove the file"));

  r.get("/characters/:id/values/:asset", requireAuth, route(async (req, res) => {
    res.json({ values: await characters.ownValues(userOf(res), req.params.id, req.params.asset) });
  }));
  r.patch("/characters/:id/values/:asset", requireAuth, route(async (req, res) => {
    res.json({ values: await characters.changeOwnValues(userOf(res), req.params.id, req.params.asset, bodyOf(req)) });
  }, "Could not save the sheet"));
  // a file a table's converter made a sheet of, for its owner's profile
  r.get("/character-shadows/:id/:asset", requireAuth, route(async (req, res) => {
    res.json({ shadow: await characters.shadow(userOf(res), req.params.id, req.params.asset) });
  }, "Could not open the sheet"));
  r.post("/character-shadows/:id/:asset", requireAuth, route(async (req, res) => {
    await characters.keepShadow(userOf(res), req.params.id, req.params.asset, bodyOf(req));
    res.json({ ok: true });
  }, "Could not save the sheet"));
  r.get("/session-converters/:sessionId", requireAuth, route(async (req, res) => {
    res.json({ converters: await characters.converters(userOf(res), req.params.sessionId) });
  }, "Could not open the sheet"));

  r.get("/characters/:id/files/:asset/cloud", requireAuth, route(async (req, res) => {
    res.json(await characters.cloudFile(userOf(res), req.params.id, req.params.asset));
  }));
  r.post("/characters/:id/files/:asset/replaced", requireAuth, route(async (req, res) => {
    await characters.replaced(userOf(res), req.params.id, req.params.asset);
    res.json({ ok: true });
  }, "Could not save the sheet"));

  r.get("/session-character/:sessionId/:characterId", route(async (req, res) => {
    res.json({ character: await characters.sheet(paramOf(req, "sessionId"), identify(req), req.params.characterId) });
  }, "Could not open the sheet"));

  r.get("/session-character/:sessionId/:characterId/file/:assetId", fileRoute(async (req, res) => {
    const file = await characters.sheetFile(
      paramOf(req, "sessionId"), identify(req), req.params.characterId, req.params.assetId);
    await sendSheet(res, file);
  }));

  r.get("/session-character/:sessionId/:characterId/marks/:model", route(async (req, res) => {
    res.json({ marks: await characters.marks(paramOf(req, "sessionId"), identify(req), req.params.characterId, req.params.model) });
  }));
  r.patch("/session-character/:sessionId/:characterId/marks/:model", route(async (req, res) => {
    res.json({ marks: await characters.mark(paramOf(req, "sessionId"), identify(req), req.params.characterId, req.params.model, bodyOf(req)) });
  }, "Could not save it"));

  r.get("/session-character/:sessionId/:characterId/values/:assetId", route(async (req, res) => {
    res.json({ values: await characters.sheetValues(paramOf(req, "sessionId"), identify(req), req.params.characterId, req.params.assetId) });
  }));
  r.patch("/session-character/:sessionId/:characterId/values/:assetId", route(async (req, res) => {
    res.json({ values: await characters.changeSheetValues(paramOf(req, "sessionId"), identify(req), req.params.characterId, req.params.assetId, bodyOf(req)) });
  }, "Could not save the sheet"));

  // ---------------------------------------------------------------- auditing a table's characters (owner, admins, master)
  r.get("/table-sheets/:sessionId", requireAuth, route(async (req, res) => {
    res.json(await characters.tableCharacters(userOf(res), req.params.sessionId));
  }, "Could not load the characters"));
  r.patch("/table-sheets/:sessionId", requireAuth, route(async (req, res) => {
    await characters.setControl(userOf(res), req.params.sessionId, bodyOf(req).control);
    res.json({ ok: true });
  }, "Could not save it"));
  r.get("/table-sheets/:sessionId/:characterId", requireAuth, route(async (req, res) => {
    res.json(await characters.audit(userOf(res), req.params.sessionId, req.params.characterId));
  }, "Could not open the sheet"));
  r.post("/table-sheets/:sessionId/:characterId/choice", requireAuth, route(async (req, res) => {
    res.json(await characters.choose(userOf(res), req.params.sessionId, req.params.characterId, bodyOf(req)));
  }, "Could not save it"));
  r.get("/table-sheets/:sessionId/:characterId/values/:assetId", requireAuth, route(async (req, res) => {
    res.json({ values: await characters.auditValues(userOf(res), req.params.sessionId, req.params.characterId, req.params.assetId, req.query.version) });
  }));
  r.get("/table-sheets/:sessionId/:characterId/file/:assetId", requireAuth, fileRoute(async (req, res) => {
    await sendSheet(res, await characters.auditFile(userOf(res), req.params.sessionId, req.params.characterId, req.params.assetId));
  }));
  r.get("/table-sheets/:sessionId/:characterId/portrait", requireAuth, fileRoute(async (req, res) => {
    await sendFile(res, await characters.auditPortrait(userOf(res), req.params.sessionId, req.params.characterId));
  }));

  return r;
}
