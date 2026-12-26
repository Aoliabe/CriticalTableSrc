// macros.routes.ts — /session-macros/<session>…: your own macros at that table, and the table's. Every answer is the whole list.
import { Router } from "express";
import { bodyOf, identify, paramOf, route } from "../../core/http";
import type { MacroService } from "./macros.service";

export function macroRoutes({ macros }: { macros: MacroService }) {
  const r = Router();

  r.get("/session-macros/:sessionId", route(async (req, res) => {
    res.json({ macros: await macros.list(paramOf(req, "sessionId"), identify(req)) });
  }, "Could not load the macros"));

  r.post("/session-macros/:sessionId", route(async (req, res) => {
    res.json({ macros: await macros.add(paramOf(req, "sessionId"), identify(req), bodyOf(req)) });
  }, "Could not save the macro"));

  r.post("/session-macros/:sessionId/order", route(async (req, res) => {
    res.json({ macros: await macros.order(paramOf(req, "sessionId"), identify(req), bodyOf(req).ids) });
  }, "Could not save the macro"));

  /** `macros`: a system file's, shared with the table; those whose name it has already stay as they are. */
  r.post("/session-macros/:sessionId/system", route(async (req, res) => {
    res.json({ macros: await macros.fromSystem(paramOf(req, "sessionId"), identify(req), bodyOf(req).macros) });
  }, "Could not save the macro"));

  /** A shared one out of your own bar (`hidden`), or back. */
  r.post("/session-macros/:sessionId/:macroId/hidden", route(async (req, res) => {
    res.json({ macros: await macros.hide(paramOf(req, "sessionId"), identify(req), paramOf(req, "macroId"), bodyOf(req).hidden === true) });
  }, "Could not save the macro"));

  r.patch("/session-macros/:sessionId/:macroId", route(async (req, res) => {
    res.json({ macros: await macros.change(paramOf(req, "sessionId"), identify(req), paramOf(req, "macroId"), bodyOf(req)) });
  }, "Could not save the macro"));

  r.delete("/session-macros/:sessionId/:macroId", route(async (req, res) => {
    res.json({ macros: await macros.remove(paramOf(req, "sessionId"), identify(req), paramOf(req, "macroId")) });
  }, "Could not delete the macro"));

  return r;
}
