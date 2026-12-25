// maps.sockets.ts — the events about the list of maps.
import { lookAt } from "../../core/live";
import { answer, seatOf, type AppSocket } from "../../core/socket";
import type { NameOf } from "../accounts/names";
import type { MapService } from "./maps.service";

export function mapSockets({ maps, nameOf }: { maps: MapService; nameOf: NameOf }) {
  return (socket: AppSocket) => {
    async function look(id: unknown) {
      const seat = seatOf(socket), map = await maps.find(seat, id);
      lookAt(socket, map);
      socket.emit("map:enter", await maps.state(seat!.sessionId, seat!.role, seat!.who, map));
    }

    socket.on("map:look", ({ map }, ack) => answer(ack, "Could not open the map", () => look(map)));
    socket.on("map:add", (raw, ack) => answer(ack, "Could not add the map", async () => look(await maps.add(seatOf(socket), raw))));
    socket.on("map:rename", ({ map, name }, ack) => answer(ack, "Could not save it", () => maps.rename(seatOf(socket), map, name)));
    socket.on("map:move", ({ map, before }, ack) => answer(ack, "Could not save it", () => maps.move(seatOf(socket), map, before)));
    socket.on("map:copy", ({ map }, ack) => answer(ack, "Could not copy the map", () => maps.copy(seatOf(socket), map)));
    socket.on("map:export", ({ map }, ack) => void maps.exportScene(seatOf(socket), map)
      .then(scene => ack?.({ ok: true, scene }), err => answer(ack, "Could not save the scene", () => { throw err; })));
    socket.on("map:import", ({ scene }, ack) => answer(ack, "Could not load the scene", async () => look(await maps.importScene(seatOf(socket), scene, (await nameOf(socket)) || "Someone"))));
    socket.on("map:remove", ({ map }, ack) => answer(ack, "Could not delete the map", () => maps.remove(seatOf(socket), map)));
    socket.on("map:light", ({ light }, ack) => answer(ack, "Could not save it", () => maps.light(seatOf(socket), light)));
    socket.on("map:lights", ({ lights }, ack) => answer(ack, "Could not save it", () => maps.lights(seatOf(socket), lights)));
    socket.on("map:show", ({ map, tokens, at }, ack) => answer(ack, "Could not show the map", () => maps.show(seatOf(socket), map, tokens, at)));
    socket.on("picture:add", (raw, ack) => answer(ack, "Could not add the map", () => maps.addPicture(seatOf(socket), raw)));
    socket.on("picture:update", ({ id, patch, map }, ack) => answer(ack, "Could not save it", () => maps.changePicture(seatOf(socket), id, patch, map)));
    socket.on("picture:move", ({ id, before }, ack) => answer(ack, "Could not save it", () => maps.movePicture(seatOf(socket), id, before)));
    socket.on("picture:remove", ({ id }, ack) => answer(ack, "Could not delete the map", () => maps.removePicture(seatOf(socket), id)));
    socket.on("wall:add", ({ walls }, ack) => answer(ack, "Could not save the walls", () => maps.addWalls(seatOf(socket), walls)));
    socket.on("wall:door", ({ id, ...door }, ack) => answer(ack, "Could not change the door", () => maps.door(seatOf(socket), id, door)));
    socket.on("wall:remove", ({ ids }, ack) => answer(ack, "Could not save the walls", () => maps.removeWalls(seatOf(socket), ids)));
    socket.on("scene:entrance", ({ at }, ack) => answer(ack, "Could not save it", () => maps.entrance(seatOf(socket), at)));
    socket.on("scene:exits", ({ exits }, ack) => answer(ack, "Could not save it", () => maps.exits(seatOf(socket), exits)));
    socket.on("token:send", ({ id, map, at }, ack) => answer(ack, "Could not move the token", () => maps.send(seatOf(socket), id, map, at)));
  };
}
