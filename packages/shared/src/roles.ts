// Who's who at a table, and who may do what. The backend enforces these rules; the pages use the same ones to
// decide what to show, so they can't disagree.
import type { Token } from "./tokens";

export const ROLES = ["owner", "admin", "master", "player", "spectator"] as const;
export type Role = (typeof ROLES)[number];
/** A role that may be missing (a stranger) or come from outside. */
type AnyRole = string | null | undefined;

/** Someone at the table; `k` is their key (see personKey). */
export type Member = { k: string; name: string; role: Role; guest: number };
/** Someone waiting at the door. */
/** What someone asks to join for, from the Session Finder. */
export const JOIN_WANTS = ["player", "spectator"] as const;
export type JoinWants = (typeof JOIN_WANTS)[number];
/** `wants`: null when they didn't say (a plain link to the table). */
export type JoinRequest = { request_id: string; name: string; guest: boolean; wants: JoinWants | null };
export type InviteLink = { token: string; role: Role; expires_at: string | null; uses: number };

/** A logged-in user or a guest. */
export type Identity = { userId?: number; guest?: { id: string; name: string } };

/** How a person is written down on tokens and messages: "u:<userId>", "g:<guestId>", or "" for nobody. */
export const personKey = (who: Identity) =>
  who.userId ? `u:${who.userId}` : who.guest ? `g:${who.guest.id}` : "";

/** Who a key belongs to; a guest's name isn't in it. */
export const identityOf = (key: string): Identity =>
  key.startsWith("u:") ? { userId: Number(key.slice(2)) } : key.startsWith("g:") ? { guest: { id: key.slice(2), name: "" } } : {};

// ---------------------------------------------------------------- groups of roles
const isOneOf = (roles: readonly string[]) => (r: AnyRole): boolean => !!r && roles.includes(r);

/** Manages people: invitations, roles, the schedule. */
export const isManager = isOneOf(["owner", "admin"]);
/** Runs the game: any token, the grid, the resources, every sheet. */
export const runsTable = isOneOf(["owner", "admin", "master"]);
/** Takes part: own tokens. Spectators only watch. */
export const plays = isOneOf(["owner", "admin", "master", "player"]);

// ---------------------------------------------------------------- what each may do
export const canAddTokens = plays;
export const canChangeMap = runsTable;
export const canEditGrid = runsTable;
export const canManageFog = runsTable;
export const canEditResources = runsTable;
export const canShareSheets = runsTable;
export const seesEverySheet = runsTable;

/** Those who run the table change any token; players only their own. */
export const canEditToken = (role: AnyRole, key: string, token: Pick<Token, "owner">) =>
  runsTable(role) || (role === "player" && token.owner === key);

/** Players and spectators never get what's hidden. */
export const seesHidden = runsTable;
/** Who may take messages and rolls off the table's chat. */
export const canEraseChat = runsTable;
/** Hidden, or under the fog. */
export const unseen = (token: Pick<Token, "hidden" | "fogged">) => !!(token.hidden || token.fogged);
export const sees = (role: AnyRole, token: Pick<Token, "hidden" | "fogged">) => !unseen(token) || seesHidden(role);

/** Whoever runs the table hides and reveals tokens, except those of players (and of spectators who used to play). */
export const canHide = (role: AnyRole, ownerRole: AnyRole) => runsTable(role) && (!ownerRole || runsTable(ownerRole));

/** What an invitation or an invite link can give (in the order menus show them). */
export const INVITE_ROLES = ["player", "master", "spectator"] as const satisfies readonly Role[];
export const isInviteRole = isOneOf(INVITE_ROLES);

/** The roles `my` may give to someone. Only the owner makes admins, and never of a guest. */
export function grantableRoles(my: AnyRole, guest = false): Role[] {
  if (!isManager(my)) return [];
  return my === "owner" && !guest ? [...INVITE_ROLES, "admin"] : [...INVITE_ROLES];
}

/** May `my` take `target` off the list? Also someone who isn't in (any more): that takes back an invitation, or lifts a ban. */
export function mayRemove(my: AnyRole, target: AnyRole): boolean {
  return isManager(my) && target !== "owner" && !(my === "admin" && target === "admin");
}

/** May `my` act on `target`, optionally setting `next`? Nobody touches the owner; admins don't touch admins. */
export function mayChange(my: AnyRole, target: AnyRole, next?: string): boolean {
  if (!isManager(my) || !target || target === "owner") return false;
  if (my === "admin" && target === "admin") return false;
  return next === undefined || isOneOf(grantableRoles(my))(next);
}
