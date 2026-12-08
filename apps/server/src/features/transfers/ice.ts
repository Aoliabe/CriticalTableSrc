// ice.ts — the servers browsers use to reach each other for file transfers (WebRTC). STUN finds a browser's public address;
// TURN relays the file when routers won't let two browsers talk directly. Set in apps/server/.env:
//   TURN_URLS=turn:turn.example.com:3478,turns:turn.example.com:5349
//   TURN_SECRET=...            coturn's static-auth-secret (use-auth-secret): short-lived credentials, made here
//   TURN_TTL=86400             how long those credentials last, in seconds
//   TURN_USERNAME / TURN_CREDENTIAL   a fixed user instead of TURN_SECRET
//   STUN_URLS=stun:stun.l.google.com:19302   (the default)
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
