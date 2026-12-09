// tutorial.routes.ts
//   POST /tutorial/start   { fresh? } → { session_id }: the caller's own copy of the tutorial table (a new one when fresh)
//   GET  /tutorial/available → { available }: whether there is a tutorial to play
//   POST /tutorial/try { name? } → { session_id }: for anyone; a visitor without an account plays it as a guest (the guest cookie)
//   GET  /tutorial/library → { items }: the tutorial library (the sheets and pictures the tour has people pick), for anyone
//   GET  /tutorial/library/:id/file → the file itself, for anyone (a guest's picture)
//   POST /tutorial/library/:id/sheet { session } → { character, name }: a guest's pick of a sheet at their copy
//   POST /tutorial/library/:id/take → { asset_id }: their own library's copy of one, to use like any of their files
// The admin's side (GET/POST /admin/tutorial) is in moderation.routes.ts, behind the admin password.
import { Router } from "express";
import { GUEST_COOKIE, GUEST_MS, cookieOpts, signGuestToken } from "../../core/auth";
import { bodyOf, identify, requireAuth, route, userOf } from "../../core/http";
import type { TutorialService } from "./tutorial.service";

export function tutorialRoutes({ tutorial }: { tutorial: TutorialService }) {
  const r = Router();
  r.post("/tutorial/start", requireAuth, route(async (req, res) => {
    res.json({ session_id: await tutorial.start(userOf(res), bodyOf(req).fresh === true) });
  }, "Could not start the tutorial"));
  r.get("/tutorial/available", route(async (_req, res) => {
    res.json({ available: await tutorial.available() });
  }));
  r.post("/tutorial/try", route(async (req, res) => {
    const who = identify(req);
    if (who.userId) return void res.json({ session_id: await tutorial.start(who.userId, false) });
    const { sessionId, guest } = await tutorial.tryAsGuest(who.guest, bodyOf(req).name);
    res.cookie(GUEST_COOKIE, signGuestToken(guest.id, guest.name), { ...cookieOpts, maxAge: GUEST_MS });
    res.json({ session_id: sessionId });
  }, "Could not start the tutorial"));
  r.get("/tutorial/library", route(async (_req, res) => {
    res.json({ items: await tutorial.library() });
  }, "Could not load the tutorial library"));
  r.get("/tutorial/library/:id/file", route(async (req, res) => {
    const { at, mime } = await tutorial.file(req.params.id);
    res.type(mime).sendFile(at);
  }, "Could not load the file"));
  r.post("/tutorial/library/:id/sheet", route(async (req, res) => {
    res.json(await tutorial.guestSheet(identify(req).guest, bodyOf(req).session, req.params.id));
  }, "Could not take the sheet"));
  r.post("/tutorial/library/:id/take", requireAuth, route(async (req, res) => {
    res.json({ asset_id: await tutorial.take(userOf(res), req.params.id) });
  }, "Could not take the file"));
  return r;
}
