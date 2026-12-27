// undo.sockets.ts — the events about the last changes.
import { answer, quietly, seatOf, type AppSocket } from "../../core/socket";
import type { UndoService } from "./undo.service";

export function undoSockets({ log }: { log: UndoService }) {
  return (socket: AppSocket) => {
    socket.on("log:get", () => quietly(async () => { socket.emit("log:state", { entries: await log.list(seatOf(socket)) }); }));
    socket.on("log:undo", ({ id }, ack) => answer(ack, "Could not undo it", () => log.set(seatOf(socket), id, false)));
    socket.on("log:redo", ({ id }, ack) => answer(ack, "Could not redo it", () => log.set(seatOf(socket), id, true)));
  };
}
