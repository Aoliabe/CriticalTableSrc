// library.routes.ts
//   /media/…             the library
//   /user/:userId/…      the profile picture, only your own
import { Router } from "express";
import type { SendFile } from "../../core/files";
import { bodyOf, fileRoute, onlySelf, requireAuth, route, userOf } from "../../core/http";
import { notFound } from "../../core/errors";
import { exampleLink } from "../cloud/files";
import type { LibraryService } from "./library.service";

const FAILED = "Internal server error";
const NO_PREVIEW = "Preview failed";

export function libraryRoutes({ library, sendFile }: { library: LibraryService; sendFile: SendFile }) {
  const r = Router();

  r.use("/media", requireAuth);
  r.get("/media/list", route(async (req, res) => { res.json(await library.list(userOf(res), req.query)); }, FAILED));
  r.get("/media/friends", route(async (req, res) => { res.json(await library.friends(userOf(res), req.query)); }, FAILED));
  r.get("/media/public", route(async (req, res) => { res.json(await library.everyone(userOf(res), req.query)); }, FAILED));

  r.post("/media/add", route(async (req, res) => {
    const asset_id = await library.add(userOf(res), bodyOf(req));
    res.json({ success: true, asset_id });               // the table uses it to point at this saved copy
  }, FAILED));
  r.post("/media/delete", route(async (req, res) => {
    await library.remove(userOf(res), bodyOf(req).asset_id);
    res.json({ success: true });
  }, FAILED));
  r.post("/media/updateShareRule", route(async (req, res) => {
    const { asset_id, share_rule } = bodyOf(req);
    await library.share(userOf(res), asset_id, share_rule);
    res.json({ success: true });
  }, FAILED));
  r.post("/media/rename", route(async (req, res) => {
    const { asset_id, title } = bodyOf(req);
    await library.rename(userOf(res), asset_id, title);
    res.json({ success: true });
  }, FAILED));
  r.post("/media/json-kind", route(async (req, res) => {
    const { asset_id, kind } = bodyOf(req);
    await library.markKind(userOf(res), asset_id, kind);
    res.json({ success: true });
  }, FAILED));
  r.post("/media/clone", route(async (req, res) => {
    const b = bodyOf(req), done = await library.clone(userOf(res), b.asset_id, b.copy);
    res.json(done === "done" ? { success: true } : { success: true, [done]: true });
  }, FAILED));

  r.get("/media/link-text", route(async (req, res) => { res.json({ text: await library.linkText(req.query.link) }); }, FAILED));
  r.get("/media/link-kind", route(async (req, res) => { res.json({ kind: await library.linkKind(req.query.link) }); }, FAILED));
  r.get("/media/preview", fileRoute(async (req, res) => {
    await sendFile(res, library.picked(userOf(res), req.query.provider, req.query.link));
  }, NO_PREVIEW));
  // a ready-made file of docs/examples, for the workshops' shelves
  r.get("/media/example/:name", fileRoute(async (req, res) => {
    const link = exampleLink(req.params.name);
    if (!link) throw notFound("No such example");
    await sendFile(res, { owner: userOf(res), provider: "link", link }, { allowJson: true });
  }, NO_PREVIEW));
  r.get("/media/asset/:assetId/preview", fileRoute(async (req, res) => {
    await sendFile(res, await library.saved(userOf(res), req.params.assetId), { allowPdf: true, allowJson: true });
  }, NO_PREVIEW));
  r.get("/media/asset/:assetId/download", fileRoute(async (req, res) => {
    const { file, name } = await library.download(userOf(res), req.params.assetId);
    await sendFile(res, file, { allowPdf: true, allowJson: true, download: name });
  }, "Download failed"));

  // ---------------------------------------------------------------- the profile picture
  r.post("/media/token-crop", route(async (req, res) => {
    await library.framePicture(userOf(res), bodyOf(req));
    res.json({ success: true });
  }, FAILED));
  r.post("/media/token-clear", route(async (_req, res) => {
    await library.clearPicture(userOf(res));
    res.json({ success: true });
  }, FAILED));

  r.use("/user", requireAuth);
  r.param("userId", onlySelf);
  r.get("/user/:userId/token-meta", route(async (_req, res) => { res.json(await library.picture(userOf(res))); }));
  r.get("/user/:userId/token-image", fileRoute(async (_req, res) => {
    await sendFile(res, await library.pictureFile(userOf(res)));
  }, "Error fetching token"));

  return r;
}
