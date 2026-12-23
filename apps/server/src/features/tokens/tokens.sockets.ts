// tokens.sockets.ts — the events about tokens.
import { otherRunners, type Live } from "../../core/live";
import { answer, mapAt, quietly, seatOf, whoIs, type AppSocket } from "../../core/socket";
import type { NameOf } from "../accounts/names";
import type { SightService } from "../scene/sight.service";
import type { TokenService } from "./tokens.service";
import type { TokenViews } from "./tokens.view";

export type TokenEvents = {
  tokens: TokenService;
  views: TokenViews;
  sight: Pick<SightService, "check" | "knowers">;
  live: Live;
  nameOf: NameOf;
};

export function tokenSockets({ tokens, views, sight, live, nameOf }: TokenEvents) {
  return (socket: AppSocket) => {
    socket.on("token:list", ({ session_id }) => quietly(async () => {
      socket.emit("token:all", { tokens: await tokens.list(session_id, whoIs(socket), mapAt(socket, session_id)) });
    }));

    socket.on("token:add", (raw, ack) => answer(ack, "Could not add the token", async () => {
      const seat = seatOf(socket);
      const { scene, token } = await tokens.add(seat, raw);
      live.onMap(seat!.sessionId, scene.id).toRunners.emit("token:added", token);
      await sight.check(seat!.sessionId, scene).finish();
    }));

    socket.on("token:update", ({ id, patch }, ack) => answer(ack, "Could not save the token", async () => {
      const seat = seatOf(socket);
      const { changes, scene, token } = await tokens.update(seat, id, patch), { sessionId, mapId } = seat!;
      if (await views.settle(sessionId, token, changes)) socket.emit("token:updated", { id, patch: { down: changes.down } });      // saved with the rest
      if (changes.owner !== undefined) socket.emit("token:updated", { id, patch: changes });
      if (changes.sizeGave) socket.emit("token:updated", { id, patch: { size: token.size, sizeName: token.sizeName, res: token.res, sizeGave: token.sizeGave, sizeTook: token.sizeTook } });      // what its size lends is worked out here
      if (changes.fogged !== undefined) socket.emit("token:updated", { id, patch: { fogged: changes.fogged } });      // whoever moved it doesn't know
      otherRunners(socket, seat!).emit("token:updated", { id, patch: changes });
      const seen = sight.check(sessionId, scene);
      await views.tellPlayers(sessionId, mapId, token, changes, p => p.id === socket.id || seen.isNew(p.key, id));
      await seen.finish();
      if (changes.down) await views.downed(sessionId, mapId, token);
    }));

    socket.on("token:remove", ({ id }, ack) => answer(ack, "Could not remove the token", async () => {
      const seat = seatOf(socket);
      const scene = await tokens.remove(seat, id);
      if (!scene) return;
      live.onMap(seat!.sessionId, scene.id).toRunners.emit("token:removed", { id });
      await sight.check(seat!.sessionId, scene).finish();
    }));

    socket.on("token:measure", ({ id, points }) => quietly(async () => {
      const seat = seatOf(socket);
      const { token, points: clean } = await tokens.measure(seat, id, points), told = { id, points: clean, who: await nameOf(socket) };
      otherRunners(socket, seat!).emit("token:measured", told);
      for (const p of sight.knowers(seat!.sessionId, seat!.mapId, token.id)) if (p.id !== socket.id) p.emit("token:measured", told);
    }));
  };
}
