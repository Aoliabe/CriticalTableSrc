// friends.routes.ts — everything here is about the caller, whatever ids the page sends along.
import { Router } from "express";
import { bodyOf, onlySelf, requireAuth, route, userOf } from "../../core/http";
import type { FriendService } from "./friends.service";

export function friendRoutes({ friends }: { friends: FriendService }) {
  const r = Router();
  r.use(requireAuth);
  r.param("userId", onlySelf);

  for (const [path, which] of [["/:userId", "friends"], ["/outgoing/:userId", "outgoing"], ["/incoming/:userId", "incoming"], ["/blocked/:userId", "blocked"]] as const)
    r.get(path, route(async (req, res) => { res.json(await friends.list(which, userOf(res), req.query)); },
      "Internal error fetching friends"));

  r.get("/search/:userId", route(async (req, res) => {
    res.json({ friends: await friends.toInvite(userOf(res), req.query.q, req.query.session_id) });
  }, "Internal error searching friends"));

  r.post("/request-by-name", route(async (req, res) => {
    res.json({ message: await friends.request(userOf(res), bodyOf(req).friendName) });
  }, "Internal error sending friend request"));

  r.post("/cancel", route(async (req, res) => {
    await friends.cancel(userOf(res), bodyOf(req).friendIds);
    res.json({ message: "Friend requests canceled" });
  }, "Internal error canceling requests"));

  r.post("/respond", route(async (req, res) => {
    await friends.respond(userOf(res), bodyOf(req).requests);
    res.json({ message: "Friend requests updated" });
  }, "Internal error responding to requests"));

  r.post("/unfriend", route(async (req, res) => {
    await friends.end(userOf(res), bodyOf(req).friend_id);
    res.json({ success: true });
  }, "Internal server error"));

  r.post("/block", route(async (req, res) => {
    const { user_id, name } = bodyOf(req);
    await friends.block(userOf(res), { user_id, name });
    res.json({ success: true });
  }, "Internal server error"));

  r.post("/unblock", route(async (req, res) => {
    await friends.unblock(userOf(res), bodyOf(req).user_id);
    res.json({ success: true });
  }, "Internal server error"));

  return r;
}
