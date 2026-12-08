// music.sockets.ts — the music of a table: what plays, and the list of those who run it.
import { answer, quietly, seatOf, whoIs, type AppSocket } from "../../core/socket";
import type { MusicService } from "./music.service";

export function musicSockets({ music }: { music: MusicService }) {
  return (socket: AppSocket) => {
    const seat = () => seatOf(socket);
    socket.on("music:get", ({ session_id }) => quietly(async () => {
      const { music: now, tracks } = await music.get(session_id, whoIs(socket));
      if (tracks) socket.emit("music:tracks", { tracks });
      socket.emit("music:state", now);
    }));
    socket.on("music:add", (d, ack) => answer(ack, "Could not add the music", () => music.add(seat(), d)));
    socket.on("music:rename", ({ track, title }, ack) => answer(ack, "Could not rename it", () => music.rename(seat(), track, title)));
    socket.on("music:move", ({ track, before }, ack) => answer(ack, "Could not move it", () => music.move(seat(), track, before)));
    socket.on("music:remove", ({ track }, ack) => answer(ack, "Could not delete it", () => music.remove(seat(), track)));
    socket.on("music:play", ({ track }, ack) => answer(ack, "Could not play it", () => music.play(seat(), track)));
    socket.on("music:pause", (_d, ack) => answer(ack, "Could not pause it", () => music.pause(seat())));
    socket.on("music:stop", (_d, ack) => answer(ack, "Could not stop it", () => music.stop(seat())));
    socket.on("music:seek", ({ position }, ack) => answer(ack, "Could not go there", () => music.seek(seat(), position)));
    socket.on("music:skip", ({ back }, ack) => answer(ack, "Could not go there", () => music.skip(seat(), back === true)));
    socket.on("music:set", (d, ack) => answer(ack, "Could not save it", () => music.set(seat(), d)));
  };
}
