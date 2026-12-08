// live.ts — telling the people at a table what just changed. Services use this and know nothing of Socket.IO.
// Everyone at a table hears what's about the session; what's on a map is only heard by those who look at it.
import { isManager, personKey, runsTable, unseen, type Role, type ServerToClientEvents } from "@criticaltable/shared";
import type { AppServer, AppSocket, Seat } from "./socket";

const tableRoom = (sessionId: string) => `session:${sessionId}`;
const managersRoom = (sessionId: string) => `managers:${sessionId}`;
const runnersRoom = (sessionId: string) => `runners:${sessionId}`;
/** Those who look at a map: the ones who run the table, and the others. */
const viewRoom = (sessionId: string, mapId: string, runs: boolean) => `view:${sessionId}:${mapId}:${runs ? "runners" : "players"}`;
const doorRoom = (requestId: string) => `req:${requestId}`;

type Emit = <E extends keyof ServerToClientEvents>(event: E, ...data: Parameters<ServerToClientEvents[E]>) => void;
export type Hears = { emit: Emit };
type Thing = { hidden?: boolean; fogged?: boolean };
/** Someone who doesn't run the table, on one connection. */
export type Player = { key: string; id: string; emit: Emit };

export interface LiveMap {
  toAll: Hears;
  toRunners: Hears;
}

export interface Live {
  /** Everyone at the table. */
  toTable(sessionId: string): Hears;
  /** Those who run the table: the owner, the admins and the masters. They see what's hidden. */
  toRunners(sessionId: string): Hears;
  /** Everyone at the table, or only those who may know about something hidden. */
  about(sessionId: string, thing: Thing): Hears;
  /** Those who look at a map. */
  onMap(sessionId: string, mapId: string): LiveMap;
  /** Those who look at a map and don't run the table, one by one: each may see something else. */
  players(sessionId: string, mapId: string): Player[];
  /** One after the other, with what each of them is. */
  toEach(sessionId: string, tell: (role: Role, key: string, emit: Emit) => void): Promise<void>;
  /** Whether anyone is at the table. */
  someone(sessionId: string): boolean;
  /** One connection, to write in a token's sheet: one who runs the table's, or else its owner's (a person key); null: nobody's here. */
  writer(sessionId: string, owner: string): Promise<Hears | null>;
  /** The owner and the admins who are at the table. */
  toManagers(sessionId: string): Hears;
  /** Someone waiting for the answer to their request. */
  toDoor(requestId: string): Hears;
  /** A new role for someone who may be at the table right now (by person key); null = they leave it at once. */
  setRole(sessionId: string, key: string, role: Role | null): Promise<void>;
  /** Calls `watch` after each of those. */
  onRole(watch: (sessionId: string, key: string, role: Role | null) => void): void;
  /** Someone's logins were ended: everywhere they are. */
  signOut(userId: number): Promise<void>;
  /** Tells these people, wherever they're signed in (their profile's friends lists changed). */
  toUsers(userIds: number[], event: "friends:changed"): void;
  /** The map the players are at. */
  playersAt(sessionId: string, mapId: string): void;
  /** Whoever looks at `from` looks at `to` from now on. */
  moveViewers(sessionId: string, from: string, to: string): Promise<void>;
}

type AnySocket = Pick<AppSocket, "join" | "leave" | "data">;

/** The map someone looks at: they hear only of that one. */
export function lookAt(s: AnySocket, mapId: string) {
  const { sessionId, role, view } = s.data;
  if (view) s.leave(view);
  if (!sessionId || !role) return;
  s.data.mapId = mapId;
  s.data.view = viewRoom(sessionId, mapId, runsTable(role));
  s.join(s.data.view);
}

/** The rooms that depend on what someone is at the table. */
function takeRole(s: AnySocket, sessionId: string, role: Role) {
  s.data.role = role;
  if (isManager(role)) s.join(managersRoom(sessionId)); else s.leave(managersRoom(sessionId));
  if (runsTable(role)) s.join(runnersRoom(sessionId)); else s.leave(runnersRoom(sessionId));
}

function leaveTable(s: AnySocket, sessionId: string) {
  for (const room of [tableRoom(sessionId), managersRoom(sessionId), runnersRoom(sessionId), s.data.view]) if (room) s.leave(room);
  s.data.room = s.data.role = s.data.view = s.data.mapId = undefined;
}

