// online.ts — who is on the server right now, for the admin page: the people connected (one person in two tabs counts once),
// and the tables someone is at, with how many people each. Read from the open sockets; nothing is stored.
import { personKey } from "@criticaltable/shared";
import type { AppServer } from "../../core/socket";

export type OnlineTable = { id: string; name: string; people: number };
export type Online = { people: number; guests: number; connections: number; tables: OnlineTable[] };

export function createOnline({ io, tableName }: { io: AppServer; tableName: (id: string) => Promise<string | null> }) {
  return {
    async now(): Promise<Online> {
      const people = new Set<string>(), at = new Map<string, Set<string>>();
      let connections = 0;
      for (const s of io.sockets.sockets.values()) {
        connections++;
        const key = personKey(s.data) || `s:${s.id}`;
        people.add(key);
        if (s.data.sessionId) (at.get(s.data.sessionId) ?? at.set(s.data.sessionId, new Set()).get(s.data.sessionId)!).add(key);
      }
      const tables = await Promise.all([...at].map(async ([id, keys]) => ({ id, name: (await tableName(id).catch(() => null)) ?? id, people: keys.size })));
      return {
        people: people.size, guests: [...people].filter(k => !k.startsWith("u:")).length, connections,
        tables: tables.sort((a, b) => b.people - a.people || a.name.localeCompare(b.name)),
      };
    },
  };
}
export type OnlineNow = ReturnType<typeof createOnline>;
