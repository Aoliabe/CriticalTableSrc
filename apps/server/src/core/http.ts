// http.ts — the edge between Express and the services: who is asking, and how answers and refusals go back.
import type { NextFunction, Request, RequestHandler, Response } from "express";
import type { Identity } from "@criticaltable/shared";
import { COOKIE_NAME, GUEST_COOKIE, readGuestToken, readToken } from "./auth";
import { Refusal, type Problem } from "./errors";

const STATUS: Record<Problem, number> = {
  invalid: 400, unauthorized: 401, forbidden: 403, notFound: 404, conflict: 409, gone: 410,
  tooLarge: 413, unsupported: 415, tooMany: 429, upstream: 502,
};

type Work = (req: Request, res: Response) => unknown;

/** The fields of the body: they may be anything, or missing altogether. */
export const bodyOf = (req: Request): Record<string, any> => (req.body && typeof req.body === "object" ? req.body : {});
/** A value of the address (/characters/:id). */
export const paramOf = (req: Request, name: string) => String(req.params[name] ?? "");
/** The logged-in user; only behind requireAuth. */
export const userOf = (res: Response) => res.locals.userId as number;

function wrap(work: Work, failed: string, send: (res: Response, status: number, message: string, extra: object) => void): RequestHandler {
  return async (req, res) => {
    try {
      await work(req, res);
    } catch (err) {
      if (!(err instanceof Refusal)) console.error(`${req.method} ${req.path}:`, err);
      if (res.headersSent) return void res.destroy();
      if (err instanceof Refusal) send(res, STATUS[err.problem], err.message, err.extra);
      else send(res, 500, failed, {});
    }
  };
}

/** A route that answers with JSON. `failed` is what people read when something breaks. */
export const route = (work: Work, failed = "Internal error") =>
  wrap(work, failed, (res, status, error, extra) => void res.status(status).json({ ...extra, error }));

/** A route that answers with a file. */
export const fileRoute = (work: Work, failed = "Could not open the file") =>
  wrap(work, failed, (res, status, message) => void res.status(status).send(message));

export function requireAuth(req: Request, res: Response, next: NextFunction) {
  const userId = readToken(req.cookies?.[COOKIE_NAME]);
  if (!userId) return void res.status(401).json({ error: "Not authenticated" });
  res.locals.userId = userId;
  next();
}

/** For routers with :userId, behind requireAuth: it must be the caller. */
export function onlySelf(_req: Request, res: Response, next: NextFunction, value: string) {
  if (Number(value) !== userOf(res)) return void res.status(403).json({ error: "Forbidden" });
  next();
}

/** The logged-in user, or the guest, or nobody. */
export function identify(req: Request): Identity {
  const userId = readToken(req.cookies?.[COOKIE_NAME]);
  if (userId) return { userId };
  const guest = readGuestToken(req.cookies?.[GUEST_COOKIE]);
  return guest ? { guest } : {};
}
