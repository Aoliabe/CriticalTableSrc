// signIn.routes.ts — logging in with Google or Discord: there, back, and what's still missing.
import { Router, type Request, type Response } from "express";
import { COOKIE_NAME, cookieOpts, readToken } from "../../core/auth";
import { bodyOf, requireAuth, route, userOf } from "../../core/http";
import { logIn } from "./accounts.routes";
import type { LoggedIn, SignInService } from "./signIn.service";

const APP = process.env.APP_URL ?? "http://localhost:5173";

export function signInRoutes({ signIn }: { signIn: SignInService }) {
  const TICKET = `vtt_${signIn.way}`, opts = { ...cookieOpts, path: `/api/${signIn.way}` };
  const r = Router();
  const ticketOf = (req: Request) => req.cookies?.[TICKET];
  const me = (req: Request) => readToken(req.cookies?.[COOKIE_NAME]);
  const enter = (res: Response, { id, remember }: LoggedIn) => {
    res.clearCookie(TICKET, opts);
    logIn(res, id, remember);
  };

  r.get("/available", (_req, res) => { res.json({ available: signIn.available }); });

  r.get("/start", route((req, res) => {
    const connect = req.query.connect === "1" ? me(req) : null;
    if (req.query.connect === "1" && !connect) return res.redirect(`${APP}/login.html`);
    const { url, ticket } = signIn.start({ next: req.query.next, remember: req.query.remember === "1", connect });
    res.cookie(TICKET, ticket, { ...opts, maxAge: 15 * 60_000 });
    res.redirect(url);
  }));

  r.get("/callback", route(async (req, res) => {
    const { page, connect, next, login } = await signIn.finish(ticketOf(req), req.query.state, req.query.code, me(req));
    if (login) enter(res, login); else if (page !== "new" && page !== "link") res.clearCookie(TICKET, opts);
    const q = new URLSearchParams({ [signIn.way]: page, ...(next ? { next } : {}) });
    res.redirect(`${APP}/${connect ? "profile" : "login"}.html?${q}`);
  }));

  r.get("/pending", route(async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    res.json(await signIn.pending(ticketOf(req)));
  }));
  r.post("/join", route(async (req, res) => {
    enter(res, await signIn.join(ticketOf(req), bodyOf(req).displayName));
    res.json({ ok: true });
  }, "Error registering user"));
  r.post("/link", route(async (req, res) => {
    enter(res, await signIn.link(ticketOf(req), bodyOf(req).password));
    res.json({ ok: true });
  }));

  r.get("/status", requireAuth, route(async (_req, res) => { res.json(await signIn.status(userOf(res))); }));
  r.post("/disconnect", requireAuth, route(async (_req, res) => {
    await signIn.disconnect(userOf(res));
    res.json({ ok: true });
  }));
  return r;
}
