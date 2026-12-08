// joining.routes.ts — the page at the door of a session: where you stand, asking to join, joining by link.
import { Router, type Response } from "express";
import { GUEST_COOKIE, GUEST_MS, cookieOpts, signGuestToken } from "../../core/auth";
import { bodyOf, identify, paramOf, requireAuth, route, userOf } from "../../core/http";
import type { JoiningService } from "./joining.service";

/** A guest keeps who they are in a cookie. */
const remember = (res: Response, guest?: { id: string; name: string }) => {
  if (guest) res.cookie(GUEST_COOKIE, signGuestToken(guest.id, guest.name), { ...cookieOpts, maxAge: GUEST_MS });
};

export function joiningRoutes({ joining }: { joining: JoiningService }) {
  const r = Router();

  r.get("/session-access/:sessionId", route(async (req, res) => {
    res.json(await joining.standing(paramOf(req, "sessionId"), identify(req)));
  }));

  r.post("/session-access/:sessionId/request", route(async (req, res) => {
    const { guest, ...answer } = await joining.ask(paramOf(req, "sessionId"), identify(req), bodyOf(req).name, bodyOf(req).wants);
    remember(res, guest);
    res.json(answer);
  }));

  // the requests waiting, in the table's Manage window (owner and admins)
  r.get("/session-access/:sessionId/requests", requireAuth, route(async (req, res) => {
    res.json(await joining.pending(userOf(res), paramOf(req, "sessionId")));
  }));
  r.post("/session-access/:sessionId/requests/:requestId", requireAuth, route(async (req, res) => {
    const { approve, role } = bodyOf(req);
    await joining.decide(userOf(res), paramOf(req, "requestId"), approve === true, role, paramOf(req, "sessionId"));
    res.json({ success: true });
  }, "Could not save the decision"));

  r.post("/session-access/:sessionId/join-by-link", route(async (req, res) => {
    const { token, name } = bodyOf(req);
    const { guest, ...answer } = await joining.joinByLink(paramOf(req, "sessionId"), identify(req), token, name);
    remember(res, guest);
    res.json(answer);
  }));

  return r;
}
