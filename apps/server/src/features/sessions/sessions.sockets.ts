// sessions.sockets.ts — the events about sessions, their members and the way in.
import { waitAtDoor } from "../../core/live";
import { answer, attempt, quietly, whoIs, type AppSocket } from "../../core/socket";
import type { JoiningService } from "./joining.service";
import type { MemberService } from "./members.service";
import type { SessionService } from "./sessions.service";

const UUID = /^[0-9a-f-]{36}$/i;

export function sessionSockets({ sessions }: { sessions: SessionService }) {
  return (socket: AppSocket) => {
    const me = () => socket.data.userId as number;     // the gate lets only accounts send these (and guests get_details)

    socket.on("session:create", ({ name, mode, lang }) => attempt(socket, "session:create:error", "Could not create the session", async () => {
      socket.emit("session:create:success", await sessions.create(me(), name, mode, lang));
    }));

    socket.on("session:makeFull", ({ session_id }) => attempt(socket, "session:makeFull:error", "Could not change the mode", async () => {
      await sessions.makeFull(me(), session_id);
      socket.emit("session:makeFull:success", { session_id });
    }));

    socket.on("session:list", asked => attempt(socket, "session:list:error", "Could not load your sessions", async () => {
      socket.emit("session:list:success", await sessions.list(me(), asked));
    }));

    socket.on("session:get_details", ({ session_id, ...asked }) =>
      attempt(socket, "session:details:error", "Could not load the session details", async () => {
        socket.emit("session:details", await sessions.details(session_id, whoIs(socket), asked));
      }));

    socket.on("session:schedule", ({ session_id, scheduled_at }) =>
      attempt(socket, "session:schedule:error", "Could not save the date", async () => {
        await sessions.schedule(me(), session_id, scheduled_at);
        socket.emit("session:schedule:success", { session_id });
      }));

    socket.on("session:delete", ({ session_id }) => attempt(socket, "session:delete:error", "Could not delete the session", async () => {
      await sessions.remove(me(), session_id);
      socket.emit("session:delete:success", { session_id });
    }));
  };
}

export function memberSockets({ members }: { members: MemberService }) {
  return (socket: AppSocket) => {
    const me = () => socket.data.userId as number;

    // ---------------------------------------------------------------- from the profile page
    socket.on("session:invite", ({ session_id, display_name, role }) =>
      attempt(socket, "session:invite:error", "Could not send the invitation", async () => {
        await members.invite(me(), session_id, display_name, role);
        socket.emit("session:invite:success", { session_id });
      }));

    socket.on("session:answerInvite", ({ session_id, reply }) =>
      attempt(socket, "session:answerInvite:error", "Could not save your answer", async () => {
        if (reply === "accept") await members.acceptInvitation(me(), session_id);
        else await members.leave(me(), session_id);
        socket.emit("session:answerInvite:success", { session_id });
      }));

    socket.on("session:changeRole", ({ session_id, user_id, role }) =>
      attempt(socket, "session:changeRole:error", "Could not change the role", async () => {
        if (role === "owner") await members.handOver(me(), session_id, user_id);
        else await members.setRole(me(), session_id, `u:${user_id}`, role);
        socket.emit("session:changeRole:success");
      }));

    socket.on("session:removeMember", ({ session_id, user_id }) =>
      attempt(socket, "session:changeRole:error", "Could not remove this member", async () => {
        await members.remove(me(), session_id, user_id);
        socket.emit("session:changeRole:success");
      }));

    // ---------------------------------------------------------------- at the table
    socket.on("members:list", ({ session_id }) => quietly(async () => {
      socket.emit("members:data", { members: await members.list(session_id, whoIs(socket)) });
    }));

    socket.on("members:setRole", ({ session_id, key, role }) =>
      attempt(socket, "members:error", "Could not change the role", () => members.setRole(me(), session_id, key, role)));

    socket.on("members:ban", ({ session_id, key }) =>
      attempt(socket, "members:error", "Could not ban this member", () => members.ban(me(), session_id, key)));
  };
}

export function joiningSockets({ joining }: { joining: JoiningService }) {
  return (socket: AppSocket) => {
    const me = () => socket.data.userId as number;

    // someone waiting at the door listens for their own decision (sent by access:decide)
    socket.on("access:watch", ({ request_id }) => {
      if (typeof request_id === "string" && UUID.test(request_id)) waitAtDoor(socket, request_id);
    });

    socket.on("access:list", ({ session_id }) => quietly(async () => {
      socket.emit("access:pending", await joining.pending(me(), session_id));
    }));

    socket.on("access:decide", ({ request_id, approve, role }) =>
      attempt(socket, "access:error", "Could not save the decision", () => joining.decide(me(), request_id, !!approve, role)));

    // ---------------------------------------------------------------- invite links
    const sendLinks = async (session_id: string) =>
      socket.emit("invite:links", { session_id, links: await joining.links(me(), session_id) });

    socket.on("invite:list", ({ session_id }) => quietly(() => sendLinks(session_id)));

    socket.on("invite:create", ({ session_id, role, days }) =>
      attempt(socket, "invite:error", "Could not create the link", async () => {
        socket.emit("invite:created", await joining.createLink(me(), session_id, role, days));
        await sendLinks(session_id);
      }));

    socket.on("invite:email", ({ session_id, role, days, to, lang }, ack) =>
      answer(ack, "Could not send the invite", async () => {
        await joining.emailLink(me(), session_id, role, days, to, lang);
        await sendLinks(session_id);
      }));

    socket.on("invite:revoke", ({ session_id, token }) =>
      attempt(socket, "invite:error", "Could not turn off the link", async () => {
        await joining.revokeLink(me(), session_id, token);
        await sendLinks(session_id);
      }));
  };
}
