// ice.ts — the servers browsers use to reach each other for file transfers (WebRTC). STUN finds a browser's public address;
// TURN relays the file when routers won't let two browsers talk directly. Set in apps/server/.env:
//   TURN_URLS=turn:turn.example.com:3478,turns:turn.example.com:5349
//   TURN_SECRET=...            coturn's static-auth-secret (use-auth-secret): short-lived credentials, made here
//   TURN_TTL=86400             how long those credentials last, in seconds
//   TURN_USERNAME / TURN_CREDENTIAL   a fixed user instead of TURN_SECRET
//   STUN_URLS=stun:stun.l.google.com:19302   (the default)
// Or Cloudflare's TURN (no server of our own; billed per relayed GB), which wins when set:
//   CF_TURN_KEY_ID=...  CF_TURN_KEY_TOKEN=...   Dashboard → Realtime → TURN Server → create key (the token shows once)
import { createHmac } from "node:crypto";

export type IceServer = { urls: string[]; username?: string; credential?: string };
type Env = Record<string, string | undefined>;

const list = (raw: string | undefined) => (raw ?? "").split(",").map(s => s.trim()).filter(Boolean);

/** The ICE servers for `who` (a socket or user id: only shows up in the TURN server's logs). */
export function iceServers(who: string, env: Env = process.env, now = Date.now()): IceServer[] {
  const stun = list(env.STUN_URLS ?? "stun:stun.l.google.com:19302").filter(u => /^stuns?:/.test(u));
  const turn = list(env.TURN_URLS).filter(u => /^turns?:/.test(u));
  const out: IceServer[] = stun.length ? [{ urls: stun }] : [];
  if (!turn.length) return out;
  if (env.TURN_SECRET) {
    const ttl = Math.max(60, Math.trunc(Number(env.TURN_TTL)) || 86400);
    const username = `${Math.floor(now / 1000) + ttl}:${who.replace(/[^\w-]/g, "").slice(0, 40) || "guest"}`;
    const credential = createHmac("sha1", env.TURN_SECRET).update(username).digest("base64");
    out.push({ urls: turn, username, credential });
  } else if (env.TURN_USERNAME && env.TURN_CREDENTIAL) {
    out.push({ urls: turn, username: env.TURN_USERNAME, credential: env.TURN_CREDENTIAL });
  } else console.warn("TURN_URLS is set without TURN_SECRET or TURN_USERNAME/TURN_CREDENTIAL; not using TURN.");
  return out;
}

type Fetch = (url: string, init: { method: string; headers: Record<string, string>; body: string; signal: AbortSignal }) =>
  Promise<{ ok: boolean; status: number; json(): Promise<unknown> }>;
const CF_TTL = 86400;
let cf: { key: string; until: number; servers: Promise<IceServer[]> } | null = null;

/** Cloudflare's servers: one set of credentials for everyone, asked again when half their life is gone. */
function cloudflare(env: Env, now: number, fetcher: Fetch): Promise<IceServer[]> {
  const key = `${env.CF_TURN_KEY_ID}:${env.CF_TURN_KEY_TOKEN}`;
  if (cf && cf.key === key && now < cf.until) return cf.servers;
  const servers = fetcher(`https://rtc.live.cloudflare.com/v1/turn/keys/${encodeURIComponent(env.CF_TURN_KEY_ID!)}/credentials/generate-ice-servers`, {
    method: "POST",
    headers: { Authorization: `Bearer ${env.CF_TURN_KEY_TOKEN}`, "Content-Type": "application/json" },
    body: JSON.stringify({ ttl: CF_TTL }),
    signal: AbortSignal.timeout(5000),
  }).then(async res => {
    if (!res.ok) throw new Error(`Cloudflare TURN answered ${res.status}`);
    const list = (await res.json() as { iceServers?: unknown }).iceServers;
    const out = (Array.isArray(list) ? list : []).flatMap((s): IceServer[] => {
      const urls = (Array.isArray(s?.urls) ? s.urls : [s?.urls]).filter((u: unknown): u is string => typeof u === "string");
      if (!urls.length) return [];
      return [{ urls, ...(typeof s.username === "string" ? { username: s.username } : {}), ...(typeof s.credential === "string" ? { credential: s.credential } : {}) }];
    });
    if (!out.length) throw new Error("Cloudflare TURN sent no servers");
    return out;
  });
  cf = { key, until: now + (CF_TTL / 2) * 1000, servers };
  servers.catch(() => { if (cf?.servers === servers) cf = null; });
  return servers;
}

/** What a browser at a table is handed: Cloudflare's TURN when set (falling back on the settings above if it fails). */
export async function iceFor(who: string, env: Env = process.env, now = Date.now(), fetcher: Fetch = fetch as unknown as Fetch): Promise<IceServer[]> {
  if (env.CF_TURN_KEY_ID && env.CF_TURN_KEY_TOKEN) {
    try { return await cloudflare(env, now, fetcher); }
    catch (e) { console.warn(`${(e as Error).message}; using STUN/TURN settings instead.`); }
  }
  return iceServers(who, env, now);
}

/** Tests only. */
export function forgetCloudflare() { cf = null; }
