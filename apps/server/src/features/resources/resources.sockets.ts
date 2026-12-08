// resources.sockets.ts — the events about resources.
import { answer, quietly, whoIs, type AppSocket } from "../../core/socket";
import type { ResourceService } from "./resources.service";

export function resourceSockets({ resources }: { resources: ResourceService }) {
  return (socket: AppSocket) => {
    socket.on("resources:list", ({ session_id }) => quietly(async () => {
      socket.emit("resources:data", { session_id, resources: await resources.list(session_id, whoIs(socket)) });
    }));

    socket.on("resources:save", ({ session_id, resources: list }, ack) =>
      answer(ack, "Could not save the resources", () => resources.save(session_id, whoIs(socket), list)));
  };
}
