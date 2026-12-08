// discord.ts — asking Discord who someone is. Only name and email.
import { createDiscordApp } from "../../core/discord";
import type { SignIn } from "./signIn";

export function createDiscordSignIn(env = process.env): SignIn {
  const app = createDiscordApp(env), redirect = `${app.redirects}/api/discord/callback`;
  return {
    available: app.available,
    authorizeUrl: ({ state }) => app.authorizeUrl({ scope: "identify email", state, redirect_uri: redirect, prompt: "none" }),
    async who({ code }) {
      const { access_token } = await app.exchange(code, redirect);
      const me = await app.ask("/users/@me", { headers: { Authorization: `Bearer ${access_token}` } });
      if (typeof me?.id !== "string" || !me.id) throw new Error("no one");
      return { id: me.id, email: String(me.email ?? "").toLowerCase(), verified: me.verified === true, name: String(me.global_name || me.username || "") };
    },
  };
}