export function createLive(io: AppServer): Live {
  const to = (...rooms: string[]): Hears => ({ emit: (event, ...data) => { io.to(rooms).emit(event, ...data as any); } });
  const active = new Map<string, string>();
  const watchers: Parameters<Live["onRole"]>[0][] = [];
  const sitting = (sessionId: string) => io.in(tableRoom(sessionId)).fetchSockets() as unknown as Promise<(AnySocket & { emit: Emit })[]>;

  return {
    toTable: id => to(tableRoom(id)),
    toRunners: id => to(runnersRoom(id)),
    about: (id, thing) => to(unseen(thing) ? runnersRoom(id) : tableRoom(id)),
    onMap(sessionId, mapId) {
      const runners = viewRoom(sessionId, mapId, true), players = viewRoom(sessionId, mapId, false);
      return { toAll: to(runners, players), toRunners: to(runners) };
    },
    players(sessionId, mapId) {
      return [...io.sockets.adapter.rooms.get(viewRoom(sessionId, mapId, false)) ?? []].flatMap(id => {
        const s = io.sockets.sockets.get(id);
        return s ? [{ key: personKey(s.data), id, emit: s.emit.bind(s) as Emit }] : [];
      });
    },
    async toEach(sessionId, tell) {
      for (const s of await sitting(sessionId)) if (s.data.role) tell(s.data.role, personKey(s.data), s.emit.bind(s) as Emit);
    },
    someone: id => !!io.sockets.adapter.rooms.get(tableRoom(id))?.size,
    async writer(sessionId, owner) {
      const all = await sitting(sessionId);
      const s = all.find(x => x.data.role && runsTable(x.data.role)) ?? all.find(x => x.data.role && personKey(x.data) === owner);
      return s ? { emit: s.emit.bind(s) as Emit } : null;
    },
    toManagers: id => to(managersRoom(id)),
    toDoor: id => to(doorRoom(id)),

    async setRole(sessionId, key, role) {
      for (const s of await sitting(sessionId)) {
        const mine = key.startsWith("u:") ? s.data.userId === Number(key.slice(2)) : s.data.guest?.id === key.slice(2);
        if (!mine) continue;
        if (role) {
          takeRole(s, sessionId, role);
          const here = runsTable(role) ? s.data.mapId : active.get(sessionId);
          if (here) lookAt(s, here);
          s.emit("role:changed", { role });
        } else {
          leaveTable(s, sessionId);
          s.emit("access:revoked", { session_id: sessionId });
        }
      }
      for (const w of watchers) w(sessionId, key, role);
    },
    onRole(watch) { watchers.push(watch); },

    async signOut(userId) {
      for (const s of io.sockets.sockets.values()) if (s.data.userId === userId) { s.emit("login:ended"); s.disconnect(true); }
    },

    toUsers(userIds, event) {
      const ids = new Set(userIds);
      for (const s of io.sockets.sockets.values()) if (s.data.userId && ids.has(s.data.userId)) s.emit(event);
    },

    playersAt(sessionId, mapId) { active.set(sessionId, mapId); },

    async moveViewers(sessionId, from, mapId) {
      for (const s of await sitting(sessionId)) if (s.data.mapId === from || !runsTable(s.data.role)) lookAt(s, mapId);
    },
  };
}

/** Takes a place at a table, at that map. */
export function sitDown(socket: AppSocket, sessionId: string, role: Role, mapId: string) {
  const before = socket.data.sessionId;
  if (before && before !== sessionId) leaveTable(socket, before);       // one table at a time
  socket.join(tableRoom(sessionId));
  socket.data.room = tableRoom(sessionId);
  socket.data.sessionId = sessionId;
  takeRole(socket, sessionId, role);
  lookAt(socket, mapId);
}

type At = Pick<Seat, "sessionId" | "mapId">;
/** Everyone else who looks at the map it happened on. */
export const others = (socket: AppSocket, { sessionId, mapId }: At) => socket.to([viewRoom(sessionId, mapId, true), viewRoom(sessionId, mapId, false)]);

/** The others there who run the table. */
export const otherRunners = (socket: AppSocket, { sessionId, mapId }: At) => socket.to(viewRoom(sessionId, mapId, true));

/** Waits for the answer to a request to join. */
export const waitAtDoor = (socket: AppSocket, requestId: string) => socket.join(doorRoom(requestId));
