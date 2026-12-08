// onedrive.ts — Microsoft OneDrive.
import type { CloudProvider, CloudTokens } from "./providers";

const LOGIN = "https://login.microsoftonline.com/common/oauth2/v2.0";
const ITEMS = "https://graph.microsoft.com/v1.0/me/drive/items";

export function createOneDrive(env = process.env): CloudProvider {
  // where Microsoft sends people back: the live site (CLOUD_REDIRECTS) in production, the backend in development
  const REDIRECT = `${env.CLOUD_REDIRECTS ?? "http://localhost:3000"}/api/auth/callback`;
  async function token(grant: Record<string, string>): Promise<CloudTokens> {
    const r = await fetch(`${LOGIN}/token`, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        client_id: env.CLIENT_ID!, client_secret: env.CLIENT_SECRET!, redirect_uri: REDIRECT, ...grant,
      }),
    });
    const t = (await r.json()) as { access_token?: string; refresh_token?: string; expires_in?: number };
    if (!r.ok || !t.access_token) throw new Error(`no token (${r.status})`);
    return { access: t.access_token, refresh: t.refresh_token, expiresInSec: Number(t.expires_in) };
  }
  const ask = (path: string, accessToken: string) => fetch(`${ITEMS}/${path}`, { headers: { Authorization: `Bearer ${accessToken}` } });

  return {
    name: "onedrive",
    callbackPath: "/auth/callback",            // the one registered with Microsoft
    authorizeUrl: state => `${LOGIN}/authorize?${new URLSearchParams({
      client_id: env.CLIENT_ID!, response_type: "code", redirect_uri: REDIRECT,
      scope: "Files.ReadWrite offline_access User.Read", state, prompt: "consent",
    })}`,
    exchange: code => token({ grant_type: "authorization_code", code }),
    refresh: refreshToken => token({ grant_type: "refresh_token", refresh_token: refreshToken }),
    async check(link, accessToken) {
      const r = await ask(encodeURIComponent(link), accessToken);
      if (!r.ok) { console.error("OneDrive validation:", r.status); return false; }
      return !!((await r.json()) as { file?: { mimeType?: string } }).file?.mimeType;       // a folder isn't a file
    },
    open: (link, accessToken) => ask(`${encodeURIComponent(link)}/content`, accessToken),
  };
}
