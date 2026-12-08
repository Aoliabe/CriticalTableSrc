// notes.routes.ts — /session-notes/<session>…: for anyone who belongs to the session, at the table or from their profile.
import { Router } from "express";
import { bodyOf, identify, paramOf, route } from "../../core/http";
import type { NoteService } from "./notes.service";

export function noteRoutes({ notes }: { notes: NoteService }) {
  const r = Router();

  r.get("/session-notes/:sessionId", route(async (req, res) => {
    res.json(await notes.list(paramOf(req, "sessionId"), identify(req)));
  }, "Could not load the notes"));

  r.post("/session-notes/:sessionId", route(async (req, res) => {
    res.json({ note: await notes.add(paramOf(req, "sessionId"), identify(req)) });
  }, "Could not add the note"));

  r.patch("/session-notes/:sessionId/:noteId", route(async (req, res) => {
    res.json({ note: await notes.change(paramOf(req, "sessionId"), identify(req), paramOf(req, "noteId"), bodyOf(req)) });
  }, "Could not save the note"));

  r.delete("/session-notes/:sessionId/:noteId", route(async (req, res) => {
    await notes.remove(paramOf(req, "sessionId"), identify(req), paramOf(req, "noteId"));
    res.json({ ok: true });
  }, "Could not delete the note"));

  return r;
}
