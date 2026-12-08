// channel.routes.ts — /discord-channel/…: for the owner and the admins of a table.
import { Router } from "express";
import { COOKIE_NAME, readToken } from "../../core/auth";
import { bodyOf, paramOf, requireAuth, route, userOf } from "../../core/http";
import type { ChannelService } from "./channel.service";

// the little window back from Discord, in the browser's language (the pages keep theirs in the browser, out of reach)
const SAID = {
  connected: { en: "The channel is connected. You can close this window.", pt: "O canal está conectado. Você pode fechar esta janela." },
  none: { en: "No channel was connected. You can close this window.", pt: "Nenhum canal foi conectado. Você pode fechar esta janela." },
  failed: { en: "That didn't work. Close this window and try again.", pt: "Não deu certo. Feche esta janela e tente de novo." },
};
const page = (lang: "en" | "pt", said: keyof typeof SAID, close: boolean) =>
  `<!doctype html><html lang="${lang}"><meta charset="utf-8"><title>Discord</title><body style="background:#111;color:#eee;font-family:sans-serif;text-align:center;padding-top:20vh"><p>${SAID[said][lang]}</p>${close ? "<script>window.close()</script>" : ""}`;

export function channelRoutes({ channel }: { channel: ChannelService }) {
  const r = Router();

  // back from Discord, in a window of its own
  r.get("/callback", route(async (req, res) => {
    const ok = await channel.finish(readToken(req.cookies?.[COOKIE_NAME]), req.query.state, req.query.code);
    res.setHeader("Cache-Control", "no-store");
    const lang = req.acceptsLanguages("en", "pt") === "pt" ? "pt" : "en";
    res.type("html").send(ok ? page(lang, "connected", true) : page(lang, req.query.error ? "none" : "failed", !!req.query.error));
  }));

  r.use(requireAuth);
  r.get("/:sessionId", route(async (req, res) => { res.json(await channel.status(userOf(res), paramOf(req, "sessionId"))); }));
  r.get("/:sessionId/start", route(async (req, res) => { res.redirect(await channel.start(userOf(res), paramOf(req, "sessionId"))); }));
  r.patch("/:sessionId", route(async (req, res) => {
    await channel.choose(userOf(res), paramOf(req, "sessionId"), bodyOf(req));
    res.json({ ok: true });
  }, "Could not save that"));
  r.delete("/:sessionId", route(async (req, res) => {
    await channel.disconnect(userOf(res), paramOf(req, "sessionId"));
    res.json({ ok: true });
  }, "Could not disconnect"));
  r.post("/:sessionId/link", route(async (req, res) => {
    await channel.postLink(userOf(res), paramOf(req, "sessionId"), bodyOf(req).token);
    res.json({ ok: true });
  }, "Could not post it"));
  return r;
}
