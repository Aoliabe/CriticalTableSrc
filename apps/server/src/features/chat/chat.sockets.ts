// chat.sockets.ts — the events about the chat.
import { createPace } from "../../core/pace";
import { answer, quietly, seatOf, whoIs, type AppSocket } from "../../core/socket";
import type { NameOf } from "../accounts/names";
import type { ChatService } from "./chat.service";
import type { TargetService } from "./targets.service";

const BURST = 6;            // messages…
const BURST_MS = 4000;      // …per this many ms, per open window

export function chatSockets({ chat, targets, nameOf }: { chat: ChatService; targets: TargetService; nameOf: NameOf }) {
  return (socket: AppSocket) => {
    const pace = createPace(BURST, BURST_MS);

    socket.on("chat:history", ({ session_id }) => quietly(async () => {
      socket.emit("chat:history", { messages: await chat.history(session_id, whoIs(socket)) });
    }));

    socket.on("chat:attack", (attack, ack) => answer(ack, "Could not roll", () => chat.attack(seatOf(socket), attack, pace, () => nameOf(socket))));
    socket.on("chat:damage", (damage, ack) => answer(ack, "Could not roll", () => chat.damage(seatOf(socket), damage, pace, () => nameOf(socket))));
    socket.on("chat:outside", (d, ack) => answer(ack, "Could not roll", () => chat.outside(seatOf(socket), (d ?? {}) as Record<string, unknown>, pace, () => nameOf(socket))));
    socket.on("chat:target", (d, ack) => answer(ack, "Could not roll", () => targets.roll(seatOf(socket), (d ?? {}) as Record<string, unknown>, pace, () => nameOf(socket))));
    socket.on("sheet:spend", (d, ack) => answer(ack, "Could not use it", () => targets.spend(seatOf(socket), d ?? {}, pace, () => nameOf(socket))));
    socket.on("chat:armor", (d, ack) => answer(ack, "Could not spend the armor", () => targets.armor(seatOf(socket), d ?? {})));
    socket.on("chat:saved", (d, ack) => answer(ack, "Could not mark the save", () => targets.saved(seatOf(socket), d ?? {})));
    socket.on("chat:save", (d, ack) => answer(ack, "Could not roll the save", () => targets.answer(seatOf(socket), d ?? {}, pace)));
    socket.on("chat:oppose", (d, ack) => answer(ack, "Could not roll it", () => targets.oppose(seatOf(socket), d ?? {}, pace)));
    socket.on("chat:react", (d, ack) => answer(ack, "Could not use it", () => targets.react(seatOf(socket), d ?? {})));
    socket.on("chat:take", (d, ack) => answer(ack, "Could not take it", () => targets.take(seatOf(socket), d ?? {})));
    socket.on("chat:reroll", (d, ack) => answer(ack, "Could not roll it again", () => targets.reroll(seatOf(socket), d ?? {}, pace)));
    socket.on("area:enter", (d, ack) => answer(ack, "Could not reach that token", () => targets.enter(seatOf(socket), d ?? {})));
    socket.on("chat:apply", (d, ack) => answer(ack, "Could not change the roll", () => targets.set(seatOf(socket), d ?? {})));
    socket.on("chat:remove", (message, ack) => answer(ack, "Could not erase the message", () => chat.remove(seatOf(socket), message ?? {})));
    socket.on("chat:send", (message, ack) => answer(ack, "Could not send the message", () => chat.say(seatOf(socket), message, pace, () => nameOf(socket))));
  };
}
