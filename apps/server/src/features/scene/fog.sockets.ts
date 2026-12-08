// fog.sockets.ts — the events about the fog of war.
import { answer, quietly, seatOf, type AppSocket } from "../../core/socket";
import type { FogService } from "./fog.service";

export function fogSockets({ fog }: { fog: FogService }) {
  return (socket: AppSocket) => {
    socket.on("fog:get", () => quietly(async () => { for (const d of await fog.get(seatOf(socket))) socket.emit("fog:state", d); }));
    socket.on("fog:draw", ({ op }, ack) => answer(ack, "Could not draw the fog", () => fog.draw(seatOf(socket), op)));
    socket.on("fog:undo", (d, ack) => answer(ack, "Could not undo it", () => fog.undo(seatOf(socket), d?.layer)));
  };
}
