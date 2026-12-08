// finder.routes.ts — /finder: the Session Finder, and each table's public card.
import { Router } from "express";
import type { SendFile } from "../../core/files";
import { bodyOf, fileRoute, paramOf, requireAuth, route, userOf } from "../../core/http";
import type { FinderService } from "./finder.service";

export function finderRoutes({ finder, sendFile }: { finder: FinderService; sendFile: SendFile }) {
  const r = Router();
  r.use("/finder", requireAuth);

  r.get("/finder", route(async (req, res) => { res.json(await finder.search(userOf(res), req.query)); }, "Could not search the tables"));
  r.get("/finder/mine", route(async (_req, res) => { res.json(await finder.managed(userOf(res))); }));

  r.get("/finder/:sessionId", route(async (req, res) => {
    res.json(await finder.edit(userOf(res), paramOf(req, "sessionId")));
  }, "Could not load the table's card"));
  r.post("/finder/:sessionId", route(async (req, res) => {
    await finder.save(userOf(res), paramOf(req, "sessionId"), bodyOf(req));
    res.json({ success: true });
  }, "Could not save the table's card"));
  r.patch("/finder/:sessionId/public", route(async (req, res) => {
    await finder.setPublic(userOf(res), paramOf(req, "sessionId"), bodyOf(req).public);
    res.json({ success: true });
  }));
  r.get("/finder/:sessionId/owner-picture", fileRoute(async (req, res) => {
    await sendFile(res, await finder.ownerPicture(userOf(res), paramOf(req, "sessionId")));
  }));
  return r;
}
