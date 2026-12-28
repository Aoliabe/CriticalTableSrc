// sessionApi.ts — everything the profile asks about sessions, over the socket.
import type { Role, SessionDetails, SessionSummary, TableMode } from "@criticaltable/shared";
import { getLang } from "../../i18n/i18n";
import { request } from "../../shared/socketRequest";
import type { ListPage } from "../../ui/useLoad";
import { socket } from "../socket";

const PAGE = 10;
export const MEMBERS_PAGE = 8;

export async function listSessions(page: number): Promise<ListPage<SessionSummary>> {
  const { sessions, totalPages } = await request(socket, "session:list", { page, limit: PAGE },
    "session:list:success", "session:list:error", d => d.page === page);
  return { rows: sessions, totalPages };
}

/** Every table you're in (invites not answered yet aside). */
export async function myTables(): Promise<SessionSummary[]> {
  const all: SessionSummary[] = [];
  for (let page = 1; page <= 20; page++) {
    const { rows, totalPages } = await listSessions(page);
    all.push(...rows);
    if (page >= totalPages) break;
  }
  return all.filter(s => s.is_member);
}

export const createSession = (name: string, mode: TableMode) =>
  request(socket, "session:create", { name, mode, lang: getLang() }, "session:create:success", "session:create:error");

/** Light to full, never back; only the owner. */
export const makeFull = (session_id: string) =>
  request(socket, "session:makeFull", { session_id }, "session:makeFull:success", "session:makeFull:error", d => d.session_id === session_id);

export const deleteSession = (session_id: string) =>
  request(socket, "session:delete", { session_id }, "session:delete:success", "session:delete:error");

/** Accepts an invitation, or refuses it; refusing also leaves. */
export const answerInvite = (session_id: string, reply: "accept" | "refuse") =>
  request(socket, "session:answerInvite", { session_id, reply }, "session:answerInvite:success", "session:answerInvite:error");

export const sessionDetails = (session_id: string, page: number): Promise<SessionDetails> =>
  request(socket, "session:get_details", { session_id, page, limit: MEMBERS_PAGE },
    "session:details", "session:details:error", d => d.session_id === session_id);

/** An empty date takes it off the schedule. */
/** The date input's time is the browser's own; it goes as the moment it is, so the table sees it in each one's time zone. */
export const moment = (local: string | null) => (local ? new Date(local).toISOString() : null);
export const scheduleSession = (session_id: string, scheduled_at: string) =>
  request(socket, "session:schedule", { session_id, scheduled_at: moment(scheduled_at) }, "session:schedule:success", "session:schedule:error");

export const inviteMember = (session_id: string, display_name: string, role: Role) =>
  request(socket, "session:invite", { session_id, display_name, role }, "session:invite:success", "session:invite:error");

export const changeRole = (session_id: string, user_id: number, role: Role) =>
  request(socket, "session:changeRole", { session_id, user_id, role }, "session:changeRole:success", "session:changeRole:error");

export const removeMember = (session_id: string, user_id: number) =>
  request(socket, "session:removeMember", { session_id, user_id }, "session:changeRole:success", "session:changeRole:error");
