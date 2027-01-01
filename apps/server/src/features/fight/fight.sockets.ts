// fight.sockets.ts — the events about the turn order and effects.
import { personKey, type ChatMessage } from "@criticaltable/shared";
import { createPace } from "../../core/pace";
import { answer, mapAt, quietly, seatOf, whoIs, type AppSocket } from "../../core/socket";
import type { NameOf } from "../accounts/names";
import type { UndoService } from "../undo/undo.service";
import type { FightService, Said } from "./fight.service";

export type FightEvents = {
  fight: FightService;
  nameOf: NameOf;
  /** keeps what a change did, to undo it */
  log: Pick<UndoService, "watch">;
  /** puts a message in the chat */
  post(sessionId: string, message: Omit<ChatMessage, "id" | "at">): Promise<unknown>;
};

export function fightSockets({ fight, nameOf, log, post }: FightEvents) {
  return (socket: AppSocket) => {
    const pace = createPace(20, 4000);            // what it says in the chat
    const say = async (work: () => Promise<Said>) => {
      pace();
      const said = await work();
      const seat = seatOf(socket)!;
      await post(seat.sessionId, { ...said, author: personKey(seat.who), name: (await nameOf(socket)) || "Someone", mentions: [] });
    };

    /** An effect by hand, on that token. */
    const kept = <T>(token: string, work: () => Promise<T>) => log.watch(seatOf(socket), () => nameOf(socket), { token, effects: true }, work);

    socket.on("fight:get", ({ session_id }) => quietly(async () => {
      socket.emit("fight:state", await fight.get(session_id, whoIs(socket), mapAt(socket, session_id)));
    }));
    socket.on("fight:roll", ({ id, roll }, ack) => answer(ack, "Could not roll", () => say(() => fight.roll(seatOf(socket), id, roll))));
    socket.on("fight:set", ({ id, init }, ack) => answer(ack, "Could not save it", () => fight.setInit(seatOf(socket), id, init)));
    socket.on("fight:react", ({ id }, ack) => answer(ack, "Could not spend the reaction", () => fight.react(seatOf(socket), id)));
    socket.on("fight:move", ({ id, before }, ack) => answer(ack, "Could not save it", () => fight.move(seatOf(socket), id, before)));
    socket.on("fight:remove", ({ id }, ack) => answer(ack, "Could not save it", () => fight.remove(seatOf(socket), id)));
    socket.on("fight:next", ({ turn }, ack) => answer(ack, "Could not end the turn", () => fight.next(seatOf(socket), turn)));
    socket.on("fight:back", ({ turn }, ack) => answer(ack, "Could not go back", () => fight.back(seatOf(socket), turn)));
    socket.on("fight:end", (_, ack) => answer(ack, "Could not end it", () => fight.end(seatOf(socket))));

    socket.on("effect:add", ({ id, name, turns, hold, vars, texts }, ack) =>
      answer(ack, "Could not add the effect", () => say(() => kept(id, () => fight.addEffect(seatOf(socket), id, name, turns, hold, { vars, texts })))));
    socket.on("effect:remove", ({ id, effect }, ack) =>
      answer(ack, "Could not remove the effect", () => kept(id, () => fight.removeEffect(seatOf(socket), id, effect))));
    socket.on("effect:count", ({ id, effect, by }, ack) =>
      answer(ack, "Could not change the effect", () => kept(id, () => fight.countEffect(seatOf(socket), id, effect, by))));
    socket.on("effect:use", ({ id, name, n, per }, ack) =>
      answer(ack, "Could not use it", () => kept(id, () => fight.use(seatOf(socket), id, name, n, per))));
  };
}
