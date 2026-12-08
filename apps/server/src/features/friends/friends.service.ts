// friends.service.ts — asking, answering and ending friendships; blocking; finding friends to invite.
import { idOf, pageOf, textOf } from "../../core/clean";
import { conflict, forbidden, invalid, notFound } from "../../core/errors";
import type { FriendList, FriendRepository } from "./friends.repository";

export type FriendNeeds = {
  repo: FriendRepository;
  people: { findByName(displayName: string): Promise<{ id: number } | null> };
  /** Their friends lists changed: their open profiles show it without a reload. */
  tell?: (userIds: number[]) => void;
};

type Asked = { page?: unknown; pageLimit?: unknown; q?: unknown };

export function createFriendService({ repo, people, tell = () => {} }: FriendNeeds) {
  const lists = { friends: repo.friends, outgoing: repo.outgoing, incoming: repo.incoming, blocked: repo.blocked };
  /** Someone by id, or by display name. */
  async function someone(userId: number, { user_id, name }: { user_id?: unknown; name?: unknown }) {
    const id = idOf(user_id) ?? (textOf(name).trim() ? (await people.findByName(textOf(name).trim()))?.id : undefined);
    if (!id) throw notFound("User not found");
    if (id === userId) throw invalid("You can't block yourself");
    return id;
  }

  return {
    /** `q`: only names that have it. */
    async list(which: keyof typeof lists, userId: number, { page, pageLimit, q }: Asked) {
      const p = pageOf({ page, limit: pageLimit });
      const { total, rows }: FriendList = await lists[which](userId, p, textOf(q).trim().slice(0, 50));
      return { friends: rows, currentPage: p.page, totalPages: Math.ceil(total / p.limit), totalItems: total };
    },

    /** Asks someone, by name. If they had asked too, that's a yes. */
    async request(userId: number, rawName: unknown): Promise<string> {
      const name = textOf(rawName);
      const friend = name ? await people.findByName(name) : null;
      if (!friend) throw notFound("User not found");
      if (friend.id === userId)
        throw invalid("Cannot add yourself as a friend, but the chickens will always be here for you");
      if (await repo.blocks(userId, friend.id)) throw conflict("You blocked this user. Unblock them first.");
      if (await repo.blocks(friend.id, userId)) throw forbidden("You can't send a friend request to this user");
      if (await repo.areFriends(userId, friend.id)) throw conflict("You're already friends");
      if (await repo.answer(friend.id, userId, true)) { tell([userId, friend.id]); return "You're now friends"; }
      await repo.request(userId, friend.id);
      tell([userId, friend.id]);
      return "Friend request sent";
    },

    /** Takes back requests that weren't answered yet. */
    async cancel(userId: number, friendIds: unknown) {
      if (!Array.isArray(friendIds)) throw invalid("Missing parameters");
      const ids = friendIds.map(idOf).filter((id): id is number => !!id);
      for (const id of ids) await repo.answer(userId, id, false);
      tell([userId, ...ids]);
    },

    async respond(userId: number, requests: unknown) {
      if (!Array.isArray(requests) || requests.some(r => !idOf(r?.fromId))) throw invalid("Missing parameters");
      for (const r of requests) await repo.answer(idOf(r.fromId)!, userId, !!r.accept);
      tell([userId, ...requests.map(r => idOf(r.fromId)!)]);
    },

    async end(userId: number, friendId: unknown) {
      const id = idOf(friendId);
      if (!id) throw invalid("Missing parameters: userId and friend_id");
      await repo.end(userId, id);
      tell([userId, id]);
    },

    /** By id (a row's button) or by name (the box). */
    async block(userId: number, who: { user_id?: unknown; name?: unknown }) {
      const id = await someone(userId, who);
      await repo.block(userId, id);
      tell([userId, id]);
    },
    async unblock(userId: number, blockedId: unknown) {
      const id = idOf(blockedId);
      if (!id) throw invalid("Missing parameters");
      await repo.unblock(userId, id);
      tell([userId, id]);
    },
    /** Did `by` block `whom`? (tables use it: a blocked person can't ask to join the owner's tables) */
    blocks: (by: number, whom: number) => repo.blocks(by, whom),

    toInvite: (userId: number, name: unknown, sessionId: unknown) =>
      repo.toInvite(userId, textOf(name).trim().slice(0, 50), textOf(sessionId)),
  };
}
export type FriendService = ReturnType<typeof createFriendService>;
