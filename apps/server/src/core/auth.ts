// auth.ts — the login and guest cookies: signed, so nobody can write their own.
import "dotenv/config";
import jwt from "jsonwebtoken";

const SECRET = process.env.JWT_SECRET;
if (!SECRET) throw new Error("JWT_SECRET is not set");

export const COOKIE_NAME = "vtt_auth";
export const REMEMBER_MS = 30 * 24 * 60 * 60 * 1000;
export const cookieOpts = {
  httpOnly: true,
  sameSite: "lax" as const,
  secure: process.env.NODE_ENV === "production",
  path: "/",
};

/** How often someone's logins were all ended at once; only those who ever did. A login from before doesn't count anymore. */
const ended = new Map<number, number>();
export const endLogins = (userId: number, times: number) => { ended.set(userId, times); };

export function signToken(userId: number, remember: boolean) {
  return jwt.sign({ sub: String(userId), v: ended.get(userId) ?? 0 }, SECRET!, { expiresIn: remember ? "30d" : "12h" });
}

export function readToken(token?: string): number | null {
  if (!token) return null;
  try {
    const payload = jwt.verify(token, SECRET!) as jwt.JwtPayload;
    const userId = Number(payload.sub);
    return (payload.v ?? 0) === (ended.get(userId) ?? 0) ? userId : null;
  } catch {
    return null;
  }
}

export const GUEST_COOKIE = "vtt_guest";
export const GUEST_MS = 7 * 24 * 60 * 60 * 1000; 

export function signGuestToken(guestId: string, name: string) {
  return jwt.sign({ kind: "guest", gid: guestId, name }, SECRET!, { expiresIn: "7d" });
}

export function readGuestToken(token?: string): { id: string; name: string } | null {
  if (!token) return null;
  try {
    const p = jwt.verify(token, SECRET!) as jwt.JwtPayload;
    return p.kind === "guest" ? { id: String(p.gid), name: String(p.name) } : null;
  } catch {
    return null;
  }
}

/** The admin page, opened again with the password: for half an hour, and only for the API under /api/admin. */
export const ADMIN_COOKIE = "vtt_admin";
export const ADMIN_MS = 30 * 60 * 1000;
export const adminCookieOpts = { ...cookieOpts, sameSite: "strict" as const, path: "/api/admin", maxAge: ADMIN_MS };

export function signAdminToken(userId: number) {
  return jwt.sign({ kind: "admin", sub: String(userId), v: ended.get(userId) ?? 0 }, SECRET!, { expiresIn: "30m" });
}

export function readAdminToken(token?: string): number | null {
  if (!token) return null;
  try {
    const p = jwt.verify(token, SECRET!) as jwt.JwtPayload;
    const userId = Number(p.sub);
    return p.kind === "admin" && (p.v ?? 0) === (ended.get(userId) ?? 0) ? userId : null;
  } catch {
    return null;
  }
}
