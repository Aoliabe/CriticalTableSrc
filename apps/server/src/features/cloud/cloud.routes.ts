// cloud.routes.ts — linking and unlinking cloud accounts: always the caller's own.
import { Router } from "express";
import { paramOf, requireAuth, route, userOf } from "../../core/http";
import type { CloudService } from "./cloud.service";

const APP = process.env.APP_URL ?? "http://localhost:5173";

// the little window back from the provider when linking began at a table: it closes, and the table asks the server
const SAID = {
  ok: { en: "Connected. You can close this window.", pt: "Conectado. Você pode fechar esta janela." },
  failed: { en: "That didn't work. Close this window and try again.", pt: "Não deu certo. Feche esta janela e tente de novo." },
};
const popupPage = (lang: "en" | "pt", ok: boolean) =>
  `<!doctype html><html lang="${lang}"><meta charset="utf-8"><title>CriticalTable</title><body style="background:#111;color:#eee;font-family:sans-serif;text-align:center;padding-top:20vh"><p>${SAID[ok ? "ok" : "failed"][lang]}</p>` +
  (ok ? "<script>window.close()</script>" : "");

export function cloudRoutes({ cloud }: { cloud: CloudService }) {
  const r = Router();

  // where the providers send people back; who they are comes from the state
  for (const p of cloud.providers)
    r.get(p.callbackPath, route(async (req, res) => {
      const { ok, popup } = await cloud.finish(p.name, req.query.state, req.query.code);
      if (!popup) return res.redirect(`${APP}/profile.html?${ok ? "linked" : "linkError"}=${p.name}`);
      res.setHeader("Cache-Control", "no-store");
      res.type("html").send(popupPage(req.acceptsLanguages("en", "pt") === "pt" ? "pt" : "en", ok));
    }));

  r.get("/auth/:provider/start", requireAuth, route((req, res) => {
    res.redirect(cloud.start(userOf(res), paramOf(req, "provider"), req.query.popup === "1"));
  }));

  r.post("/auth/:provider/revoke", requireAuth, route(async (req, res) => {
    const provider = paramOf(req, "provider");
    await cloud.unlink(userOf(res), provider);
    res.json({ success: true, provider });
  }));

  r.get("/auth/:provider/status", requireAuth, route(async (req, res) => {
    res.json({ linked: await cloud.isLinked(userOf(res), paramOf(req, "provider")) });
  }));

  r.get("/auth/:provider/token", requireAuth, route(async (req, res) => {
    const access_token = await cloud.tokenFor(userOf(res), paramOf(req, "provider"));
    res.setHeader("Cache-Control", "no-store");
    res.json({ access_token });
  }));

  return r;
}
