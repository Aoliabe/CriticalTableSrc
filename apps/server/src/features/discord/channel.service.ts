// channel.service.ts — the Discord channel of a table: connecting one, and what's posted there. Only what everyone at the table may
// know goes there, and the table never waits for Discord.
import crypto from "crypto";
import { cleanDiscordSettings, isInviteRole, unseen, type ChatMessage, type DiscordStatus, type Handout, type Role } from "@criticaltable/shared";
import { textOf } from "../../core/clean";
import { forbidden, gone, invalid, upstream } from "../../core/errors";
import type { StoredFile } from "../../core/files";
import type { Live } from "../../core/live";
import type { Access } from "../sessions/access";
import type { Channel, ChannelRepository } from "./channel.repository";
import { createCourier } from "./courier";
import { handout, invitation, message, postOf, rolled, scheduled } from "./messages";
import type { Embed, Post, Webhooks } from "./webhooks";

export type ChannelNeeds = {
  repo: ChannelRepository;
  webhooks: Webhooks;
  access: Access;
  live: Live;
  sessions: { find(sessionId: string): Promise<{ name: string; scheduled_at: unknown } | null> };
  /** the role an invite link of that table gives */
  linkRole(sessionId: string, token: string): Promise<Role | null>;
  library: { find(id: number): Promise<StoredFile | null> };
  /** a saved file, if it isn't bigger */
  read(file: StoredFile, max: number): Promise<{ type: string; bytes: Buffer } | null>;
  /** where our pages are */
  app: string;
};

const STATE_MS = 15 * 60_000;
const TOGETHER_MS = 1200;            // rolls and messages this close go in one post
const EMBEDS = 10;                   // Discord's limit for one post
const FILE_MAX = 9 * 1024 * 1024;
const EXTENSION: Record<string, string> = { "image/png": "png", "image/jpeg": "jpg", "image/gif": "gif", "image/webp": "webp", "application/pdf": "pdf" };

