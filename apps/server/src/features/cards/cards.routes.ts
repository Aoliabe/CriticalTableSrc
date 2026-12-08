// cards.routes.ts — /card: your public player card, and other people's (as far as they show them to you).
import { Router } from "express";
import type { SendFile } from "../../core/files";
import { bodyOf, fileRoute, requireAuth, route, userOf } from "../../core/http";
import type { CardService } from "./cards.service";

export function cardRoutes({ cards, sendFile }: { cards: CardService; sendFile: SendFile }) {
  const r = Router();
  r.use("/card", requireAuth);

  r.get("/card", route(async (_req, res) => { res.json(await cards.mine(userOf(res))); }, "Could not load your card"));
  r.post("/card", route(async (req, res) => {
    await cards.save(userOf(res), bodyOf(req));
    res.json({ success: true });
  }, "Could not save your card"));

  r.get("/card/:userId", route(async (req, res) => { res.json(await cards.view(userOf(res), req.params.userId)); }, "Could not load the card"));
  r.get("/card/:userId/picture", fileRoute(async (req, res) => {
    await sendFile(res, await cards.pictureFile(userOf(res), req.params.userId));
  }));
  r.get("/card/:userId/characters/:characterId/portrait", fileRoute(async (req, res) => {
    await sendFile(res, await cards.portraitFile(userOf(res), req.params.userId, req.params.characterId));
  }));
  return r;
}
