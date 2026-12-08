// access.ts — where someone stands in a session.
import type { Role } from "@criticaltable/shared";
import { Refused, api } from "../../../shared/api";
import { t } from "../../../i18n/i18n";

export type Standing = {
  status: "member" | "pending" | "denied" | "none" | "invited" | "banned";
  sessionName: string; loggedIn: boolean; role?: Role; name?: string; request_id?: string;
  /** a member's person key */
  key?: string;
};

const path = (sessionId: string, rest = "") => `/api/session-access/${encodeURIComponent(sessionId)}${rest}`;

export async function standing(sessionId: string): Promise<Standing> {
  try { return await api.get<Standing>(path(sessionId)); }
  catch (err) {
    throw new Error(err instanceof Refused && err.status === 404
      ? t("door.sessionDoesnTExist") : t("door.couldNotReachServer"));
  }
}
/** `as` in the address: what they ask to join for (to play or to watch), from the Session Finder. */
export const askToJoin = (sessionId: string, name?: string) =>
  api.post<{ status: string; request_id?: string }>(path(sessionId, "/request"), { name, wants: new URLSearchParams(location.search).get("as") ?? undefined });
export const joinByLink = (sessionId: string, token: string, name?: string) =>
  api.post(path(sessionId, "/join-by-link"), { token, name });

const JOINING = "ct-joining";
/** They go to log in from this door. */
export function leaveToLogIn(sessionId: string) {
  try { sessionStorage.setItem(JOINING, sessionId); } catch { /* they'll press the button again */ }
}
/** They're back from there; true only once. */
export function backToJoin(sessionId: string): boolean {
  try {
    const was = sessionStorage.getItem(JOINING);
    sessionStorage.removeItem(JOINING);
    return was === sessionId;
  } catch { return false; }
}

/** The invite link this page was opened with. */
export const inviteToken = () => new URLSearchParams(location.search).get("invite");
/** Out of the address bar, once it has been used. */
export function dropInviteToken() {
  const u = new URL(location.href);
  if (!u.searchParams.has("invite")) return;
  u.searchParams.delete("invite");
  history.replaceState(null, "", u.pathname + u.search);
}
