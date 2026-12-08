import { serverText, t } from "../i18n/i18n";
// api.ts — asking the backend. Framework-free: React pages and the older ones can both use it.

/** The backend said no; the message is meant for people. */
export class Refused extends Error {
  constructor(message: string, readonly status: number) { super(message); }
}
/** The backend couldn't be reached. */
export class Unreachable extends Error {}

async function ask<T>(method: string, path: string, body?: unknown, keepalive = false): Promise<T> {
  let res: Response;
  try {
    res = await fetch(path, {
      method, keepalive,
      headers: body === undefined ? {} : { "Content-Type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch (err) {
    console.warn(`${method} ${path}:`, err);
    throw new Unreachable(t("common.networkError"));
  }
  const data = await res.json().catch(() => ({}));
  // what the server says to people, in the page's language
  for (const k of ["error", "message"]) if (typeof data?.[k] === "string") data[k] = serverText(data[k]);
  if (!res.ok) throw new Refused(data.error ?? data.message ?? t("common.somethingWentWrong"), res.status);
  return data as T;
}

export const api = {
  get: <T = unknown>(path: string) => ask<T>("GET", path),
  post: <T = unknown>(path: string, body: unknown = {}) => ask<T>("POST", path, body),
  /** `keepalive`: it gets there even if the page is closing. */
  patch: <T = unknown>(path: string, body: unknown, keepalive = false) => ask<T>("PATCH", path, body, keepalive),
  delete: <T = unknown>(path: string) => ask<T>("DELETE", path),
};
