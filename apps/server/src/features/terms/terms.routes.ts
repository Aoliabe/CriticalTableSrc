// terms.routes.ts
//   /terms          the terms of service in force, and whether you accepted them
//   /terms/accept   you accept them (the version you were shown)
//   /terms/public   the terms in force for anyone, logged in or not (the page /terms.html)
//   /privacy/public the privacy policy in force (HTML; the page /privacy.html)
//   /news           the news items of everyone's profile (new terms or privacy policy, and those written on the admin page)
// The admin page's side is in moderation.routes.ts.
import { Router } from "express";
import { bodyOf, requireAuth, route, userOf } from "../../core/http";
import type { TermsService } from "./terms.service";

export function termsRoutes({ terms }: { terms: TermsService }) {
  const r = Router();
  r.get("/terms", requireAuth, route(async (_req, res) => { res.json(await terms.forUser(userOf(res))); }));
  r.get("/terms/public", route(async (_req, res) => {
    const { text, updatedAt } = await terms.current();
    res.json({ text, updatedAt });
  }));
  r.get("/privacy/public", route(async (_req, res) => {
    const { text, updatedAt } = await terms.privacy();
    res.json({ text, updatedAt });
  }));
  r.post("/terms/accept", requireAuth, route(async (req, res) => {
    await terms.accept(userOf(res), bodyOf(req).version);
    res.json({ ok: true });
  }, "Internal error accepting the terms"));
  r.get("/news", requireAuth, route(async (_req, res) => { res.json({ news: await terms.news() }); }));
  return r;
}
