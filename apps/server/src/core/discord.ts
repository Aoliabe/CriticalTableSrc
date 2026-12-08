// discord.ts — our application at Discord: sending people there, and what they come back with.
const API = "https://discord.com/api/v10";

/** Discord said no. */
export class DiscordRefused extends Error {
  constructor(readonly status: number, readonly body: any) { super(`Discord answered ${status}`); }
}

export function createDiscordApp(env = process.env) {
  const id = env.DISCORD_CLIENT_ID ?? "", secret = env.DISCORD_CLIENT_SECRET ?? "";

  async function ask(path: string, init: RequestInit = {}): Promise<any> {
    const r = await fetch(API + path, { ...init, signal: AbortSignal.timeout(10_000) });
    const body: any = await r.json().catch(() => null);
    if (!r.ok) throw new DiscordRefused(r.status, body);
    return body;
  }
  return {
    available: !!id && !!secret,
    /** Where our own addresses begin, as Discord knows them. */
    redirects: env.DISCORD_REDIRECTS ?? "http://localhost:3000",
    authorizeUrl: (q: Record<string, string>) => `https://discord.com/oauth2/authorize?${new URLSearchParams({ client_id: id, response_type: "code", ...q })}`,
    exchange: (code: string, redirect: string) => ask("/oauth2/token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded", Authorization: `Basic ${Buffer.from(`${id}:${secret}`).toString("base64")}` },
      body: new URLSearchParams({ grant_type: "authorization_code", code, redirect_uri: redirect }),
    }),
    ask,
  };
}
