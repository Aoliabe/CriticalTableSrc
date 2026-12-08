// access.ts — the question every feature asks: what is this person at this table?
import { isManager, type Identity, type Role } from "@criticaltable/shared";
import { textOf } from "../../core/clean";
import { forbidden } from "../../core/errors";

export type Access = {
  /** Their role, or null for someone who doesn't belong. */
  roleOf(sessionId: unknown, who: Identity): Promise<Role | null>;
  /** Their role; refuses someone who doesn't belong. */
  belongs(sessionId: unknown, who: Identity): Promise<Role>;
  /** Their role; refuses anyone but the owner and the admins. */
  manages(sessionId: unknown, userId: number | undefined): Promise<Role>;
};

type Roles = {
  userRole(sessionId: string, userId: number): Promise<Role | null>;
  guestRole(sessionId: string, guestId: string): Promise<Role | null>;
};

export function createAccess(members: Roles): Access {
  const access: Access = {
    async roleOf(session, who) {
      const sessionId = textOf(session);
      if (!sessionId) return null;
      if (who.userId) return members.userRole(sessionId, who.userId);
      return who.guest ? members.guestRole(sessionId, who.guest.id) : null;
    },
    async belongs(sessionId, who) {
      const role = await access.roleOf(sessionId, who);
      if (!role) throw forbidden("Not allowed");
      return role;
    },
    async manages(sessionId, userId) {
      const role = await access.roleOf(sessionId, { userId });
      if (!role || !isManager(role)) throw forbidden("Not allowed");
      return role;
    },
  };
  return access;
}
