// webhooks.ts — a channel someone chose in Discord's own window, and posting in it. Nothing else there can be read or changed.
import { DiscordRefused, createDiscordApp } from "../../core/discord";

/** Whoever has the token may post there. */
export type Hook = { id: string; token: string; guild: string | null; channel: string };

export type Embed = {
  title?: string; description?: string; color?: number;
  author?: { name: string };
  image?: { url: string };
};
export type Post = { username?: string; content?: string; embeds: Embed[]; file?: { name: string; type: string; bytes: Buffer } };
/** wait: not now, but in so many milliseconds */
export type Posted = "ok" | "gone" | "failed" | { wait: number };

export interface Webhooks {
  available: boolean;
  /** Where to send whoever chooses the channel. */
  authorizeUrl(state: string): string;
  /** They're back with a code: the channel they chose. */
  connect(code: string): Promise<Hook>;
  post(hook: Hook, post: Post): Promise<Posted>;
  remove(hook: Hook): Promise<void>;
}

const pathOf = (h: Hook) => `/webhooks/${h.id}/${h.token}`;

export function createWebhooks(env = process.env): Webhooks {
  const app = createDiscordApp(env), redirect = `${app.redirects}/api/discord-channel/callback`;
  return {
    available: app.available,
    authorizeUrl: state => app.authorizeUrl({ scope: "webhook.incoming", state, redirect_uri: redirect }),

    async connect(code) {
      const { webhook: w } = await app.exchange(code, redirect);
      if (!/^\d{1,32}$/.test(w?.id) || !/^[\w-]{1,128}$/.test(w?.token) || !/^\d{1,32}$/.test(w?.channel_id)) throw new Error("no webhook");
      return { id: w.id, token: w.token, guild: /^\d{1,32}$/.test(w.guild_id ?? "") ? w.guild_id : null, channel: w.channel_id };
    },

    async post(hook, { file, ...post }) {
      // nobody is ever pinged by what's written at a table
      const payload = JSON.stringify({ ...post, allowed_mentions: { parse: [] } });
      const form = file ? new FormData() : null;
      form?.append("payload_json", payload);
      form?.append("files[0]", new Blob([new Uint8Array(file!.bytes)], { type: file!.type }), file!.name);
      try {
        await app.ask(`${pathOf(hook)}?wait=true`, { method: "POST", ...(form ? { body: form } : { body: payload, headers: { "Content-Type": "application/json" } }) });
        return "ok";
      } catch (err) {
        if (!(err instanceof DiscordRefused)) return { wait: 2000 };
        if (err.status === 404 || err.status === 401) return "gone";
        if (err.status === 429) return { wait: Math.min(60_000, 1000 * (Number(err.body?.retry_after) || 2)) };
        if (err.status >= 500) return { wait: 2000 };
        console.error("Discord refused a post:", err.status, JSON.stringify(err.body)?.slice(0, 300));
        return "failed";
      }
    },
    async remove(hook) { await app.ask(pathOf(hook), { method: "DELETE" }); },
  };
}
