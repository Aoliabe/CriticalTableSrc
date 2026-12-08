// scene.routes.ts — a file that's on a table, fetched from its owner's library (Google Drive, OneDrive or a link).
import { Router } from "express";
import type { SendFile } from "../../core/files";
import { fileRoute, identify, paramOf } from "../../core/http";
import type { SceneService } from "./scene.service";

export function sceneRoutes({ scene, sendFile }: { scene: SceneService; sendFile: SendFile }) {
  const r = Router();
  r.get("/session-asset/:sessionId/:assetId", fileRoute(async (req, res) => {
    await sendFile(res, await scene.fileOf(paramOf(req, "sessionId"), identify(req), paramOf(req, "assetId")), { allowPdf: true });
  }, "Could not fetch the file"));
  return r;
}
