// google.ts — Google Drive.
import { google } from "googleapis";
import type { CloudProvider, CloudTokens } from "./providers";

// drive.file only: files the app saved, and files picked in Google's Picker (it calls setAppId). Not drive.readonly:
// a restricted scope, which needs Google's yearly security review, and shows "unverified app" until then.
const SCOPES = ["https://www.googleapis.com/auth/drive.file"];
const MAX_VIDEO_BYTES = 20 * 1024 * 1024;
const FILES = "https://www.googleapis.com/drive/v3/files";

/** The file's id: as it is, or taken out of a share address. */
function fileIdOf(link: string): string | null {
  if (!link.startsWith("http")) return link;
  try { return link.match(/\/d\/([a-zA-Z0-9_-]+)/)?.[1] ?? new URL(link).searchParams.get("id"); }
  catch { return null; }
}

export function createGoogle(env = process.env): CloudProvider {
  // where Google sends people back: the live site (CLOUD_REDIRECTS) in production, the backend in development
  const REDIRECT = `${env.CLOUD_REDIRECTS ?? "http://localhost:3000"}/api/auth/google/callback`;
  const client = () => new google.auth.OAuth2(env.GOOGLE_CLIENT_ID!, env.GOOGLE_CLIENT_SECRET!, REDIRECT);
  const tokens = (t: { access_token?: string | null; refresh_token?: string | null; expiry_date?: number | null }): CloudTokens => {
    if (!t.access_token) throw new Error("no access token");
    return {
      access: t.access_token, refresh: t.refresh_token,
      expiresInSec: t.expiry_date ? (t.expiry_date - Date.now()) / 1000 : 3600,
    };
  };
  const ask = (path: string, accessToken: string) => fetch(`${FILES}/${path}`, { headers: { Authorization: `Bearer ${accessToken}` } });

  return {
    name: "google",
    callbackPath: "/auth/google/callback",
    authorizeUrl: state => client().generateAuthUrl({ access_type: "offline", prompt: "consent", scope: SCOPES, state }),
    async exchange(code) { return tokens((await client().getToken(code)).tokens); },
    async refresh(refreshToken) {
      const c = client();
      c.setCredentials({ refresh_token: refreshToken });
      return tokens((await c.refreshAccessToken()).credentials);
    },
    async check(link, accessToken) {
      const id = fileIdOf(link);
      if (!id || !/^[\w-]+$/.test(id)) return false;
      const r = await ask(`${id}?fields=id,mimeType,size`, accessToken);
      if (!r.ok) { console.error("Drive validation:", r.status); return false; }
      const file = (await r.json()) as { mimeType: string; size?: string };
      return !(file.mimeType.startsWith("video/") && parseInt(file.size ?? "", 10) > MAX_VIDEO_BYTES);
    },
    open: (link, accessToken) => ask(`${encodeURIComponent(fileIdOf(link) ?? link)}?alt=media`, accessToken),
  };
}
