// socket.ts — the sockets, typed with the shared contract (packages/shared/src/events.ts), and the one place that
// makes whatever comes in safe to handle.
import type { DefaultEventsMap, Server, Socket } from "socket.io";
import type { Ack, ClientToServerEvents, Identity, Role, ServerToClientEvents, SocketData } from "@criticaltable/shared";
import { COOKIE_NAME, GUEST_COOKIE, readGuestToken, readToken } from "./auth";
import { Refusal } from "./errors";

export type AppServer = Server<ClientToServerEvents, ServerToClientEvents, DefaultEventsMap, SocketData>;
export type AppSocket = Socket<ClientToServerEvents, ServerToClientEvents, DefaultEventsMap, SocketData>;

/** The only fields that hold objects or lists; everything else is plain text, a number or a yes/no. */
const STRUCTURED = new Set(["asset", "patch", "points", "resources", "res", "crop", "data", "tokens", "at", "grid", "op", "luck", "drawing", "system", "effects", "walls", "ids", "targets", "factors", "saved", "remove", "crit", "more", "vars", "texts", "costs", "spend", "later", "spare", "save", "vs", "tags", "closedLook", "openLook", "lights", "scene", "dice3d", "exits", "rolls"]);

/**
 * An event's data is always an object, with nothing but plain values in its plain fields: an object where an id
 * belongs is dropped, as if it hadn't been sent.
 */
function tidy(packet: unknown[]) {
  if (typeof packet[1] === "function") packet.splice(1, 0, {});           // only an answer callback, no data
  const data = packet[1];
  if (data === null || typeof data !== "object" || Array.isArray(data)) { packet[1] = {}; return; }
  packet[1] = Object.fromEntries(Object.entries(data).filter(([k, v]) => STRUCTURED.has(k) || v === null || typeof v !== "object"));
}

/** Call before any module listens on the socket: bad data, or a handler that fails, never takes the server down. */
export function protect(socket: AppSocket) {
  socket.use((packet, next) => { tidy(packet as unknown[]); next(); });

  const on = socket.on.bind(socket) as (event: string, handler: (...args: any[]) => unknown) => AppSocket;
  (socket as any).on = (event: string, handler: (...args: any[]) => unknown) =>
    on(event, async (...args) => {
      try { await handler(...args); }
      catch (err) {
        console.error(`[socket] ${event}:`, err);
        const answer = args[args.length - 1];
        if (typeof answer === "function") answer({ ok: false, error: "Something went wrong" });
      }
    });
}

// ------------------------------------------------------------------ who is on the other side
function parseCookies(header = ""): Record<string, string> {
  return Object.fromEntries(
    header.split(";").map(c => c.trim()).filter(Boolean).map(c => {
      const i = c.indexOf("=");
      let value = c.slice(i + 1);
      try { value = decodeURIComponent(value); } catch { /* as it is */ }
      return [c.slice(0, i), value];
    })
  );
}

/** Reads the login (or guest) cookie when a socket connects. */
export function identifySocket(socket: AppSocket, next: () => void) {
  const cookies = parseCookies(socket.handshake.headers.cookie);
  const userId = readToken(cookies[COOKIE_NAME]);
  if (userId) socket.data.userId = userId;
  else {
    const guest = readGuestToken(cookies[GUEST_COOKIE]);
    if (guest) socket.data.guest = guest;
  }
  next();
}

const GUEST_EVENTS = /^(room:|background:change$|asset:|token:|members:list$|session:get_details$|resources:list$|fight:|effect:|settings:|map:|fog:|chat:|log:|music:|draw:|tool:|area:|wall:door$)/;   // wall:door: maps.door lets a player only open a door beside their token
const OPEN_EVENTS = /^access:watch$/;   // waiting at the door, before any identity exists

/** Which events someone may send at all, by who they are; each feature checks the rest. */
export function gate(socket: AppSocket) {
  socket.use(([event], next) => {
    if (socket.data.userId || OPEN_EVENTS.test(event)) return next();
    if (socket.data.guest && GUEST_EVENTS.test(event)) return next();
    next(new Error("forbidden"));
  });
}

export const whoIs = (s: AppSocket): Identity => ({ userId: s.data.userId, guest: s.data.guest });

/** Someone's place at a table, after room:join and until they leave or are removed. */
export type Seat = { sessionId: string; role: Role; who: Identity; /** the map they look at */ mapId: string };
export function seatOf(s: AppSocket): Seat | null {
  const { room, sessionId, role, mapId } = s.data;
  return room && sessionId && role && mapId ? { sessionId, role, who: whoIs(s), mapId } : null;
}

/** The map they look at, if they sit at that table. */
export const mapAt = (s: AppSocket, sessionId: string) => (s.data.sessionId === sessionId ? s.data.mapId : undefined);

// ------------------------------------------------------------------ answers
/** What to tell people: a refusal as it is; a fault is logged and hidden behind `failed`. */
function reason(err: unknown, what: string, failed: string) {
  if (err instanceof Refusal) return err.message;
  console.error(`[socket] ${what}:`, err);
  return failed;
}

type ErrorEvent = Extract<keyof ServerToClientEvents, `${string}:error`>;
/** Does `work`; when it's refused or fails, says why through `event`. */
export async function attempt(socket: AppSocket, event: ErrorEvent, failed: string, work: () => unknown) {
  try { await work(); }
  catch (err) { (socket as any).emit(event, { message: reason(err, event, failed) }); }
}

/** Does `work` and answers through the event's callback. */
export async function answer(callback: unknown, failed: string, work: () => unknown) {
  const reply = (r: Ack) => { if (typeof callback === "function") callback(r); };
  try { await work(); reply({ ok: true }); }
  catch (err) { reply({ ok: false, error: reason(err, failed, failed) }); }
}

/** Does `work` for an event that gets no answer: a refusal is just silence. */
export async function quietly(work: () => unknown) {
  try { await work(); }
  catch (err) { if (!(err instanceof Refusal)) throw err; }
}
