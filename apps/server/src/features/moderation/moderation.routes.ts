// moderation.routes.ts
//   /reports         anyone logged in reports an asset
//   /admin/…         the admin page (also the terms of service). To anyone else it doesn't exist (404). Opened with the password again, for half an hour.
import { Router, type RequestHandler } from "express";
import type { SendFile } from "../../core/files";
import { ADMIN_COOKIE, adminCookieOpts, readAdminToken, signAdminToken } from "../../core/auth";
import { bodyOf, fileRoute, requireAuth, route, userOf } from "../../core/http";
import type { TermsService } from "../terms/terms.service";
import type { ModerationService } from "./moderation.service";
import type { RestartAlerts } from "./restart";
import type { ServerStorage } from "./storage";
import type { OnlineNow } from "./online";
import type { TableActivity } from "./activity";
import type { TutorialService } from "../tutorial/tutorial.service";
import type { DiceSkins } from "../diceSkins/diceSkins";

export function moderationRoutes({ moderation, terms, sendFile, restart, online, activity, tutorial, skins, storage }: {
  moderation: ModerationService; terms: TermsService; sendFile: SendFile; restart: RestartAlerts; online: OnlineNow; activity: TableActivity; tutorial: TutorialService; skins: DiceSkins; storage: ServerStorage;
}) {
  const r = Router();

  r.post("/reports", requireAuth, route(async (req, res) => {
    await moderation.report(userOf(res), bodyOf(req));
    res.json({ ok: true });
  }, "Internal error sending the report"));

  const onlyAdmins: RequestHandler = (_req, res, next) => {
    moderation.isAdmin(userOf(res)).then(yes => (yes ? next() : void res.status(404).json({ error: "Not found" })), next);
  };
  const unlocked = (req: Parameters<RequestHandler>[0], res: Parameters<RequestHandler>[1]) =>
    readAdminToken(req.cookies?.[ADMIN_COOKIE]) === userOf(res);
  const onlyUnlocked: RequestHandler = (req, res, next) =>
    unlocked(req, res) ? next() : void res.status(403).json({ error: "Enter your password again", locked: true });

  const admin = Router();
  r.use("/admin", requireAuth, onlyAdmins, admin);

  admin.get("/me", (req, res) => { res.json({ unlocked: unlocked(req, res) }); });
  admin.post("/unlock", route(async (req, res) => {
    await moderation.unlock(userOf(res), bodyOf(req).password);
    res.cookie(ADMIN_COOKIE, signAdminToken(userOf(res)), adminCookieOpts);
    res.json({ ok: true });
  }));
  admin.post("/lock", (_req, res) => {
    const { maxAge: _, ...opts } = adminCookieOpts;
    res.clearCookie(ADMIN_COOKIE, opts);
    res.json({ ok: true });
  });

  admin.use(onlyUnlocked);

  // the tutorial's template table (tutorial.service.ts)
  const tutorialPage = async () => ({ ...(await tutorial.template()), ...(await tutorial.shelf()) });
  admin.get("/tutorial", route(async (_req, res) => { res.json(await tutorialPage()); }));
  admin.post("/tutorial", route(async (req, res) => {
    await tutorial.setTemplate(userOf(res), bodyOf(req).sessionId);
    res.json(await tutorialPage());
  }));
  // its library: files of apps/web/assets/Tutorial
  admin.post("/tutorial/library", route(async (req, res) => {
    await tutorial.addToLibrary(userOf(res), bodyOf(req).file);
    res.json(await tutorialPage());
  }));
  admin.post("/tutorial/library/remove", route(async (req, res) => {
    await tutorial.removeFromLibrary(userOf(res), bodyOf(req).id);
    res.json(await tutorialPage());
  }));

  // dice skins (diceSkins.ts): the catalog, offers, giving and taking
  admin.get("/dice-skins", route(async (_req, res) => { res.json(await skins.catalog()); }));
  admin.post("/dice-skins", route(async (req, res) => { await skins.save(userOf(res), bodyOf(req)); res.json(await skins.catalog()); }));
  admin.post("/dice-skins/remove", route(async (req, res) => { await skins.remove(userOf(res), bodyOf(req).id); res.json(await skins.catalog()); }));
  admin.post("/dice-skins/give", route(async (req, res) => { res.json({ name: await skins.give(userOf(res), bodyOf(req).who, bodyOf(req).id) }); }));
  admin.post("/dice-skins/take", route(async (req, res) => { res.json({ name: await skins.take(userOf(res), bodyOf(req).who, bodyOf(req).id) }); }));

  admin.get("/reports", route(async (req, res) => { res.json(await moderation.reports(req.query.status)); }));
  admin.get("/reports/:id/file", fileRoute(async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    await sendFile(res, await moderation.file(req.params.id), { allowPdf: true });
  }, "Could not open the file"));
  admin.post("/reports/:id/dismiss", route(async (req, res) => {
    await moderation.dismiss(userOf(res), req.params.id, bodyOf(req).note);
    res.json({ ok: true });
  }));
  admin.post("/reports/:id/takedown", route(async (req, res) => {
    await moderation.takeDown(userOf(res), req.params.id, bodyOf(req));
    res.json({ ok: true });
  }));
  admin.post("/reports/:id/restore", route(async (req, res) => {
    await moderation.restore(userOf(res), req.params.id);
    res.json({ ok: true });
  }));
  // the others with the same file
  admin.get("/reports/:id/copies", route(async (req, res) => { res.json(await moderation.copies(req.params.id)); }));
  admin.get("/reports/:id/copies/:asset/file", fileRoute(async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    await sendFile(res, await moderation.copyFile(req.params.id, req.params.asset), { allowPdf: true, allowJson: true });
  }, "Could not open the file"));
  admin.post("/reports/:id/copies/takedown", route(async (req, res) => {
    res.json(await moderation.takeDownCopies(userOf(res), req.params.id, bodyOf(req)));
  }));
  // how full the server is (storage.ts)
  admin.get("/storage", route(async (_req, res) => { res.json(await storage()); }));
  admin.get("/reports/:id/cybertip", route(async (req, res) => { res.json(await moderation.cybertipText(req.params.id)); }));
  admin.post("/reports/:id/cybertip", route(async (req, res) => { res.json(await moderation.sendCybertip(userOf(res), req.params.id)); }));

  admin.get("/bans", route(async (_req, res) => { res.json({ bans: await moderation.bans() }); }));
  admin.post("/ban", route(async (req, res) => {
    const { email, reason } = bodyOf(req);
    res.json(await moderation.ban(userOf(res), email, reason));
  }));
  admin.post("/unban", route(async (req, res) => {
    await moderation.unban(userOf(res), bodyOf(req).email);
    res.json({ ok: true });
  }));

  admin.get("/actions", route(async (_req, res) => { res.json({ actions: await moderation.actions() }); }));
  admin.get("/terms", route(async (_req, res) => { res.json(await terms.current()); }));
  admin.post("/terms", route(async (req, res) => { res.json(await terms.save(userOf(res), bodyOf(req))); }, "Internal error saving the terms"));
  admin.get("/privacy", route(async (_req, res) => { res.json(await terms.privacy()); }));
  admin.post("/privacy", route(async (req, res) => { res.json(await terms.savePrivacy(userOf(res), bodyOf(req))); }, "Internal error saving the privacy policy"));
  admin.get("/news", route(async (_req, res) => { res.json({ news: await terms.news() }); }));
  admin.post("/news", route(async (req, res) => { res.json(await terms.post(userOf(res), bodyOf(req))); }, "Internal error saving the news"));
  admin.post("/news/:id/remove", route(async (req, res) => {
    await terms.unpost(userOf(res), req.params.id);
    res.json({ ok: true });
  }));

  // the "server will restart" alert to everyone connected
  admin.get("/online", route(async (_req, res) => { res.json({ ...(await online.now()), at: Date.now() }); }));
  admin.get("/activity", route(async (_req, res) => { res.json(await activity.week()); }));
  admin.get("/restart-alert", (_req, res) => { res.json({ alert: restart.current(), now: Date.now() }); });
  admin.post("/restart-alert", route(async (req, res) => { res.json(await restart.send(userOf(res), bodyOf(req))); }));
  admin.post("/restart-alert/cancel", route(async (_req, res) => {
    await restart.cancel(userOf(res));
    res.json({ ok: true });
  }));

  admin.post("/newsletter", route(async (req, res) => { res.json(await moderation.newsletter(userOf(res), bodyOf(req))); }, "Internal error sending the newsletter"));

  return r;
}
