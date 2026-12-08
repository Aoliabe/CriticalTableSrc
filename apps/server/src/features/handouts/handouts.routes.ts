// handouts.routes.ts — /session-handouts/<session>…: for anyone who belongs to the session, at the table or from their profile.
import { Router } from "express";
import { bodyOf, identify, paramOf, route } from "../../core/http";
import type { HandoutService } from "./handouts.service";

export function handoutRoutes({ handouts }: { handouts: HandoutService }) {
  const r = Router();

  r.get("/session-handouts/:sessionId", route(async (req, res) => {
    res.json({ handouts: await handouts.list(paramOf(req, "sessionId"), identify(req)) });
  }, "Could not load the handouts"));

  r.post("/session-handouts/:sessionId", route(async (req, res) => {
    res.json({ handout: await handouts.add(paramOf(req, "sessionId"), identify(req), bodyOf(req)) });
  }, "Could not add the handout"));

  r.patch("/session-handouts/:sessionId/:id", route(async (req, res) => {
    res.json({ handout: await handouts.change(paramOf(req, "sessionId"), identify(req), paramOf(req, "id"), bodyOf(req)) });
  }, "Could not save the handout"));

  r.post("/session-handouts/:sessionId/:id/show", route(async (req, res) => {
    res.json({ handout: await handouts.show(paramOf(req, "sessionId"), identify(req), paramOf(req, "id"), bodyOf(req).to) });
  }, "Could not show the handout"));

  r.delete("/session-handouts/:sessionId/:id", route(async (req, res) => {
    await handouts.remove(paramOf(req, "sessionId"), identify(req), paramOf(req, "id"));
    res.json({ ok: true });
  }, "Could not delete the handout"));

  return r;
}
