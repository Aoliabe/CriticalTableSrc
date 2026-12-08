// drawings.sockets.ts — the events about drawing on the map; and rulers and pings, which are only passed on.
import { canDraw, cleanColor, cleanPath, cleanPoint, runsTable, type ServerToClientEvents } from "@criticaltable/shared";
import { otherRunners, others } from "../../core/live";
import { createPace } from "../../core/pace";
import { answer, quietly, seatOf, type AppSocket, type Seat } from "../../core/socket";
import { forbidden } from "../../core/errors";
import type { NameOf } from "../accounts/names";
import type { DrawingService } from "./drawings.service";

const CORNERS = 30;

export function drawingSockets({ drawings, nameOf }: { drawings: DrawingService; nameOf: NameOf }) {
  return (socket: AppSocket) => {
    const pings = createPace(8, 5000), rulers = createPace(40, 2000), drawn = createPace(40, 10_000);
    const name = async () => (await nameOf(socket)) || "Someone";
    function player(): Seat {
      const seat = seatOf(socket);
      if (!seat || !canDraw(seat.role)) throw forbidden("Spectators can't do that");
      return seat;
    }
    /** The others on that map; what's secret only reaches those who run the table. */
    const pass = (seat: Seat, secret: unknown) => (secret === true && runsTable(seat.role) ? otherRunners : others)(socket, seat);

    socket.on("draw:add", ({ drawing }, ack) => answer(ack, "Could not draw it", async () => { drawn(); await drawings.add(seatOf(socket), drawing, await name()); }));
    socket.on("draw:move", ({ id, points, token }, ack) => answer(ack, "Could not move it", () => drawings.move(seatOf(socket), id, points, token)));
    socket.on("draw:get", () => quietly(async () => { socket.emit("draw:all", { drawings: await drawings.list(seatOf(socket)) }); }));
    socket.on("area:inside", ({ area, tokens }, ack) => answer(ack, "Could not tell who is in it", () => drawings.inside(seatOf(socket), area, tokens)));
    socket.on("draw:remove", ({ id }, ack) => answer(ack, "Could not take it away", () => drawings.remove(seatOf(socket), id)));
    socket.on("draw:clear", ({ all }, ack) => answer(ack, "Could not clear it", () => drawings.clear(seatOf(socket), all === true)));

    socket.on("tool:ruler", ({ points, color, secret }) => quietly(async () => {
      const seat = player(), path = cleanPath(points, CORNERS);
      if (path.length) rulers();                                 // that it's gone always goes through
      const told: Parameters<ServerToClientEvents["tool:ruled"]>[0] = { key: socket.id, points: path, who: await name(), color: cleanColor(color) };
      pass(seat, path.length ? secret : false).emit("tool:ruled", told);
    }));
    socket.on("tool:ping", ({ at, color, look }) => quietly(async () => {
      const seat = player(), point = cleanPoint(at);
      if (!point) return;
      pings();
      others(socket, seat).emit("tool:pinged", { at: point, who: await name(), color: cleanColor(color), ...(look === true && runsTable(seat.role) ? { look: true } : {}) });
    }));
  };
}
