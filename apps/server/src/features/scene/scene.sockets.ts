// scene.sockets.ts — sitting down at a table; its map and its grid.
import { personKey } from "@criticaltable/shared";
import { others, sitDown } from "../../core/live";
import { answer, attempt, quietly, seatOf, whoIs, type AppSocket } from "../../core/socket";
import type { Access } from "../sessions/access";
import type { SessionService } from "../sessions/sessions.service";
import type { MapService } from "./maps.service";
import type { SightService } from "./sight.service";
import type { SceneService } from "./scene.service";

export type SceneEvents = {
  scene: SceneService; maps: MapService; sight: Pick<SightService, "know">; access: Access; sessions: Pick<SessionService, "mode">;
  /** someone came to a table, or left it */
  played(userId: number, sessionId: string): Promise<void>;
};

export function sceneSockets({ scene, maps, sight, access, sessions, played }: SceneEvents) {
  return (socket: AppSocket) => {
    /** Only an order in a list: a failure (the server stopping…) is nobody's problem. */
    const mark = () => {
      const { userId, sessionId } = socket.data;
      if (userId && sessionId) played(userId, sessionId).catch(() => {});
    };
    socket.on("disconnect", mark);

    socket.on("room:join", async ({ session_id, map: wanted }) => {
      if (!session_id) return;
      const role = await access.roleOf(session_id, whoIs(socket));
      if (!role) return void socket.emit("room:denied", { session_id });
      const map = await maps.place(session_id, role, wanted);
      sight.know(session_id, personKey(whoIs(socket)), role);
      sitDown(socket, session_id, role, map);
      mark();
      socket.emit("session:mode", { session_id, mode: (await sessions.mode(session_id)) ?? "full" });
      socket.emit("map:enter", await maps.state(session_id, role, whoIs(socket), map));
      socket.emit("system:state", { system: await scene.system(session_id) });
      const list = await maps.list(session_id, role);
      if (list) socket.emit("map:list", list);
    });

    socket.on("grid:confirm", raw => attempt(socket, "grid:confirm:error", "Could not save the grid", async () => {
      const seat = seatOf(socket);
      const grid = await scene.setGrid(seat, raw);
      others(socket, seat!).emit("grid:update", grid);
      socket.emit("grid:confirm:success", { message: "Grid shared", grid });
    }));

    socket.on("settings:get", ({ session_id }) => quietly(async () => {
      socket.emit("settings:state", await scene.settings(session_id, whoIs(socket)));
    }));
    socket.on("settings:set", (d, ack) => answer(ack, "Could not save it", () => scene.choose(seatOf(socket), d)));

    socket.on("asset:source", ({ assetId, lib }) => scene.rememberSource(seatOf(socket), assetId, lib));
  };
}