export function createChannelService({ repo, webhooks, access, live, sessions, linkRole, library, read, app }: ChannelNeeds) {
  const known = new Map<string, Channel | null>();
  const states = new Map<string, { userId: number; sessionId: string; until: number }>();
  const waiting = new Map<string, Embed[]>();
  const announced = new Map<string, string>();
  const courier = createCourier(webhooks.post);
  setInterval(() => {
    for (const [k, s] of states) if (s.until < Date.now()) states.delete(k);
  }, 60_000).unref();

  async function channelOf(sessionId: string): Promise<Channel | null> {
    const c = known.get(sessionId);
    if (c !== undefined) return c;
    const found = await repo.find(sessionId);
    known.set(sessionId, found);
    return found;
  }
  function changed(sessionId: string) {
    known.delete(sessionId);
    live.toManagers(sessionId).emit("discord:changed", { session_id: sessionId });
  }
  const tableOf = async (sessionId: string) => (await sessions.find(sessionId))?.name ?? "";

  async function send(sessionId: string, c: Channel, post: Post) {
    const r = await courier(c, post);
    if (r === "gone") {                                         // someone deleted it in Discord
      await repo.remove(sessionId, c.id);
      changed(sessionId);
    }
    return r;
  }
  /** Something that happened: posted if it's wanted there, later, and it doesn't matter to anyone if that fails. */
  function tell(sessionId: string, what: (c: Channel) => Promise<Post | null> | Post | null) {
    if (!webhooks.available) return;
    void (async () => {
      const c = await channelOf(sessionId), post = c && await what(c);
      if (c && post) await send(sessionId, c, post);
    })().catch(err => console.error("Discord:", (err as Error).message));
  }
  async function forget(sessionId: string) {
    const c = await repo.find(sessionId);
    if (!c) return;
    await repo.remove(sessionId, c.id);
    changed(sessionId);
    await webhooks.remove(c).catch(() => { /* it's gone there already, or will just never be used again */ });
  }
  async function fileOf(h: Handout): Promise<Post["file"] | null> {
    const ext = EXTENSION[h.asset?.mime ?? ""];
    if (!h.asset?.lib || !ext || h.asset.size > FILE_MAX) return null;
    const saved = await library.find(h.asset.lib), file = saved && await read(saved, FILE_MAX).catch(() => null);
    return file && EXTENSION[file.type] ? { name: `handout.${EXTENSION[file.type]}`, ...file } : null;
  }

  return {
    async status(userId: number, sessionId: string): Promise<DiscordStatus> {
      await access.manages(sessionId, userId);
      const c = await channelOf(sessionId);
      return {
        available: webhooks.available, settings: c?.settings ?? cleanDiscordSettings(null),
        channel: c ? `https://discord.com/channels/${c.guild ?? "@me"}/${c.channel}` : null,
      };
    },

    /** Where to send them, to choose a channel. */
    async start(userId: number, sessionId: string): Promise<string> {
      await access.manages(sessionId, userId);
      if (!webhooks.available) throw invalid("Discord isn't set up on this server");
      const state = crypto.randomBytes(32).toString("base64url");
      states.set(state, { userId, sessionId, until: Date.now() + STATE_MS });
      return webhooks.authorizeUrl(state);
    },
    /** They're back. The table it was for, when it worked. */
    async finish(userId: number | null, rawState: unknown, code: unknown): Promise<string | null> {
      const s = states.get(textOf(rawState));
      states.delete(textOf(rawState));
      if (!s || s.until < Date.now() || s.userId !== userId || !textOf(code)) return null;
      try {
        await access.manages(s.sessionId, userId);              // they may have lost the role meanwhile
        const hook = await webhooks.connect(textOf(code)), old = await repo.find(s.sessionId);
        await repo.save(s.sessionId, { ...hook, settings: old?.settings ?? cleanDiscordSettings(null) }, userId);
        changed(s.sessionId);
        if (old && old.id !== hook.id) await webhooks.remove(old).catch(() => {});
        return s.sessionId;
      } catch (err) {
        console.error("Discord channel:", (err as Error).message);
        return null;
      }
    },

    async choose(userId: number, sessionId: string, raw: unknown) {
      await access.manages(sessionId, userId);
      const c = await repo.find(sessionId);
      if (!c) throw gone("No channel is connected");
      await repo.choose(sessionId, cleanDiscordSettings(raw, c.settings));
      changed(sessionId);
    },
    async disconnect(userId: number, sessionId: string) {
      await access.manages(sessionId, userId);
      await forget(sessionId);
    },

    /** An invite link, for everyone in the channel. */
    async postLink(userId: number, sessionId: string, rawToken: unknown) {
      await access.manages(sessionId, userId);
      const c = await channelOf(sessionId), token = textOf(rawToken), role = token ? await linkRole(sessionId, token) : null;
      if (!c) throw gone("No channel is connected");
      if (!role) throw gone("This invite link has expired or was turned off");
      if (!isInviteRole(role) || role === "master") throw forbidden("That link is not for a whole channel");
      const session = await sessions.find(sessionId), at = session?.scheduled_at ? new Date(session.scheduled_at as string) : null;
      const url = `${app}/session.html?${new URLSearchParams({ id: sessionId, invite: token })}`;
      const r = await send(sessionId, c, invitation(session?.name ?? "", url, role, at && at.getTime() > Date.now() ? at : null));
      if (r === "gone") throw gone("That channel isn't connected anymore");
      if (r !== "ok") throw upstream("Discord didn't take it. Try again.");
    },

    // ---------------------------------------------------------------- what happens at the table
    /** Rolls and messages everyone sees, as the table chose; those close together in one post, in their order. */
    said(sessionId: string, m: ChatMessage) {
      if (m.private || (m.kind === "roll" ? !m.result : m.kind !== "text")) return;
      tell(sessionId, c => {
        if (!(m.kind === "roll" ? c.settings.rolls : c.settings.chat)) return null;
        const embed = m.kind === "roll" ? rolled(m) : message(m), queued = waiting.get(sessionId);
        if (queued) { queued.push(embed); return null; }
        waiting.set(sessionId, [embed]);
        setTimeout(() => {
          const all = waiting.get(sessionId) ?? [];
          waiting.delete(sessionId);
          for (let i = 0; i < all.length; i += EMBEDS) tell(sessionId, async () => postOf(await tableOf(sessionId), all.slice(i, i + EMBEDS)));
        }, TOGETHER_MS).unref();
        return null;
      });
    },
    shown(sessionId: string, h: Handout) {
      tell(sessionId, async c => (c.settings.handouts && (h.title || h.text || h.asset) ? handout(await tableOf(sessionId), h, await fileOf(h)) : null));
    },
    scheduled(sessionId: string, at: Date | null) {
      const key = at?.toISOString() ?? "";
      if (announced.get(sessionId) === key) return;
      announced.set(sessionId, key);
      if (at && at.getTime() > Date.now()) tell(sessionId, async c => (c.settings.schedule ? scheduled(await tableOf(sessionId), at) : null));
    },
    /** The table is about to be deleted. */
    leaving: (sessionId: string) => forget(sessionId),
  };
}
export type ChannelService = ReturnType<typeof createChannelService>;
